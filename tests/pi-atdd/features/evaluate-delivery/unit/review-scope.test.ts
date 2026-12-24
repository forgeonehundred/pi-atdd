// URN: test:pi-atdd:evaluate-delivery:E001-UNIT-006
// Acceptance: acc:pi-atdd:E001-UNIT-006
// Linear TOO-5 acceptance exercised: Acceptance-01, Acceptance-02 and Acceptance-05.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog, loadConfig, type Selector } from "../../../../../src/catalog.ts";
import { ReasoningSession, type Reconciliation } from "../../../../../src/reasoning-context.ts";
import { buildReviewScope, type ReviewScopeInput } from "../../../../../src/review-scope.ts";

function setup(selectors?: Selector[]) {
  const config = loadConfig(process.cwd());
  const catalog = loadCatalog(config.sources, process.cwd());
  return { catalog, session: new ReasoningSession(catalog, selectors ?? config.selectors, config.profile) };
}
const valid = (context: Reconciliation, currentSha = "a".repeat(40)): ReviewScopeInput => ({
  candidateSha: currentSha,
  currentSha,
  acceptanceHint: { id: "TOO-5/Acceptance-01", source: "user supplied: Linear TOO-5",
    statement: "The candidate and review scope should be prepared.", verification: "unverified-user-hint" },
  context,
});

test("TOO-5 A01: preparation packet binds exact candidate, marks acceptance hint unverified, and includes pinned rules", () => {
  const { session } = setup();
  const context = session.observe({ scope: "review", task: "explicit review", operation: "review",
    origin: "pi-event", provenance: "pi-command:/atdd-review" });
  const packet = buildReviewScope(valid(context));
  assert.equal(packet.preparationStatus, "ready");
  assert.equal(packet.acceptanceStatus, "unverified-user-hint");
  assert.equal(packet.acceptanceHint?.verification, "unverified-user-hint");
  assert.match(packet.text, /not consumed by a verdict path/);
  assert.match(packet.text, /Candidate SHA: a{40}/);
  assert.match(packet.text, /TOO-5\/Acceptance-01/);
  assert.match(packet.text, /user supplied: Linear TOO-5/);
  assert.match(packet.text, /Acceptance status: unverified-user-hint/);
  assert.ok(packet.rules.some(rule => rule.id === "reviewer.reconciliation.behavioral"));
  assert.ok(packet.rules.every(rule => rule.statement.length > 0 && rule.sourceDigest.length === 64));
  assert.ok(packet.text.includes(packet.rules.find(rule => rule.id === "reviewer.reconciliation.behavioral")!.statement));
  assert.deepEqual(packet.packagePins, context.provenance.map(source => ({ id: source.id, digest: source.digest })));
});

test("TOO-5 A02: candidate drift and missing acceptance source make preparation unavailable", () => {
  const { session } = setup();
  const context = session.observe({ scope: "review", task: "explicit review", operation: "review",
    origin: "pi-event", provenance: "pi-command:/atdd-review" });
  const base = valid(context);
  assert.equal(buildReviewScope({ ...base, candidateSha: "b".repeat(40) }).preparationStatus, "unavailable");
  assert.equal(buildReviewScope({ ...base, acceptanceHint: { ...base.acceptanceHint, source: "" } }).preparationStatus, "unavailable");
  assert.equal(buildReviewScope({ ...base, acceptanceHint: { ...base.acceptanceHint, statement: "" } }).acceptanceStatus, "missing");
  assert.equal(buildReviewScope({ ...base, context: { ...context, activations: [] } }).preparationStatus, "unavailable");
  assert.equal(buildReviewScope({ ...base, context: { ...context, provenance: [] } }).preparationStatus, "unavailable");
  const brokenPin = context.provenance.map((source, index) => index === 0 ? { ...source, digest: "not-a-pin" } : source);
  assert.equal(buildReviewScope({ ...base, context: { ...context, provenance: brokenPin } }).preparationStatus, "unavailable");
  assert.match(buildReviewScope({ ...base, candidateSha: "b".repeat(40) }).gaps.join(" "), /candidate.*mismatch/i);
});

test("TOO-5 A05: injected package review-only selectors activate only for explicit review facts", () => {
  const { catalog } = setup();
  const fixture: Selector[] = [{ id: "fixture-review-only", operations: ["review"], always: true,
    rules: ["coder.architecture.hierarchy-import"] }];
  const session = new ReasoningSession(catalog, fixture);
  const review = session.observe({ scope: "review", task: "same input", operation: "review",
    origin: "pi-event", provenance: "pi-command:/atdd-review" });
  const nonReview = session.observe({ scope: "task", task: "same input", operation: "task",
    origin: "pi-event", provenance: "Pi before_agent_start" });
  assert.ok(review.activations.some(item => item.id === "coder.architecture.hierarchy-import"));
  assert.ok(!nonReview.activations.some(item => item.id === "coder.architecture.hierarchy-import"));
});

test("TOO-5 A05: current package review applicability is not review-only and requires package handoff", () => {
  const { catalog } = setup();
  const config = loadConfig(process.cwd());
  const reviewSelector = config.selectors.find(item => item.id === "review-reconciliation");
  assert.ok(reviewSelector);
  assert.deepEqual(reviewSelector.operations, ["task", "edit", "create", "review"]);
  assert.ok(catalog.rules.has("reviewer.reconciliation.behavioral"));
});
