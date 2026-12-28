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
