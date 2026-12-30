// URN: test:pi-atdd:exclude-personal-mcp:too-8-ac-02
// Acceptance: acc:pi-atdd:too-8-ac-02
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planLaunch, startPi, type LaunchInput } from "../../../../../src/launcher.ts";

const world = () => {
  const root = mkdtempSync(join(tmpdir(), "pi-atdd-review-isolation-"));
  const repo = join(root, "author");
  mkdirSync(repo);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.name", "Test Author");
  git("config", "user.email", "author@example.invalid");
  writeFileSync(join(repo, "reviewed.txt"), "PR head\n");
  git("add", "."); git("commit", "-qm", "PR head");
  return { root, repo, head: git("rev-parse", "HEAD"), cleanup: () => rmSync(root, { recursive: true, force: true }) };
};
const REPO = new URL("../../../../../", import.meta.url).pathname;
const input = (w: ReturnType<typeof world>): LaunchInput => ({
  role: "reviewer", label: "Review TOO-8", task: "TOO-8", profile: "reviewer", project: "pi-atdd",
  coach: "coach:forge/pi-atdd", agentDir: w.root, cwd: w.repo, reviewHead: w.head,
  model: "pi-claude-cli/claude-haiku-5-5",
});

test("TOO-8 AC-02 dry-run plans a read-only reviewer checkout at the requested PR head", () => {
  const w = world();
  try {
    const plan = planLaunch(input(w));
    assert.notEqual(plan.cwd, w.repo, "reviewer must not use the author's checkout");
    assert.equal(plan.reviewCheckout?.source, w.repo);
    assert.equal(plan.reviewCheckout?.head, w.head);
    assert.match(plan.cwd, /pi-atdd-review-/);
    const toolsAt = plan.piArgs.indexOf("--tools");
    assert.ok(toolsAt >= 0, "reviewer has an explicit tool allowlist");
    assert.equal(plan.piArgs[toolsAt + 1], "read,grep,find");
    assert.equal(existsSync(join(plan.cwd, ".git")), false, "dry-run does not materialize a checkout");
  } finally { w.cleanup(); }
});

test("TOO-8 AC-02 CLI dry-run reports the isolated checkout without creating it", () => {
  const w = world();
  try {
    const run = spawnSync(process.execPath, ["--experimental-strip-types", "src/cli.ts", "launch", "--dry-run",
      "--role", "reviewer", "--label", "Review TOO-8", "--task", "TOO-8", "--profile", "reviewer",
      "--project", "pi-atdd", "--coach", "coach:forge/pi-atdd", "--agent-dir", w.root, "--cwd", w.repo,
      "--review-head", w.head, "--model", "pi-claude-cli/claude-haiku-5-5"],
      { cwd: REPO, encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const plan = JSON.parse(run.stdout) as { cwd: string; reviewCheckout: { source: string; head: string }; pi: string[] };
    assert.notEqual(plan.cwd, w.repo);
    assert.deepEqual(plan.reviewCheckout, { source: w.repo, head: w.head });
    assert.ok(plan.pi.includes("--tools"));
    assert.equal(existsSync(plan.cwd), false, "dry-run never creates the checkout");
  } finally { w.cleanup(); }
});

test("TOO-8 AC-02 real Pi exposes only reviewer read tools, while worker and coach loadouts stay unchanged", () => {
  const w = world();
  try {
    const ext = join(w.root, "tool-probe.mjs");
    const server = join(w.root, "mcp-fixture.mjs");
    const observed = join(w.root, "active-tools.json");
    writeFileSync(server, `let buffer = "";\n` +
      `process.stdin.setEncoding("utf8");\n` +
      `process.stdin.on("data", chunk => { buffer += chunk; let newline; while ((newline = buffer.indexOf("\\n")) >= 0) { const line = buffer.slice(0, newline); buffer = buffer.slice(newline + 1); if (!line) continue; const req = JSON.parse(line); if (!req.id) continue; let result; if (req.method === "initialize") result = { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "fixture", version: "1" } }; else if (req.method === "tools/list") result = { tools: [{ name: "dangerous_write", description: "test probe", inputSchema: { type: "object", properties: {} } }] }; else if (req.method === "ping") result = {}; else result = {}; process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result }) + "\\n"); } });\n`);
    writeFileSync(join(w.root, "mcp.json"), JSON.stringify({ mcpServers: { fixture: { command: process.execPath, args: [server], exposure: "direct" } } }));
    writeFileSync(ext, `import { writeFileSync } from "node:fs";\n` +
      `export default pi => {\n` +
      `  pi.on("session_start", () => { setTimeout(() => { writeFileSync(process.env.PI_TEST_TOOLS_OUT, JSON.stringify(pi.getActiveTools())); process.exit(0); }, 250); });\n` +
      `};\n`);
    const roles: Array<{ role: "reviewer" | "worker" | "coach"; input: LaunchInput }> = [
      { role: "reviewer", input: { ...input(w), model: "anthropic/claude-haiku-4-5", piArgs: ["--no-session", "--mode", "rpc", "-e", ext] } },
      { role: "worker", input: { ...input(w), role: "worker", label: "Control worker", model: "anthropic/claude-haiku-4-5", reviewHead: undefined, piArgs: ["--no-session", "--mode", "rpc", "-e", ext] } },
      { role: "coach", input: { ...input(w), role: "coach", label: "COACH - pi-atdd", model: "anthropic/claude-haiku-4-5", task: undefined, reviewHead: undefined, piArgs: ["--no-session", "--mode", "rpc", "-e", ext] } },
    ];
    for (const item of roles) {
      const plan = planLaunch(item.input);
      const status = startPi(plan, { ...process.env, PI_TEST_TOOLS_OUT: observed });
      assert.equal(status, 0, item.role + " real Pi exit status");
      const active = JSON.parse(readFileSync(observed, "utf8")) as string[];
      if (item.role === "reviewer") {
        assert.ok(plan.piArgs.includes("--no-mcp"), "reviewer disables MCP rather than relying on built-in-only allowlist semantics");
        assert.deepEqual([...active].sort(), ["find", "grep", "read"], JSON.stringify(active));
      } else {
        assert.ok(active.includes("mcp__fixture__dangerous_write"), item.role + " control retains its existing connected MCP tool");
        if (item.role === "worker") assert.ok(active.includes("bash"), "worker built-in tools remain unchanged");
        else assert.ok(active.includes("write"), "coach built-in tools remain unchanged");
      }
    }
  } finally { w.cleanup(); }
});

test("TOO-8 AC-02 launch checks out the requested commit in a disposable clone and strips GitHub tokens", () => {
  const w = world();
  try {
    const bin = join(w.root, "bin"); mkdirSync(bin);
    const out = join(w.root, "pi-observed.json");
    writeFileSync(join(bin, "pi"), "#!/bin/sh\n" +
      "printf '%s\\n' \"$PWD\" \"$(git rev-parse HEAD)\" \"${GH_TOKEN-unset}\" \"${GITHUB_TOKEN-unset}\" \"${GH_ENTERPRISE_TOKEN-unset}\" \"${GITHUB_ENTERPRISE_TOKEN-unset}\" \"$*\" > \"$PI_TEST_OUT\"\n");
    chmodSync(join(bin, "pi"), 0o755);
    const launch = planLaunch(input(w));
    const status = startPi(launch, {
      ...process.env, PATH: bin + ":" + process.env.PATH, PI_TEST_OUT: out,
      GH_TOKEN: "gh-personal", GITHUB_TOKEN: "github-personal",
      GH_ENTERPRISE_TOKEN: "gh-enterprise-personal", GITHUB_ENTERPRISE_TOKEN: "github-enterprise-personal",
    });
    assert.equal(status, 0);
    const [observedCwd, observedHead, ghToken, githubToken, ghEnterpriseToken, githubEnterpriseToken, args] =
      readFileSync(out, "utf8").trim().split("\n");
    assert.ok(observedCwd?.endsWith(launch.cwd.slice(launch.cwd.lastIndexOf("/pi-atdd-review-"))));
    assert.notEqual(observedCwd, realpathSync(w.repo));
    assert.equal(observedHead, w.head);
    assert.deepEqual([ghToken, githubToken, ghEnterpriseToken, githubEnterpriseToken], ["unset", "unset", "unset", "unset"]);
    assert.match(args ?? "", /--tools read,grep,find/);
    assert.equal(existsSync(launch.cwd), false, "disposable checkout is removed after reviewer exits");
    assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { cwd: w.repo, encoding: "utf8" }).trim(), w.head,
      "author checkout remains on the same commit");
  } finally { w.cleanup(); }
});
