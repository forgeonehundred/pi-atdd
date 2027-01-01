import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, loadCatalog, resolveContext } from "../../src/catalog.ts";
import { createT9 } from "@forgeonehundred/frg-t9-semantic-compiler";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const sdkRoot = resolve(here, "node_modules/@forgeonehundred/frg-t9-semantic-compiler");
const snapshot = JSON.parse(readFileSync(resolve(sdkRoot, "fixtures/DEMO-company-os-complete-snapshot.json"), "utf8"));
const perimeter = JSON.parse(readFileSync(resolve(sdkRoot, "fixtures/DEMO-company-os-complete-perimeter.json"), "utf8"));
const t9 = createT9({ perimeter, snapshot });
if (t9.status !== "READY") throw new Error(`T9 fixture not ready: ${t9.code}`);

const config = loadConfig(repo);
const catalog = loadCatalog(config.sources, repo);
const cases = [
  { id: "task-only", task: "Test whether the Pi extension can express T9 governed resolution via the channel", operation: "task", paths: [] },
  { id: "review-extension", task: "Review pull request for acceptance and T9 applicability resolution", operation: "review", paths: ["extensions/atdd.ts"] },
  { id: "edit-test", task: "Add a test comparing T9 and Datalog resolution", operation: "create", paths: ["experiments/too-33/compare.mjs"] },
];
const datalog = cases.map(item => {
  const result = resolveContext(catalog, config.selectors, item.task, item.paths, item.operation);
  return { id: item.id, status: result.status, matchingIds: result.matchingIds,
    unresolvedReferences: result.unresolvedReferences.length, rules: result.rules.map(r => r.id) };
});

const t9Doc = {
  languageVersion: "t9-expression/2",
  pin: snapshot.pin,
  expression: { kind: "change", intention: { focus: "customers", phase: "modify", outcomeDimension: "financial" },
    ooc: { authority: "decision-os", id: "DEMO:ooc:unit-selling-price" }, direction: "decrease" },
};
const compiled = t9.compileExpression(t9Doc);
const invalid = t9.compileExpression({ languageVersion: "pi-atdd-resolution/1", facts: cases[0], rules: [] });
assert.equal(t9.status, "READY");
assert.equal(compiled.status, "RESOLVED");
assert.equal(invalid.status, "REFUSED");
assert.equal(datalog.find(x => x.id === "review-extension").status, "matched");
assert.equal(datalog.find(x => x.id === "edit-test").status, "matched");
assert.equal(datalog.find(x => x.id === "task-only").status, "unresolved");
assert.equal(Array.isArray(compiled.activations), false);

const result = {
  interpretation: "The TOO-33/IQ-137 channel is the public T9 semantic compiler SDK API; neither issue defines an applicability-resolver API.",
  versions: { piAtdd: "0.6.7", t9Sdk: "0.4.4", t9Pin: "960b64cdded5291fd4aa4498c84c8e4ae9f8a26a" },
  t9Ready: t9.status,
  datalog,
  t9: { validChangeStatus: compiled.status, invalidPiAtddPayloadStatus: invalid.status,
    availableResolverMethods: ["compileExpression", "resolveIntention", "decodeNumeric", "encodeNumeric"].filter(name => typeof t9[name] === "function"),
    outputHasConventionActivations: Array.isArray(compiled.activations) },
  verdict: "partly",
};
console.log(JSON.stringify(result, null, 2));
