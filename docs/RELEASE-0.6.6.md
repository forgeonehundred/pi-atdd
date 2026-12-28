# pi-atdd 0.6.6 (TOO-10)

This release includes TOO-10: post-tool reconciliation skips git-ignored build output such as `target/` and `wasm/pkg/`, keeps ignored files under any `src/` directory observable, scopes ignored-file discovery at the Git pathspec level, and summarizes large read-only fast-forward deltas.

It also includes TOO-11 phase 1: handoff records carry bounded verified-state data and preserve the original launch task. Phase 2 (`handoff_note`, claimed state) is not included; it is pending the handoff-convention release.

PR #91 (TOO-10) was released without an independent review, by owner decision. PR #92 (TOO-11) was reviewed independently after merge: no code discrepancy was found; the review's only open point, the Flow owner-inspection record required by reviewer.inspectability.owner, was set aside by the owner until TOO-6 retires the Flow machinery.

## Licences

The vendored ATDD-Bun and ATDD-Flow licence review is documented in [RELEASE-0.6.5.md](RELEASE-0.6.5.md#licences): ATDD-Bun revision `5945d97e18310e7c862c08e73985400935d21346` and ATDD-Flow revision `2a66019a5ecf2b7a9f999ebfa04d04c9f548f19`. The conventions dependency remains pinned to `conventions-v0.1.2`.

## Verification and limits

Run `npm run check` and `npm run smoke:release` for the release candidate. The release smoke uses a locally tagged copy and isolated Pi settings; it does not publish a tag. The Pi 1.5.2 pin-bump changelog notice limitation remains open; see the [0.4.0 release notes](RELEASE-0.4.0.md).
