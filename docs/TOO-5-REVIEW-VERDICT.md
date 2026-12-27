# TOO-5 review verdict boundary

`/atdd-review-verdict` is the supported fail-closed entry point for TOO-5 AC-02. It accepts a JSON object containing the review `receipt` and `candidateSha`, checks the receipt's digest, candidate binding, preparation status, rule identities, and pinned provenance, and reports named gaps. Missing, malformed, mismatched, or caller-asserted evidence cannot result in approval.

The current implementation always returns `notice` with `approvalAllowed: false`. Receipt fields and caller-supplied acceptance status are not trusted proof. The actual plan/package-derived receipt can be checked for internal consistency, but there is no trusted independent acceptance verifier or reviewer-proof integration yet. Do not interpret a structurally valid receipt, passing tests, or this command's output as a governed approval.

Positive approval remains unavailable. TOO-5 AC-03's clean/speculative/material classification and evidence-backed blocking findings also remain unimplemented; its current test protects only the boundary that caller labels cannot mint approval. Both require further independent reviewer integration and behavioral verification before they can be claimed complete.
