import { createHash } from "node:crypto";

export type ReviewVerdict = {
  verdict: "notice";
  approvalAllowed: false;
  receiptIntegrity: "valid" | "invalid" | "missing";
  gaps: string[];
  blockingFindings: string[];
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const validSha = (value: unknown, length: number) => typeof value === "string" &&
  new RegExp("^[a-f0-9]{" + length + "}$", "i").test(value);

/**
 * Fail-closed verdict entry point. Receipt fields are untrusted input: this checks their
 * internal consistency, but does not treat their claims as independent acceptance or reviewer
 * proof. Until a trusted reviewer integration exists this function can only return a notice.
 */
export function evaluateReviewVerdict(input: { receipt?: unknown; candidateSha?: unknown; outcome?: unknown }): ReviewVerdict {
  const gaps: string[] = [];
  const receipt = record(input?.receipt);
  const hasReceipt = Object.keys(receipt).length > 0;
  let receiptIntegrity: ReviewVerdict["receiptIntegrity"] = hasReceipt ? "valid" : "missing";
  if (!hasReceipt) gaps.push("review receipt is missing");

  const candidateSha = input?.candidateSha;
  if (!validSha(candidateSha, 40)) gaps.push("candidate SHA is missing or malformed");
  if (hasReceipt && typeof candidateSha === "string" && receipt.candidateSha !== candidateSha) {
    gaps.push("candidate SHA mismatch between receipt and requested candidate");
    receiptIntegrity = "invalid";
  }

  const scopeText = receipt.scopeText;
  const digest = receipt.digest;
  if (!validSha(digest, 64) || typeof scopeText !== "string" ||
      createHash("sha256").update(scopeText).digest("hex") !== digest) {
    gaps.push("review receipt digest is missing, malformed, or does not match its scope text");
    if (hasReceipt) receiptIntegrity = "invalid";
  }
  if (typeof candidateSha === "string" && typeof scopeText === "string" &&
      !scopeText.includes("Candidate SHA: " + candidateSha)) {
    gaps.push("candidate SHA is not bound by the receipt scope text");
    receiptIntegrity = "invalid";
  }
  if (receipt.preparationStatus !== "ready") gaps.push("review scope preparation is missing or unavailable");
  if (receipt.acceptanceStatus !== "unverified-user-hint")
    gaps.push("acceptance is not independently verified; caller-provided verification status is not proof");
  else gaps.push("independent acceptance verification is unavailable; user hints are not proof");

  const ruleIds = receipt.ruleIds;
  if (!Array.isArray(ruleIds) || ruleIds.length === 0 || ruleIds.some(id => typeof id !== "string" || !id.trim()))
    gaps.push("applicable package rules are missing or malformed");
  const packagePins = receipt.packagePins;
  if (!Array.isArray(packagePins) || packagePins.length === 0 || packagePins.some(pin => {
    const item = record(pin);
    return typeof item.id !== "string" || !item.id.trim() || !validSha(item.digest, 64);
  })) gaps.push("pinned package rule provenance is missing or malformed");
  if (typeof scopeText === "string" && Array.isArray(ruleIds) &&
      ruleIds.some(id => typeof id === "string" && !scopeText.includes("### " + id))) {
    gaps.push("applicable rule identities do not match the receipt scope text");
    receiptIntegrity = "invalid";
  }
  if (typeof scopeText === "string" && Array.isArray(packagePins) && packagePins.some(pin => {
    const item = record(pin);
    return typeof item.id === "string" && typeof item.digest === "string" &&
      !scopeText.includes("- " + item.id + " sha256:" + item.digest);
  })) {
    gaps.push("package pins do not match the receipt scope text");
    receiptIntegrity = "invalid";
  }

  gaps.push("independent reviewer proof is unavailable; no governed approval is permitted");
  return { verdict: "notice", approvalAllowed: false, receiptIntegrity, gaps, blockingFindings: [] };
}
