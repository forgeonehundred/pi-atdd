# pi-atdd 0.6.5 (TOO-4)

The extension is now a pure consumer of the canonical conventions: it holds no convention data and installs `@forgeonehundred/atdd-conventions` from the public `forgeonehundred/atdd` repository at tag `conventions-v0.1.2`, with no token. `coach.workflow.lifecycle` is delivered only when `atdd-pi.yaml` declares `workflow.root` (TOO-1). Package 0.1.2 adds `planner.presentation.identity-invariance`.

ATD-37, ATD-49, ATD-51, ATD-52 and TOO-2 are not included.

## Licences

The vendored ATDD-Bun and ATDD-Flow content now ships inside `@forgeonehundred/atdd-conventions` (tag `conventions-v0.1.2`), not in this repository. The [0.4.0 licence review](RELEASE-0.4.0.md#licences) still applies to the same pinned revisions:

- `vendor/atdd-bun`, revision `5945d97e18310e7c862c08e73985400935d21346`: no upstream licence found at that revision; the owner approved shipping the vendored content.
- `vendor/atdd-flow`, revision `2a66019a5ecf2b7a9f999ebfa04d04c9f548f19`: MIT; its notice travels in the package at `vendor/atdd-flow/LICENSE`.

## Verification and limits

Run `npm run check` and `npm run smoke:release` for the release candidate. The release smoke uses a locally tagged copy and isolated Pi settings; it does not publish a tag. The Pi 1.5.2 pin-bump changelog notice limitation remains open; see the [0.4.0 release notes](RELEASE-0.4.0.md).
