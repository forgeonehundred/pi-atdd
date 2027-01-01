// URN: test:pi-atdd:neutral-render-stacks:plt-84-sn-004
// Acceptance: acc:pi-atdd:plt-84-sn-004
// Rendering for a stack without a curated realization: core + profile idioms + Bun reference example, labelled agent-derived.
import { CONVENTIONS_ROOT } from "../src/convention-package.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { stringify } from "yaml";
import { loadNeutralRecords, renderForStack } from "../src/neutral-render.ts";
import { loadProfile } from "../src/profile.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const hex = loadProfile(join(ROOT, "tests/fixtures/swap/ts-hexagon.profile.json"));
const bun = loadProfile(join(CONVENTIONS_ROOT, "profiles/stacks/default.json"));
const rec = (id: string) => loadNeutralRecords().find(r => r.rule_id === id)!;

test("SN-004: another stack gets core + profile + labelled reference example, flagged agent-derived and unverified", () => {
  const out = renderForStack(rec("coder.runtime.single-lockfile"), "ts-hexagon", { profile: hex });
  assert.equal(out.realization, "agent-derived (unverified)");
  assert.match(out.text, /^Realization: agent-derived \(unverified\)/);
  assert.match(out.text, /Core obligation \(authoritative\)/);
  assert.match(out.text, /Reference implementation from the canonical convention package — translate to this stack; the core obligation is authoritative/);
  assert.match(out.text, /tooling\.package_manager: pnpm/, "the active stack's own profile value is delivered");
  assert.match(out.text, /Keys without a value in the ts-hexagon profile/);
  assert.ok(out.text.indexOf("Core obligation") < out.text.indexOf("Reference implementation"), "core precedes the example");
});

test("arm (b) of the second-stack experiment: core + profile only, no Bun reference", () => {
  const out = renderForStack(rec("coder.runtime.single-lockfile"), "ts-hexagon", { profile: hex, bunReference: false });
  assert.doesNotMatch(out.text, /Reference implementation from the canonical convention package/);
  assert.equal(out.realization, "agent-derived (unverified)");
});

test("Bun-only items are context on other stacks, never obligations", () => {
  const r = rec("coder.runtime.single-lockfile");
  assert.ok((r.bunOnly as any[]).length > 0);
  assert.match(renderForStack(r, "ts-hexagon", { profile: hex }).text, /Bun-only context \(not an obligation on this stack\)/);
});

test("catalog v2 loads YAML rules in flat path order and verifies the framed package digest", () => {
  const root = mkdtempSync(join(tmpdir(), "too-37-catalog-"));
  try {
    const rules = [
      ["rules/tester/flow-router/tester.flow-router.route.yaml", { rule_id: "tester.flow-router.route", statement: "Router rule", content: { summary: "router" }, core: { then: "router outcome" } }],
      ["rules/tester/flow/tester.flow.route.yaml", { rule_id: "tester.flow.route", statement: "Flow rule", content: { summary: "flow" } }],
    ] as const;
    for (const [path, doc] of rules) {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), stringify(doc));
    }
    writeFileSync(join(root, "relationships.yaml"), "edges: []\\n");
    const paths: string[] = [...(rules.map(([path]) => path) as string[])].sort().concat("relationships.yaml");
    const hash = createHash("sha256");
    for (const path of paths) {
      const name = Buffer.from(path.replaceAll("\\\\", "/"));
      const raw = readFileSync(join(root, path));
      const n = Buffer.alloc(8), m = Buffer.alloc(8);
      n.writeBigUInt64BE(BigInt(name.length)); m.writeBigUInt64BE(BigInt(raw.length));
      hash.update(n).update(name).update(m).update(raw);
    }
    writeFileSync(join(root, "catalog.json"), JSON.stringify({
      schema: "atdd-conventions/catalog/v2", version: "test", rules: { dir: "rules", suffix: ".yaml", count: 2 },
      relationships: "relationships.yaml", selectors: "selectors/default.yaml", profiles: "profiles", aliases: "conventions/aliases.json", sha256: hash.digest("hex"),
    }));

    const records = loadNeutralRecords(root);
    assert.deepEqual(records.map(r => r.rule_id), ["tester.flow-router.route", "tester.flow.route"]);
    assert.equal(records[0]?.core.then, "router outcome");
    assert.equal(records[1]?.core.statement, "Flow rule");
    assert.equal((records[1]?.core.content as { summary?: string } | undefined)?.summary, "flow");
    const rendered = renderForStack(records[1]!, "ts-hexagon", { profile: hex });
    assert.match(rendered.text, /Flow rule/);
    assert.doesNotMatch(rendered.text, /Reference implementation/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("catalog v2 rejects a bad digest and a rule whose id differs from its filename", () => {
  const root = mkdtempSync(join(tmpdir(), "too-37-catalog-bad-"));
  try {
    mkdirSync(join(root, "rules/tester/flow"), { recursive: true });
    writeFileSync(join(root, "rules/tester/flow/route.yaml"), "rule_id: tester.flow.other\nstatement: bad\ncontent: {}\n");
    writeFileSync(join(root, "relationships.yaml"), "edges: []\n");
    writeFileSync(join(root, "catalog.json"), JSON.stringify({ schema: "atdd-conventions/catalog/v2", version: "test",
      rules: { dir: "rules", suffix: ".yaml", count: 1 }, relationships: "relationships.yaml", selectors: "selectors/default.yaml",
      profiles: "profiles", aliases: "conventions/aliases.json", sha256: "0".repeat(64) }));
    assert.throws(() => loadNeutralRecords(root), /catalog.*digest/i);
    const paths = ["rules/tester/flow/route.yaml", "relationships.yaml"];
    const hash = createHash("sha256");
    for (const path of paths) {
      const name = Buffer.from(path), raw = readFileSync(join(root, path));
      const n = Buffer.alloc(8), m = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(name.length)); m.writeBigUInt64BE(BigInt(raw.length));
      hash.update(n).update(name).update(m).update(raw);
    }
    const catalog = JSON.parse(readFileSync(join(root, "catalog.json"), "utf8"));
    catalog.sha256 = hash.digest("hex");
    writeFileSync(join(root, "catalog.json"), JSON.stringify(catalog));
    assert.throws(() => loadNeutralRecords(root), /rule_id does not match filename/i);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("stack=bun is unchanged by the new renderer: still the frozen realization, curated", () => {
  const out = renderForStack(rec("coder.dto.mapper"), "bun", { profile: bun });
  assert.equal(out.realization, "curated");
  assert.doesNotMatch(out.text, /agent-derived/);
});

test("every one of the 390 conventions renders for another stack with its core obligation", () => {
  const all = loadNeutralRecords();
  assert.equal(all.length, 390);
  for (const r of all) {
    const out = renderForStack(r, "ts-hexagon", { profile: hex });
    assert.match(out.text, /Core obligation \(authoritative\)/, r.rule_id);
    assert.ok(out.text.includes(String((r.core as any).then).slice(0, 40)), r.rule_id + ": the core obligation is present");
  }
});
