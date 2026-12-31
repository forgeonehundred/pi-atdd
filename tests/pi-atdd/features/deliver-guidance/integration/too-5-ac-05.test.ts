// URN: test:pi-atdd:deliver-guidance:too-5-ac-05
// Acceptance: acc:pi-atdd:too-5-ac-05
// Phase: GREEN
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import atdd from "../../../../../extensions/atdd.ts";
import { digestSource, loadCatalog, loadConfig, validateSelectors } from "../../../../../src/catalog.ts";
import * as catalogApi from "../../../../../src/catalog.ts";
import { ReasoningSession } from "../../../../../src/reasoning-context.ts";
import { bootstrapSeat, executionConfigFromEnv } from "../../../../../src/execution-seat.ts";

const reviewRules = ["reviewer.reconciliation.behavioral", "reviewer.review-scope.material-evidence"];
const fileRule = "example.file.rule";
const taskRule = "example.task.rule";
const selector = `schema: pi-atdd/selectors/v1\nselectors:\n  - id: reviewer-policy\n    operations: [review]\n    actor_roles: [reviewer]\n    rules: [${reviewRules.join(", ")}]\n  - id: file-rule\n    paths: ['**/*.ts']\n    rules: [${fileRule}]\n  - id: task-rule\n    operations: [task]\n    terms: [account]\n    rules: [${taskRule}]\n`;

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), "too-5-"));
  const source = join(cwd, "extra");
  mkdirSync(join(source, "conventions"), { recursive: true });
  for (const id of [...reviewRules, fileRule, taskRule]) writeFileSync(join(source, "conventions", id + ".convention.yaml"),
    `rule_id: ${id}\nkind: rule\nstatus: active\nstatement: Test ${id}.\n`);
  writeFileSync(join(cwd, "atdd-pi.yaml"), `schema: pi-atdd/config/v2\nsources:\n  - id: Fixture\n    kind: extension\n    path: extra\n    sha256: ${digestSource(source, "extension")}\nselectors: selectors.yaml\n`);
  writeFileSync(join(cwd, "selectors.yaml"), selector);
  writeFileSync(join(cwd, "file.ts"), "export const x = 1;\n");
  execFileSync("git", ["init", "-q"], { cwd });
  execFileSync("git", ["add", "."], { cwd });
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture"], { cwd });
  return cwd;
}
function run(cwd: string, seat: string, role: string, session = "test-session", bootstrap = true) {
  const env: Record<string, string> = {
    PI_CODING_AGENT_DIR: join(cwd, "agent"), PI_ATDD_MODE: "atdd",
    PI_ATDD_ATTENTION_ROLE: role, PI_ATDD_ATTENTION_IDENTITY: "test", PI_ATDD_ATTENTION_PROFILE: "forge",
    PI_ATDD_ATTENTION_PROJECT_ID: "project", PI_ATDD_ATTENTION_COACH_ADDRESS: "coach",
    PI_ATDD_ATTENTION_TASK_ID: "TOO-5", PI_ATDD_ATTENTION_EXECUTION_ID: "execution",
    PI_ATDD_EXECUTION_MODE: "standalone", PI_ATDD_EXECUTION_PROJECT_ID: "project", PI_ATDD_EXECUTION_TASK_ID: "TOO-5",
    PI_ATDD_EXECUTION_COACH_ADDRESS: "coach", PI_ATDD_EXECUTION_SEAT_ADDRESS: seat,
    PI_ATDD_EXECUTION_EXECUTION_ID: "execution", PI_ATDD_EXECUTION_SESSION_ID: "test-session",
    PI_ATDD_EXECUTION_MODEL_ID: "provider/model", PI_ATDD_EXECUTION_GENERATION: "1", PI_ATDD_EXECUTION_OWNER_TOKEN: "token",
  };
  const old = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    if (bootstrap) bootstrapSeat(executionConfigFromEnv(env)!);
    const handlers = new Map<string, Function[]>();
    atdd({ on: (name: string, fn: Function) => handlers.set(name, [...handlers.get(name) ?? [], fn]),
      registerCommand: () => {}, registerTool: () => {}, sendMessage: () => {}, appendEntry: () => {},
      getActiveTools: () => [], setActiveTools: () => {} } as any);
    const ctx = { cwd, isProjectTrusted: () => true, mode: "rpc", hasUI: false, ui: { notify: () => {} },
      sessionManager: { getSessionId: () => session, getBranch: () => [] } };
    const start = handlers.get("before_agent_start")!.at(-1)!({ messageType: "user", prompt: "review account" }, ctx);
    handlers.get("tool_call")!.at(-1)!({ toolName: "edit", toolCallId: "edit", input: { path: "file.ts", oldText: "1", newText: "2" } }, ctx);
    const file = handlers.get("tool_result")!.at(-1)!({ toolName: "edit", toolCallId: "edit", content: [{ type: "text", text: "ok" }] }, ctx);
    return { start: JSON.stringify(start), file: JSON.stringify(file) };
  } finally {
    for (const [k, v] of Object.entries(old)) v === undefined ? delete process.env[k] : process.env[k] = v;
  }
}

test("TOO-5: only the owned reviewer seat receives the candidate policy, and file selectors remain active", () => {
  const cwd = fixture();
  try {
    const reviewer = run(cwd, "reviewer.alice@project", "reviewer");
    for (const id of reviewRules) assert.match(reviewer.start, new RegExp(id.replaceAll(".", "\\.")));
    assert.match(reviewer.start, /example\.task\.rule/);
    assert.match(reviewer.file, /example\.file\.rule/);
    for (const control of [run(cwd, "worker.bob@project", "reviewer"), run(cwd, "worker.other@project", "worker"),
      run(cwd, "coach", "coach"), run(cwd, "reviewer.stale@project", "reviewer", "other-session"),
      run(cwd, "reviewer.unbound@project", "reviewer", "test-session", false)]) {
      for (const id of reviewRules) assert.ok(!control.start.includes(id));
      assert.match(control.file, /example\.file\.rule/);
    }
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("TOO-5: the pinned package confines reviewer policy to owned reviewer seats", () => {
  const cwd = mkdtempSync(join(tmpdir(), "too-5-pinned-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd });
    writeFileSync(join(cwd, "file.ts"), "export const x = 1;\n");
    execFileSync("git", ["add", "."], { cwd });
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture"], { cwd });
    const reviewer = run(cwd, "reviewer.real@project", "reviewer");
    const worker = run(cwd, "worker.real@project", "worker");
    for (const id of reviewRules) {
      assert.ok(!worker.start.includes(id), "worker must not receive " + id);
      assert.ok(reviewer.start.includes(id), "reviewer must receive " + id);
    }
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("TOO-5: v2 replacements are exact, unique, and fail closed on invalid metadata", () => {
  const apply = (catalogApi as any).applySelectorOverlay as (base: any[], overlay: any) => any[];
  assert.equal(typeof apply, "function");
  const legacy = { id: "legacy", terms: ["review"], rules: [fileRule] };
  const other = { id: "other", terms: ["other"], rules: [fileRule] };
  const replacement = { id: "policy", actor_roles: ["reviewer"], operations: ["review"], rules: reviewRules };
  const overlay = { schema: "pi-atdd/selectors/v2", replaces: [{ schema: "pi-atdd/selectors/v1", id: "legacy" }], selectors: [replacement] };
  assert.deepEqual(apply([legacy, other], overlay), [other, replacement]);
  assert.throws(() => apply([other], overlay), /replacement.*legacy/i);
  assert.throws(() => apply([legacy, legacy], overlay), /replacement.*legacy/i);
  assert.throws(() => apply([legacy], { ...overlay, replaces: [...overlay.replaces, ...overlay.replaces] }), /replacement/i);
  assert.throws(() => apply([legacy], { ...overlay, replaces: [{ schema: "unsupported", id: "legacy" }] }), /replacement/i);
  assert.throws(() => apply([legacy], { ...overlay, unexpected: true }), /unknown/i);
});

test("TOO-5: role-only policy requires review operation and trusted reviewer role", () => {
  const cwd = fixture();
  try {
    const cfg = loadConfig(cwd), catalog = loadCatalog(cfg.sources, cwd);
    const session = new ReasoningSession(catalog, cfg.selectors);
    const base = { scope: "test", task: "review account", operation: "review" as const, provenance: "seat" };
    const active = (result: ReturnType<typeof session.observe>) => result.activations.map(x => x.id);
    assert.ok(active(session.observe({ ...base, origin: "trusted-work-provider", actorRole: "reviewer" })).includes(reviewRules[0]!));
    assert.ok(!active(session.observe({ ...base, origin: "pi-event" })).includes(reviewRules[0]!));
    assert.ok(!active(session.observe({ ...base, origin: "trusted-work-provider", actorRole: "worker" })).includes(reviewRules[0]!));
    assert.ok(!active(session.observe({ ...base, origin: "trusted-work-provider", actorRole: "reviewer", operation: "task" })).includes(reviewRules[0]!));
    assert.throws(() => session.observe({ ...base, origin: "pi-event", actorRole: "reviewer" }), /trusted provider/);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("TOO-5: malformed actor roles and unknown selector fields fail closed", () => {
  const cwd = fixture();
  try {
    const config = loadConfig(cwd), catalog = loadCatalog(config.sources, cwd);
    validateSelectors(catalog, config.selectors);
    const s = config.selectors[0]!;
    assert.throws(() => validateSelectors(catalog, [{ ...s, actor_roles: [] }] as any), /actor_roles/);
    assert.throws(() => validateSelectors(catalog, [{ ...s, actor_roles: ["stranger"] }] as any), /actor_roles/);
    assert.throws(() => validateSelectors(catalog, [{ ...s, actor_rolse: ["reviewer"] }] as any), /unknown.*actor_rolse/);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
