// URN: test:pi-atdd:evaluate-delivery:TOO-5-AC-03
// Acceptance: acc:pi-atdd:too-5-acceptance-03
import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateReviewVerdict } from "../../../../../src/review-verdict.ts";

// AC-03's clean/speculative/material behavior is not implemented without independent reviewer
// evidence. This test only protects the boundary: caller labels are not proof and cannot mint a pass.
test("TOO-5 AC-03 boundary: caller-classified clean or material outcomes cannot produce approval", () => {
  for (const outcome of [
    { kind: "clean", evidence: ["clean"] },
    { kind: "material", trigger: "trigger", impact: "impact", evidence: ["evidence"] },
  ]) {
    const result = evaluateReviewVerdict({ receipt: { acceptanceStatus: "verified" },
      candidateSha: "a".repeat(40), outcome });
    assert.equal(result.verdict, "notice");
    assert.equal(result.approvalAllowed, false);
    assert.match(result.gaps.join(" "), /independent reviewer proof is unavailable/i);
  }
});
