// URN: test:pi-atdd:too-33:Acceptance-02
// Acceptance: acc:pi-atdd:too-33:Acceptance-02
import assert from "node:assert/strict";
import test from "node:test";
import { engineeringCases, evaluateEngineeringCase, t9 } from "./engineering-domain.mjs";

test("three engineering changes compile and map to the same Datalog conventions", () => {
  assert.equal(t9.status, "READY");
  assert.equal(engineeringCases.length, 3);
  const results = engineeringCases.map(evaluateEngineeringCase);
  for (const result of results) {
    assert.equal(result.t9.status, "RESOLVED");
    assert.ok(result.t9.oocId.startsWith("TOO-33:ooc:"));
    assert.deepEqual(result.t9.conventionIds, result.datalog.matchingIds);
    assert.ok(result.datalog.rules.length > 0);
  }
});
