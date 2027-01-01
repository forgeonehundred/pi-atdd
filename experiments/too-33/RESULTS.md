# TOO-33 — T9 applicability expression experiment

**Verdict: partly expressible.** The pinned T9 SDK expresses and compiles a typed semantic `change` expression. The tested public API does not express pi-atdd's task/path/operation applicability resolution, mandatory `requires` closure, or convention proof paths. It therefore is not a substitute for the pi-atdd Datalog resolver in this experiment.

## Scope and interpretation

TOO-33 asks to “test expression via the channel”; IQ-137 describes T9 as a semantic compiler/Change Path API and separately describes ATDD applicability plus mandatory dependency resolution as a proposed matcher. Neither issue names a concrete API called “channel”. I interpret it narrowly as the public `@forgeonehundred/frg-t9-semantic-compiler` SDK API (`createT9` / `compileExpression`), not a new service, adaptation, or unimplemented generic resolver.

This is a minimal consumer-side test, not the full IQ-137 benchmark. Pi Datalog was evaluated on three explicit task/path/operation observations. T9 was evaluated with the public synthetic Company OS fixture and one valid Change Path plus one pi-atdd-shaped payload. These inputs are deliberately not claimed to be semantically equivalent: the mismatch is the missing conversion/resolution contract under test.

## Evidence

| Fixed pi-atdd observation | Datalog result | T9 API result / difference |
|---|---|---|
| Task-only: TOO-33 research wording, `task`, no path | `unresolved`, no IDs; graph reports 44 unresolved references | SDK has no task/operation selector interface. No T9 applicability output. Unknown is not proof of no applicable convention. |
| Review: acceptance/T9 applicability review, `review`, `extensions/atdd.ts` | `matched`: `shared.handoff.bounded-chain`, `shared.handoff.record-contents` | SDK does not accept path or operation facts and returns no convention activations/proofs. |
| Create: add T9-vs-Datalog test, `create`, experiment test path | `matched`: `shared.tracker.issue-mandatory`, `shared.tracker.unconfigured-notice` | SDK does not accept task/path/operation applicability facts or return convention activations/proofs. |

With the SDK's committed synthetic Company OS fixture, `createT9` returned `READY`; its documented customer/modify/financial → synthetic unit-selling-price/decrease Change Path compiled as `RESOLVED`. A payload shaped as a pi-atdd resolution request returned `REFUSED`. The compiler result has no `activations` field. The observed public methods include expression compilation, intention resolution, and numeric encode/decode; none is a convention selector or mandatory-prerequisite resolver.

The implementation comparison is grounded in `src/reasoning-context.ts` (selector facts, typed facts, and mandatory `requires` Datalog rules) and the pinned SDK's `docs/USAGE.adoc` / `docs/SPEC-v2.adoc` (typed expression compilation and its independent structural/ontology/execution limits). IQ-137 itself says the current T9 compiler does not resolve a complete governed change to ATDD convention obligations.

## Reproducibility and dependency boundary

Branch: `research/too-33-t9-expression`, based on `origin/main` at `933e31ef387c6b8a13ef7a772a67d09834990ded`. All installs/checkouts below were inside this worktree; no global or shared install was changed. Exact source URLs and commits are recorded in `deps.lock.json`.

- T9 package is pinned in this experiment's `package.json` and `package-lock.json` to `forgeonehundred/t9-compiler` commit `960b64cdded5291fd4aa4498c84c8e4ae9f8a26a` (SDK version `0.4.4`).
- SCK source checkout: `semantic-composition-kernel` commit `b0b62ac4b908bf5d794ee7f4b6a5577bdaaf8c31` (Cargo package `0.2.3`).
- CAS source checkout: `change-accounting-standard` commit `ba37b2ea5d0250b72d39d4578261fef39133ef6f` (Cargo package `0.1.0`, currently a private candidate).
- Storymaker source checkout: `storymaker` commit `11963c37ac4cbfea52daae018b7355cad3f726a5`; `bun install --frozen-lockfile` completed inside that checkout. Its lockfile installs its own existing T9/SCK ecosystem dependencies; this does not establish that Storymaker participates in applicability resolution.

SCK/CAS Cargo tests were not run: `cargo`/`rustc` are unavailable in the environment. The source checkouts are retained inside the worktree as experiment inputs, not committed as nested repositories. Re-run from the worktree root with `npm ci`, then `npm ci --prefix experiments/too-33`, then `npm run --prefix experiments/too-33 compare`; the experiment install re-fetches the pinned private Git dependency and needs the same repository access. Clone SCK, CAS, and Storymaker from the URLs/commits in `deps.lock.json` before their recorded install commands. Storymaker's frozen install is reproducible from its existing `bun.lock`.

## Limits

- Synthetic T9 fixture, not an admitted production ontology or real user/org evidence.
- No proposed T9 generic resolver exists in this tested SDK surface; this experiment tests current SDK expression, not the draft resolver described by IQ-137.
- Three Datalog observations are a small discriminating sample, not per-profile parity or held-out evaluation. Datalog itself reports 44 unresolved graph edges; missing/unresolved requirements are retained as a coverage limitation, not treated as false.
- No cross-profile closure parity, exception semantics, Driver projection, observed-effect verification, performance/cost benchmark, or full IQ-137 acceptance suite was tested.
- This does not alter IQ-137 or claim any of its acceptance criteria are complete.
