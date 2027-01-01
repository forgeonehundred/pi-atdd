// URN: test:pi-atdd:resolve-activation:plt-98-a01
// Acceptance: acc:pi-atdd:plt-98-a01
import { conventionPath } from "../src/convention-package.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundledSources, canonicalRuleId, digestSource, loadCatalog, loadConfig, resolveContext, GraphError, type SourceKind } from "../src/catalog.ts";
import { ReasoningSession } from "../src/reasoning-context.ts";

// PLT-98 pin: ids, kinds, revisions and digests come from vendor/catalog.lock.json, never from counts.
const PINNED = JSON.parse(readFileSync(conventionPath("vendor/catalog.lock.json"), "utf8")) as {
  sources: Array<{ id: string; kind: string; revision?: string; sha256: string }>;
};
const pinnedTuples = (list: Array<{ id: string; kind: string; revision?: string; sha256: string }>) =>
  list.map(s => [s.id, s.kind, s.revision ?? null, s.sha256]);
const COACH_RULE_IDS = [
  "coach.naming.instance-label", "coach.policy.action-tiers", "coach.policy.unclear-risk-higher-tier",
  "coach.policy.trivial-request", "coach.policy.decision-log", "coach.role.orchestrate-not-build",
];

test("catalog v2 canonical source loads from an explicit root, verifies digest, aliases split parents and resolves selectors", () => {
  const root = mkdtempSync(join(tmpdir(), "pi-atdd-catalog-v2-"));
  try {
    const rule = join(root, "rules/tester/activation/tester.activation.rule.yaml");
    mkdirSync(join(root, "rules/tester/activation"), { recursive: true });
    writeFileSync(rule, "rule_id: tester.activation.rule\nkind: policy\nstatus: active\nstatement: Match this path\ncontent: { summary: test }\n");
    writeFileSync(join(root, "relationships.yaml"), "schema_version: 1.0.0\nnodes: [tester.activation.rule]\nedges: []\n");
    mkdirSync(join(root, "conventions"), { recursive: true });
    writeFileSync(join(root, "conventions/aliases.json"), JSON.stringify({ splitParts: { "tester.activation.old": "tester.activation.old-part" }, splitPartParents: { "tester.activation.old-part": "tester.activation.rule" } }));
    const catalog = { schema: "atdd-conventions/catalog/v2", version: "test", rules: { dir: "rules", suffix: ".yaml", count: 1 },
      relationships: "relationships.yaml", selectors: "selectors", profiles: "profiles", aliases: "conventions/aliases.json", sha256: "0".repeat(64) };
    writeFileSync(join(root, "catalog.json"), JSON.stringify(catalog));
    catalog.sha256 = digestSource(root, "canonical" as SourceKind);
    writeFileSync(join(root, "catalog.json"), JSON.stringify(catalog));

    const sources = bundledSources(root);
    assert.equal(sources.length, 1);
    assert.equal(sources[0]?.kind, "canonical");
    const loaded = loadCatalog(sources, root);
    assert.equal(loaded.rules.size, 1);
    assert.equal(canonicalRuleId(loaded, "tester.activation.old"), "tester.activation.rule");
    const selectors = [{ id: "fixture", rules: ["tester.activation.rule"], paths: ["src/feature/**"] }];
    assert.equal(resolveContext(loaded, selectors, "inspect", ["src/feature/entry.ts"], "edit").status, "matched");
    assert.equal(resolveContext(loaded, selectors, "inspect", ["README.md"], "edit").status, "unresolved");
    assert.throws(() => loadCatalog([{ ...sources[0]!, sha256: "0".repeat(64) }], root), /source drift/i);
    catalog.schema = "atdd-conventions/catalog/v1";
    writeFileSync(join(root, "catalog.json"), JSON.stringify(catalog));
    assert.throws(() => bundledSources(root), /catalog schema/i);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("canonical package pin delivers planner presentation identity", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const installed = JSON.parse(readFileSync(conventionPath("package.json"), "utf8"));
  assert.equal(manifest.dependencies["@forgeonehundred/atdd-conventions"], "github:forgeonehundred/atdd#conventions-v0.1.3");
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  assert.match(lock.packages["node_modules/@forgeonehundred/atdd-conventions"].resolved, /#16a72a6708a9bd926ab5da431d758c993ef4a8a0$/);
  assert.equal(installed.version, "0.1.3");
  const cwd = mkdtempSync(join(tmpdir(), "pi-atdd-package-rule-"));
  try {
    const { sources, selectors } = loadConfig(cwd);
    const catalog = loadCatalog(sources, cwd);
    for (const source of sources) assert.equal(digestSource(source.path, source.kind), source.sha256);
    assert.ok(resolveContext(catalog, selectors, "present the plan", [], "task")
      .matchingIds.includes("planner.presentation.identity-invariance"));
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("bundled canonical Bun and Flow snapshots resolve offline without consumer configuration", () => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-atdd-bundled-"));
  try {
    const { sources, selectors } = loadConfig(cwd);
    assert.deepEqual(pinnedTuples(sources), pinnedTuples(PINNED.sources), "bundled sources are exactly the pinned set");
    assert.equal(sources[2]!.id, "pi-atdd");
    assert.equal(sources[0]!.revision, "5945d97e18310e7c862c08e73985400935d21346");
    assert.equal(sources[1]!.revision, "2a66019a5ecf2b7a9f999ebfa04d04c9f548f19a");
    for (const source of sources) assert.equal(digestSource(source.path, source.kind), source.sha256);
    const catalog = loadCatalog(sources, cwd);
    for (const id of ["shared.convention.propose", "shared.model.tier-by-role", "shared.model.names-only-tiers",
      "shared.model.escalate-after-two-failures", "shared.model.subscription-providers"]) assert.ok(catalog.rules.has(id), id);
    for (const id of COACH_RULE_IDS) assert.ok(catalog.rules.has(id), id);
    assert.ok(catalog.rules.has("reviewer.reconciliation.behavioral"));
    assert.deepEqual(catalog.unresolvedEdges.filter(e => e.sourceFile.startsWith("pi-atdd/")), [], "package-authored edges all resolve");
    assert.ok(catalog.unresolvedEdges.every(e => e.sourceFile.startsWith("ATDD-Bun/")), "unresolved references stay upstream-only");
    const review = resolveContext(catalog, selectors, "Final behavioral review", [], "task");
    assert.equal(review.status, "unresolved", "task wording alone does not establish reviewer role");
    for (const id of ["reviewer.reconciliation.behavioral", "reviewer.inspectability.owner", "reviewer.review-scope.material-evidence"])
      assert.ok(!review.matchingIds.includes(id), `unknown role must not activate ${id}`);
    const session = new ReasoningSession(catalog, selectors);
    const verified = session.observe({ scope: "review", task: "Final behavioral review", operation: "review",
      origin: "trusted-work-provider", actorRole: "reviewer", provenance: "verified reviewer seat" });
    const activated = verified.activations.map(a => a.id);
    for (const id of ["reviewer.reconciliation.behavioral", "reviewer.inspectability.owner", "reviewer.review-scope.material-evidence"])
      assert.ok(activated.includes(id), `verified reviewer receives ${id}`);
    const workflow = resolveContext(catalog, selectors, "Jujutsu integration branch", [], "task");
    assert.ok(!workflow.matchingIds.includes("coach.workflow.lifecycle"),
      "the lifecycle rule requires an explicit workflow profile declaration");
    const unmatched = resolveContext(catalog, selectors, "unrecognized-opaque-task", [], "task");
    assert.equal(unmatched.status, "unresolved");
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("TOO-1 workflow lifecycle selector is gated by an explicit workflow root", () => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-atdd-workflow-profile-"));
  try {
    const configPath = join(cwd, "atdd-pi.yaml");
    const task = "Update the coordinator worktree";
    const hasLifecycleRule = () => {
      const config = loadConfig(cwd);
      return resolveContext(loadCatalog(config.sources, cwd), config.selectors, task, [], "task")
        .matchingIds.includes("coach.workflow.lifecycle");
    };
    writeFileSync(configPath, "schema: pi-atdd/config/v2\ntracker: { kind: linear }\n");
    assert.equal(hasLifecycleRule(), false, "no workflow profile means no lifecycle guidance");

    writeFileSync(configPath, "schema: pi-atdd/config/v2\nworkflow:\n  root: .atdd-flow\n");
    assert.equal(hasLifecycleRule(), true, "a configured workflow root activates lifecycle guidance");

    for (const declaration of ["workflow: {}", "workflow: null", "workflow: { root: '' }"]) {
      writeFileSync(configPath, "schema: pi-atdd/config/v2\n" + declaration + "\n");
      assert.equal(hasLifecycleRule(), false, declaration + " is inactive and does not error");
    }
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("additional conventions and cross-source dependency edges can be added offline without altering bundled YAML", () => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-atdd-additional-"));
  try {
    mkdirSync(join(cwd, "extra/conventions"), { recursive: true });
    const file = join(cwd, "extra/conventions/local.checkpoint.convention.yaml");
    writeFileSync(file, [
      "schema_version: 1.1.0", "rule_id: local.checkpoint", "kind: policy", "status: active",
      "statement: Never lose work when handing over an agent session.", "content:",
      "  summary: Preserve exact handover evidence and recovery state.", ""
    ].join("\n"));
    writeFileSync(join(cwd, "extra/relationships.yaml"), [
      "schema_version: 1.0.0", "nodes:", "  - local.checkpoint", "edges:",
      "  - source_ref: local.checkpoint", "    target_ref: coach.collaboration.accountable-delegation",
      "    type: requires", "    constraint: mandatory", "    control: internal", ""
    ].join("\n"));
    const extensionSha = digestSource(join(cwd, "extra"), "extension");
    writeFileSync(join(cwd, "extras.yaml"), [
      "schema: pi-atdd/selectors/v1", "selectors:",
      "  - id: checkpoint", "    terms: [checkpoint-signal]",
      "    rules: [local.checkpoint]", ""
    ].join("\n"));
    writeFileSync(join(cwd, "atdd-pi.yaml"), [
      "schema: pi-atdd/config/v2", "extraSources:",
      "  - id: custom-conventions", "    path: extra", "    kind: extension",
      "    sha256: " + extensionSha, "extraSelectors: [extras.yaml]", ""
    ].join("\n"));
    const { sources, selectors } = loadConfig(cwd);
    assert.deepEqual(sources.map(s => s.id), [...PINNED.sources.map(s => s.id), "custom-conventions"]);
    const catalog = loadCatalog(sources, cwd);
    assert.ok(catalog.rules.has("local.checkpoint"));
    // relative to the bundled catalog: exactly one added rule and one added edge, whatever the bundle totals are
    const base = loadCatalog(bundledSources(), cwd);
    assert.equal(catalog.rules.size, base.rules.size + 1);
    assert.equal(catalog.edges.length, base.edges.length + 1);
    const context = resolveContext(catalog, selectors, "checkpoint-signal", [], "task");
    assert.deepEqual(context.matchingIds, ["coach.collaboration.accountable-delegation", "local.checkpoint"]);
    writeFileSync(file, readFileSync(file, "utf8") + "\n# drift\n");
    assert.throws(() => loadCatalog(sources, cwd), GraphError);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
