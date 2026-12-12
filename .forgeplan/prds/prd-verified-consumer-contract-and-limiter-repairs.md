---
id: PRD-074
kind: prd
title: "Verified consumer-contract and limiter repairs"
depth: standard
status: active
assigned_number: 74
created: 2026-11-03
predicted_number: 74
slug: prd-verified-consumer-contract-and-limiter-repairs
updated: 2026-11-03
---

## Problem

Single-record reads ignored scope constraints, HTTP error bodies could disagree with the response status, and default rate limits relied on request headers. Strict TypeScript consumers also found declaration and adapter dependency problems that workspace checks missed. A caller could request a constrained read and receive a row even though that constraint was never applied. Consumers installing the build also needed type declarations unavailable outside the workspace.

## Goals

- Prevent returning records outside explicit server-owned scope while preserving document authorization order.
- Keep error status and supported classifications coherent across response formats.
- Make default limiter identities independent of untrusted request headers.
- Make built packages usable by strict external consumers and document feature-specific peer requirements.
- Remove the confirmed affected dependency versions through compatible updates and verify the toolchain migration.

## Non-Goals

Do not change numeric framework error translation, the public IP helper defaults, database schemas or authorization policy. Registry permissions, production configuration and publication are outside the repair.

## Functional Requirements

- [x] FR-001: A consumer can rely on a single-record read to execute its document guard before storage, enforce supported server-owned field pins before returning projected data, and reject unsupported nonempty query constraints rather than silently ignore them.
- [x] FR-002: A consumer can receive error bodies that preserve the authoritative error status and use deliberate, non-misleading classifications; the legacy response format and already-working typed conflict path must remain intact.
- [x] FR-003: An operator can use default gateway and example pre-auth limiting that derives identity from the connection, not raw tenant/IP headers. Explicit trusted-ingress configuration must remain possible.
- [x] FR-004: A developer can resolve public declarations in supported strict consumer modes without weakening the compiler, and adapter documentation must distinguish root use from optional-feature prerequisites.
- [x] FR-005: A maintainer can remediate dependencies while preserving separate compatible major branches; toolchain upgrades must pass actual workspace checks before acceptance.

## Non-Functional Requirements

No additional storage/network operations for single-record pins; matching is linear in pin count without avoidable temporary arrays. Browser-safe packages remain browser-safe. Existing compiler and quality checks are not weakened. No production system or credential state changes. Consumer fixtures clean up after success or failure.

## Target Users

Consumers of the shared read helpers, gateway and error envelope; developers installing published packages; maintainers of the reference application and release pipeline.

## Constraints

Keep the dual ESM/CJS build and the supported TypeScript consumer modes. Document the two behavior changes for upgrading consumers. Do not edit generated files.

## Acceptance Criteria

- FR-001: Matching, mismatching, missing and multiple scope pins, guard-first denial, literal top-level keys, null/object/undefined behavior, and rejected single-read query constraints have deterministic coverage.
- FR-002: Supported error response codes have coherent body status/classification; parser behavior for relevant additional statuses is deliberate; typed 409, legacy responses and unknown-error handling retain their contracts.
- FR-003: Header rotation cannot change the default gateway or example pre-auth limiter identity at a fixed socket; SSE tenant authentication and concurrent-stream caps remain separate controls.
- FR-004: Real rebuilt tarballs pass strict NodeNext ESM/CJS and Bundler consumer checks, including minimum/current peer controls; required transitive type declarations are available without undocumented manual installation.
- FR-005: Relevant tests, build, typecheck and lint pass; source changes receive independent review. Compatible parser/proxy dependency paths and the chosen test toolchain version are verified.

## Related Artifacts

See RFC-030, EVID-115 and EVID-116. The implementation landed in [#143](https://github.com/gertsai/shared/pull/143). See the [upgrade guide](../../guides/api-core/INDEX.md) for the released behavior.
