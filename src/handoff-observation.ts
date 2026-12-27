import { execFileSync } from "node:child_process";
import type { VerifiedHandoffFact } from "./context-handoff.ts";

export type HandoffLookup = (command: string, args: string[]) => string;
const run: HandoffLookup = (command, args) => execFileSync(command, args, { encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"] });

/** Collect minimized, scoped observations. Unavailable lookups are UNKNOWN, never guessed. */
export function collectVerifiedHandoffState(cwd: string, env: Record<string, string | undefined>,
  lookup: HandoffLookup = run, capturedAt = new Date().toISOString()): VerifiedHandoffFact[] {
  const git = (args: string[]) => lookup("git", ["-C", cwd, ...args]);
  const fact = (label: string, command: string, scope: string, collect: () => string): VerifiedHandoffFact => {
    let value = "UNKNOWN";
    try { value = collect().trim() || "none"; } catch { /* preserve UNKNOWN */ }
    return { label, value, source: `${command}; captured: ${capturedAt}; scope: ${scope}` };
  };
  let branch = "";
  try { branch = git(["branch", "--show-current"]).trim(); } catch { /* UNKNOWN */ }
  const branchFact = { label: "Branch", value: branch || "UNKNOWN", source: `git branch --show-current; captured: ${capturedAt}; scope: current worktree` };
  const head = fact("HEAD", "git rev-parse HEAD", "current worktree", () => git(["rev-parse", "HEAD"]));
  const dirty = fact("Dirty paths", "git status --short --untracked-files=all", "current worktree; repository-relative paths", () => {
    const paths = git(["status", "--short", "--untracked-files=all"]).split(/\r?\n/).filter(Boolean).map(line => line.slice(3).replaceAll("\\", "/"));
    return paths.length ? paths.slice(0, 20).join(", ") + (paths.length > 20 ? " [clipped]" : "") : "none";
  });
  const prs = fact("Open PRs", `gh pr list --head ${branch || "UNKNOWN"}`, "current repository and branch", () => {
    if (!branch) throw new Error("branch unavailable");
    const rows = JSON.parse(lookup("gh", ["pr", "list", "--head", branch, "--state", "open", "--json", "number,url,headRefOid"])) as Array<{number:number;url:string;headRefOid:string}>;
    return rows.length ? rows.slice(0, 10).map(p => `#${p.number} (head ${p.headRefOid})`).join(", ") + (rows.length > 10 ? " [clipped]" : "") : "none";
  });
  const boundIssue = (env.PI_ATDD_EXECUTION_TASK_ID || env.PI_ATDD_ATTENTION_TASK_ID || "").trim();
  const issue = { label: "Launch-bound issue", value: boundIssue || "UNKNOWN", source: `PI_ATDD_EXECUTION_TASK_ID / PI_ATDD_ATTENTION_TASK_ID; captured: ${capturedAt}; scope: launch binding (identity only, not status)` };
  return [branchFact, head, dirty, prs, issue];
}
