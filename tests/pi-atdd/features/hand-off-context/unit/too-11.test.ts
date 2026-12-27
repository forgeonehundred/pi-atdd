// URN: test:pi-atdd:hand-off-context:too-11-a02-a03
// Acceptance: acc:pi-atdd:too-11-a02
// Acceptance: acc:pi-atdd:too-11-a03
// TOO-11 phase 1: verified state and original task only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildHandoff } from "../../../../../src/context-handoff.ts";
import { collectVerifiedHandoffState } from "../../../../../src/handoff-observation.ts";
import atdd from "../../../../../extensions/atdd.ts";

test("TOO-11 AC-02: no-note records include bounded fields marked verified with source", () => {
  const text = buildHandoff({
    task: "Original launch brief: inspect the handoff behavior", cwd: "/tmp/too-11-fixture", percent: 86, contextWindow: 1000,
    verified: [
      { label: "Branch", value: "feature/too-11-handoff-verified-state", source: "git branch --show-current; captured: 2026-12-27T12:00:00.000Z; scope: current worktree" },
      { label: "HEAD", value: "0123456789abcdef", source: "git rev-parse HEAD; captured: 2026-12-27T12:00:00.000Z; scope: current worktree" },
      { label: "Dirty files", value: "src/context-handoff.ts", source: "git status --short; captured: 2026-12-27T12:00:00.000Z; scope: current worktree; repository-relative paths" },
      { label: "Worktrees", value: "too-11-fixture", source: "git worktree list; captured: 2026-12-27T12:00:00.000Z; scope: repository-relative locator" },
      { label: "Open PRs", value: "#11 (head 0123456789abcdef)", source: "gh pr list --head feature/too-11-handoff-verified-state; captured: 2026-12-27T12:00:00.000Z; scope: current repository and branch" },
      { label: "Launch-bound issue", value: "TOO-11", source: "PI_ATDD_EXECUTION_TASK_ID; captured: 2026-12-27T12:00:00.000Z; scope: launch binding (identity only, not status)" },
    ],
  });
  assert.match(text, /- Branch: .*source: git branch --show-current; captured: .*scope: current worktree/);
  assert.match(text, /- HEAD: .*source: git rev-parse HEAD; captured: .*scope: current worktree/);
  assert.match(text, /- Dirty files: .*source: git status --short; captured: .*repository-relative paths/);
  assert.match(text, /- Worktrees: too-11-fixture .*source: git worktree list/);
  assert.match(text, /- Open PRs: #11 .*source: gh pr list/);
  assert.match(text, /- Launch-bound issue: TOO-11 .*identity only, not status/);
  assert.doesNotMatch(text, /handoff_note|claimed by predecessor/i);
  assert.match(text, /Done \/ last state: not recorded/);
  assert.match(text, /Open items: UNKNOWN/);
});

test("TOO-11 AC-02: real git observations use safe paths and gh lookup is injected", () => {
  const root = mkdtempSync(join(tmpdir(), "too-11-"));
  try {
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
    git("init", "-q"); git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.invalid");
    writeFileSync(join(root, "tracked.txt"), "base"); git("add", "."); git("commit", "-qm", "fixture");
    writeFileSync(join(root, "dirty.txt"), "dirty");
    const calls: string[][] = [];
    const facts = collectVerifiedHandoffState(root, { PI_ATDD_ATTENTION_TASK_ID: "TOO-11" }, (command, args) => {
      calls.push([command, ...args]);
      if (command === "gh") return JSON.stringify([{ number: 11, url: "https://github.com/forgeonehundred/pi-atdd/pull/11", headRefOid: "abc123" }]);
      return execFileSync(command, args, { encoding: "utf8" });
    }, "2026-12-27T12:00:00.000Z");
    const text = buildHandoff({ task: "launch brief", cwd: "repo", percent: 86, contextWindow: 1000, verified: facts });
    assert.match(text, /- Branch: .*source: git branch --show-current; captured: 2026-12-27T12:00:00.000Z/);
    assert.match(text, /- HEAD: \[REDACTED\] \(source: git rev-parse HEAD/);
    assert.match(text, /- Dirty paths: dirty.txt .*captured: 2026-12-27T12:00:00.000Z/);
    assert.match(text, /- Open PRs: #11 \(head abc123\) .*captured: 2026-12-27T12:00:00.000Z/);
    assert.match(text, /- Launch-bound issue: TOO-11 .*identity only, not status/);
    assert.doesNotMatch(text, /\/tmp\/too-11-/);
    assert.ok(calls.some(call => call[0] === "gh" && call.includes("--head")));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("TOO-11 AC-03: adapter handoff keeps first task after a later conversational prompt", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "too-11-adapter-"));
  const priorTask = process.env.PI_ATDD_EXECUTION_TASK_ID;
  const priorAttention = process.env.PI_ATDD_ATTENTION_TASK_ID;
  try {
    execFileSync("git", ["init", "-q"], { cwd });
    execFileSync("git", ["config", "user.name", "Fixture"], { cwd });
    execFileSync("git", ["config", "user.email", "fixture@example.invalid"], { cwd });
    writeFileSync(join(cwd, "atdd-pi.yaml"), "schema: pi-atdd/config/v2\ntracker:\n  kind: linear\n  issuePattern: '[A-Z][A-Z0-9]{1,9}-\\\\d+'\n");
    writeFileSync(join(cwd, "seed.txt"), "fixture");
    execFileSync("git", ["add", "."], { cwd });
    execFileSync("git", ["commit", "-qm", "fixture"], { cwd });
    const handlers = new Map<string, Function>();
    const sent: string[] = [];
    atdd({ on: (name: string, fn: Function) => handlers.set(name, fn), registerCommand: () => {}, registerTool: () => {},
      sendMessage: () => {}, sendUserMessage: (text: string) => sent.push(text), getActiveTools: () => [], setActiveTools: () => {},
      getSettings: () => ({}) } as any);
    const ctx = { cwd, mode: "rpc", hasUI: false, isProjectTrusted: () => true, ui: { notify: () => {} },
      getContextUsage: () => ({ tokens: 860, contextWindow: 1000, percent: 86 }),
      sessionManager: { getSessionFile: () => "/tmp/session.jsonl", getBranch: () => [] } };
    await handlers.get("session_start")!({}, ctx);
    await handlers.get("before_agent_start")!({ messageType: "user", prompt: "Original launch brief: implement TOO-11" }, ctx);
    await handlers.get("before_agent_start")!({ messageType: "user", prompt: "What time is it?" }, ctx);
    await handlers.get("turn_end")!({ message: { content: [{ type: "text", text: "done" }] } }, ctx);
    await handlers.get("agent_settled")!({ aborted: false }, ctx);
    assert.deepEqual(sent, ["/atdd-handoff"]);
    const dir = join(cwd, ".atdd-pi", "handoffs");
    const { readdirSync, readFileSync } = await import("node:fs");
    const [file] = readdirSync(dir);
    const record = readFileSync(join(dir, file!), "utf8");
    assert.match(record, /<<<TASK\nOriginal launch brief: implement TOO-11\n<<<END TASK>>>/);
    assert.doesNotMatch(record, /What time is it\?/);
  } finally {
    if (priorTask === undefined) delete process.env.PI_ATDD_EXECUTION_TASK_ID; else process.env.PI_ATDD_EXECUTION_TASK_ID = priorTask;
    if (priorAttention === undefined) delete process.env.PI_ATDD_ATTENTION_TASK_ID; else process.env.PI_ATDD_ATTENTION_TASK_ID = priorAttention;
    rmSync(cwd, { recursive: true, force: true });
  }
});
