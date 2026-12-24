import { createHash } from "node:crypto";
import type { Reconciliation } from "./reasoning-context.ts";

export type ReviewAcceptanceHint = { id: string; source: string; statement: string; verification: "unverified-user-hint" };
export type ReviewScopeInput = {
  candidateSha: string;
  currentSha: string;
  acceptanceHint: ReviewAcceptanceHint;
  context: Reconciliation;
};
export type ReviewScopeRule = {
  id: string; source: string; sourceFile: string; sourceDigest: string;
  disposition: string | null; statement: string; guidance: string; exceptions: string[];
};
export type ReviewScopePacket = {
  preparationStatus: "ready" | "unavailable"; acceptanceStatus: "missing" | "unverified-user-hint";
  gaps: string[]; candidateSha: string; acceptanceHint: ReviewAcceptanceHint | null;
  packagePins: Array<{ id: string; digest: string }>; rules: ReviewScopeRule[]; digest: string | null; text: string;
};

const isSha = (value: string) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value);
const nonblank = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

/** Preparation receipt only: acceptance hints are never treated as verified evidence or verdict gates. */
export function buildReviewScope(input: ReviewScopeInput): ReviewScopePacket {
  const gaps: string[] = [];
  if (!isSha(input.candidateSha) || !isSha(input.currentSha)) gaps.push("candidate SHA is missing or malformed");
  else if (input.candidateSha.toLowerCase() !== input.currentSha.toLowerCase())
    gaps.push("candidate SHA mismatch: requested revision differs from the current revision");
  const hint = input.acceptanceHint;
  const acceptanceStatus = nonblank(hint?.id) && nonblank(hint?.source) && nonblank(hint?.statement)
    ? "unverified-user-hint" as const : "missing" as const;
  if (acceptanceStatus === "missing")
    gaps.push("acceptance hint is missing or incomplete; no verified acceptance source is connected");
  if (input.context.status !== "matched" || input.context.gaps.length)
    gaps.push("package applicability is unresolved or incomplete");
  if (!input.context.provenance.length) gaps.push("pinned package provenance is missing");
  const pins = new Map(input.context.provenance.map(source => [source.id, source.digest]));
  const rules: ReviewScopeRule[] = [];
  for (const activation of input.context.activations) {
    const rule = activation.convention, sourceDigest = pins.get(rule.source);
    if (!sourceDigest || !/^[a-f0-9]{64}$/i.test(sourceDigest) || !nonblank(rule.statement)) {
      gaps.push("activated rule " + rule.id + " lacks pinned provenance or rule text");
      continue;
    }
    rules.push({ id: rule.id, source: rule.source, sourceFile: rule.file, sourceDigest,
      disposition: rule.disposition, statement: rule.statement, guidance: rule.guidance,
      exceptions: [...rule.exceptions] });
  }
  if (!rules.length) gaps.push("no package-owned applicable rules were resolved");
  const packagePins = input.context.provenance.map(source => ({ id: source.id, digest: source.digest }));
  const text = [
    "## Review-scope preparation",
    "Candidate SHA: " + input.candidateSha,
    "Acceptance status: " + acceptanceStatus,
    "User-supplied acceptance hint (unverified): " + (acceptanceStatus === "unverified-user-hint"
      ? [hint!.id, hint!.source, hint!.statement].join(" | ") : "[missing]"),
    "Package pins:", ...(packagePins.length ? packagePins.map(source => "- " + source.id + " sha256:" + source.digest) : ["- [missing]"]),
    "Applicable package rules:", ...(rules.length ? rules.map(rule => [
      "### " + rule.id, "Source: " + rule.sourceFile,
      "Pinned source digest: " + rule.sourceDigest + "; disposition: " + (rule.disposition ?? "unspecified"),
      rule.statement, rule.guidance ? "Guidance: " + rule.guidance : "",
      ...rule.exceptions.map(exception => "Exception: " + exception),
    ].filter(Boolean).join("\n")) : ["[none resolved]"]),
    gaps.length ? "Preparation scope: unavailable. No verdict is produced or gated by this receipt.\nGaps:\n" +
      gaps.map(gap => "- " + gap).join("\n") :
      "Preparation scope: ready; acceptance remains unverified and this receipt is not consumed by a verdict path.",
  ].join("\n\n");
  const preparationStatus = gaps.length ? "unavailable" as const : "ready" as const;
  const digest = preparationStatus === "ready" ? createHash("sha256").update(text).digest("hex") : null;
  const acceptanceHint = acceptanceStatus === "unverified-user-hint" ? { ...hint!, verification: acceptanceStatus } : null;
  return { preparationStatus, acceptanceStatus, gaps, candidateSha: input.candidateSha,
    acceptanceHint, packagePins, rules, digest, text };
}
