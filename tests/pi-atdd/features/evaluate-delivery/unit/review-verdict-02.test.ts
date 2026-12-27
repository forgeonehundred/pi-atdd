// URN: test:pi-atdd:evaluate-delivery:TOO-5-AC-02
// Acceptance: acc:pi-atdd:too-5-acceptance-02
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { loadCatalog, loadConfig, readYaml } from "../../../../../src/catalog.ts";
import { ReasoningSession } from "../../../../../src/reasoning-context.ts";
import { buildReviewScope } from "../../../../../src/review-scope.ts";
import { evaluateReviewVerdict } from "../../../../../src/review-verdict.ts";

const root = process.cwd();
const candidateSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const acceptanceUrn = "acc:pi-atdd:too-5-acceptance-02";
const plan = readYaml(`${root}/plan/pi-atdd/E009.yaml`);
const acceptance = (plan.acceptances as Array<Record<string, any>>).find(item => item.identity?.urn === acceptanceUrn)!;
assert.ok(acceptance, "the actual plan fixture declares TOO-5 AC-02");
assert.ok(acceptance.metadata.tags.includes("source-issue:TOO-5"), "plan acceptance links to the verified source issue");

function actualReceipt() {
  const config = loadConfig(root);
  const catalog = loadCatalog(config.sources, root);
  const context = new ReasoningSession(catalog, config.selectors, config.profile).observe({
    scope: "too-5-ac-02-test", task: "independent review of " + acceptanceUrn,
    operation: "review", origin: "pi-event", provenance: "Pi user command /atdd-review-scope",
  });
  const packet = buildReviewScope({ candidateSha, currentSha: candidateSha,
    acceptanceHint: { id: acceptanceUrn, source: "plan/pi-atdd/E009.yaml", statement: acceptance.then.abstract[0],
      verification: "unverified-user-hint" }, context });
  assert.equal(packet.preparationStatus, "ready", "real package fixture prepares a matching receipt");
  assert.ok(packet.rules.length, "receipt has rules resolved from the installed package");
  assert.ok(packet.packagePins.length, "receipt has installed package provenance pins");
  return { preparationStatus: packet.preparationStatus, acceptanceStatus: packet.acceptanceStatus,
    digest: packet.digest, scopeText: packet.text, candidateSha: packet.candidateSha,
    acceptanceHint: packet.acceptanceHint, verdictConsumed: false, operation: "review",
    provenance: "Pi user command /atdd-review-scope", ruleIds: packet.rules.map(rule => rule.id),
    packagePins: packet.packagePins, gaps: packet.gaps };
}

test("TOO-5 AC-02: missing receipt and candidate produce a notice, never governed approval", () => {
  const result = evaluateReviewVerdict({});
  assert.equal(result.verdict, "notice");
  assert.equal(result.approvalAllowed, false);
  assert.equal(result.receiptIntegrity, "missing");
  assert.match(result.gaps.join(" "), /receipt.*missing/i);
  assert.match(result.gaps.join(" "), /candidate.*missing/i);
});

test("TOO-5 AC-02: actual plan/package receipt is internally checked but remains unverified", () => {
  const receipt = actualReceipt();
  const result = evaluateReviewVerdict({ receipt, candidateSha });
  assert.equal(result.receiptIntegrity, "valid");
  assert.equal(result.verdict, "notice");
  assert.equal(result.approvalAllowed, false);
  assert.match(result.gaps.join(" "), /independent acceptance verification is unavailable/i);
  assert.match(result.gaps.join(" "), /independent reviewer proof is unavailable/i);
});

test("TOO-5 AC-02: a forged verified label or altered digest cannot mint proof", () => {
  const receipt = actualReceipt();
  const forgedStatus = evaluateReviewVerdict({ receipt: { ...receipt, acceptanceStatus: "verified" }, candidateSha });
  const forgedDigest = evaluateReviewVerdict({ receipt: { ...receipt, digest: "f".repeat(64) }, candidateSha });
  assert.equal(forgedStatus.approvalAllowed, false);
  assert.match(forgedStatus.gaps.join(" "), /caller-provided verification status is not proof/i);
  assert.equal(forgedDigest.receiptIntegrity, "invalid");
  assert.match(forgedDigest.gaps.join(" "), /digest.*does not match/i);
});

test("TOO-5 AC-02: candidate mismatch and missing rules or pins name their gaps", () => {
  const receipt = actualReceipt();
  const mismatch = evaluateReviewVerdict({ receipt, candidateSha: "d".repeat(40) });
  assert.equal(mismatch.approvalAllowed, false);
  assert.match(mismatch.gaps.join(" "), /candidate SHA mismatch/i);
  const missing = evaluateReviewVerdict({ receipt: { ...receipt, ruleIds: [], packagePins: [] }, candidateSha });
  assert.equal(missing.approvalAllowed, false);
  assert.match(missing.gaps.join(" "), /rules are missing/i);
  assert.match(missing.gaps.join(" "), /provenance is missing/i);
});
