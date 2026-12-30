# pi-atdd 0.6.7 (TOO-23, TOO-8)

This release includes TOO-23: guidance-only edits are no longer refused (owner decision); each rule is delivered in full once per task and referenced in one line afterwards; agent pages omit canonical paths, SHA-256 provenance and trigger proof, which the session receipt keeps. Edits are still refused when mandatory rule dependencies are unresolved or rule activation fails. Only the tracker check runs locally as a detector; other strict rules are enforced by CI and review. Role filtering of reviewer rules moves to the conventions package (TOO-5); the preflight volume reduction was not measured.

It also includes TOO-8 reviewer isolation: reviewer launches get only `read`, `grep` and `find`, no MCP tools, no personal GitHub token, and a dedicated checkout of the PR head. Reviews posted under the GitHub App identity are not included yet.

PR #95 (TOO-8) and PR #96 (TOO-23) were each approved by an independent reviewer after CI passed. The Flow owner-inspection rule (`reviewer.inspectability.owner`) remains set aside by the owner until TOO-6 retires the Flow machinery.

## Licences

The vendored ATDD-Bun and ATDD-Flow licence review is documented in [RELEASE-0.6.5.md](RELEASE-0.6.5.md#licences): ATDD-Bun revision `5945d97e18310e7c862c08e73985400935d21346` and ATDD-Flow revision `2a66019a5ecf2b7a9f999ebfa04d04c9f548f19`. The conventions dependency remains pinned to `conventions-v0.1.2`.

## Verification and limits

Run `npm run check` and `npm run smoke:release` for the release candidate. The release smoke uses a locally tagged copy and isolated Pi settings; it does not publish a tag. The Pi 1.5.2 pin-bump changelog notice limitation remains open; see the [0.4.0 release notes](RELEASE-0.4.0.md).
