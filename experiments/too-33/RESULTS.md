# TOO-33 — engineering-domain T9 applicability follow-up

**Verdict: 3/3 convention-set matches with an explicit domain mapping; native T9 convention resolution is not demonstrated.** The T9 SDK compiled each engineering change to its configured Object of Control (OoC). A separate, hand-authored OoC-to-convention mapping produced the same convention IDs as pi-atdd's Datalog resolver for all three cases. T9's compiled output itself contains no convention IDs, selector activations, or proof paths, so the successful parity is conditional on that mapping and does not show that T9 independently derives applicability.

## Setup and method

This follow-up uses a deliberately small synthetic engineering perimeter and snapshot in `engineering-domain.mjs`, rather than the SDK's demo Company OS fixture. The domain has three Objects of Control: `seat-lease`, `handoff-record`, and `pull-request`. Each control has a semantic change expression and an explicit mapping to convention IDs. For each case, `createT9` and `compileExpression` are run against the custom pinned domain; pi-atdd's existing `resolveContext` runs on the paired task, path, and operation (`task`). The test checks T9's resolved OoC identity and exact ordered convention-ID equality with Datalog.

## Results

| Engineering change / OoC | T9 | Datalog | Exact convention-set match |
|---|---|---|---|
| Seat lease | `RESOLVED`, `TOO-33:ooc:seat-lease` | `matched` | Yes — `coder.phase.discipline`, `shared.tracker.issue-mandatory`, `shared.tracker.unconfigured-notice`, `tester.acceptance.binding-declared`, `tester.test.carries-urn-identity` |
| Handoff record | `RESOLVED`, `TOO-33:ooc:handoff-record` | `matched` | Yes — `shared.handoff.bounded-chain`, `shared.handoff.record-contents`, `shared.tracker.issue-mandatory`, `shared.tracker.unconfigured-notice` |
| Pull request | `RESOLVED`, `TOO-33:ooc:pull-request` | `matched` | Yes — `coder.tracker.issue-in-branch-and-pr`, `shared.tracker.issue-mandatory`, `shared.tracker.unconfigured-notice` |

`npm run --prefix experiments/too-33 test` passed (1 test, 3 cases); `npm run --prefix experiments/too-33 compare` reported `sdkStatus: READY`, `caseCount: 3`, `parity: true`.

## Interpretation and limits

- The T9 domain mapping is the bridge: T9 validates the change and canonical OoC; the experiment's explicit table supplies convention IDs. Removing or changing that table changes the asserted convention set without changing T9 semantics. The experiment therefore supports deterministic mapping as a domain-configuration pattern, not convention discovery by the current SDK.
- Datalog's result includes `shared.tracker.unconfigured-notice` in each case even though this repo's `atdd-pi.yaml` names Linear. This is recorded as the resolver output, not interpreted as proof that the tracker is actually unconfigured. The test compares IDs, not the correctness of that policy decision.
- The domain, pins, objects, and mapping are synthetic research inputs, not an admitted production ontology or approved convention registry.
- Three selected tasks are a small sample. They do not establish parity across profiles, edge cases, unmapped/ambiguous objects, exceptions, mandatory dependency behavior outside these cases, or unresolved graph edges.
- No IQ-137 acceptance criteria are claimed, and IQ-137 was not edited.

## Reproduction

From this worktree: `npm ci`, `npm ci --prefix experiments/too-33`, then `npm run --prefix experiments/too-33 test` and `npm run --prefix experiments/too-33 compare`. Installs were confined to this worktree; no secret was supplied or written.
