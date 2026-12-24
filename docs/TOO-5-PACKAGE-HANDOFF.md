# TOO-5 package handoff: review-only applicability

## Verified package state

Pi consumes `@forgeonehundred/atdd-conventions` pinned by `package.json` to `github:forgeonehundred/atdd#conventions-v0.1.2`. Its bundled `selectors/default.yaml` declares `review-reconciliation` with operations `[task, edit, create, review]` and task terms including `review`, `approve`, and `reconcile`. Therefore the current package does **not** supply review-only applicability: ordinary task wording can activate that convention. The package-owned rule text and canonical provenance stay package-owned; this repository does not patch the installed package or duplicate policy.

## Required canonical package change

In the conventions package's canonical selector registry, change `review-reconciliation` to be applicable only to the explicit `review` operation. Remove generic task terms as sufficient activation for this selector (and retain only package-owned review event criteria, if defined). Publish a new immutable package tag and update this consumer's pin in a separately authorized package-consumption change. Verify with the same selector fixture that review facts activate for `operation: review`, while task/edit/create controls do not. The external `forge-review` consumer must adopt the same package revision and equivalent review facts before cross-consumer parity can be claimed.

## Evidence boundary

The Pi adapter may emit `operation: review` only from its trusted explicit `/atdd-review-scope` command. Its preparation packet binds the observed candidate revision, package pin, and package-resolved rule text. Any acceptance text supplied to the command is labeled `unverified-user-hint`; a source string is not proof that the acceptance was read from Linear or belongs to this candidate. No tracker/plan acceptance verifier is currently connected.

The command appends a `pi-atdd-review-scope-receipt` entry and sends a `pi-atdd-review-scope` steer message. No supported Pi verdict command/tool consumes that receipt, so it cannot gate approval; the command is preparation-only. The exact integration seam is a future supported verdict entry point that consumes the receipt digest and exact candidate, independently validates acceptance from an authorized tracker/plan adapter, rejects absent/mismatched evidence, and only then applies the verdict policy. Until that seam exists, do not describe this receipt as making approval available or withholding a verdict. Fixture tests establish Pi-side preparation wiring only. They do not establish canonical package applicability, external consumer behavior, CI, or parity. Historical causation remains unverified.

Acceptance-03 clean/speculative/material verdict controls and Acceptance-04 final behavioral reconciliation are not established by this scope-receipt implementation; they need independent reviewer behavior and assembled-boundary evidence.
