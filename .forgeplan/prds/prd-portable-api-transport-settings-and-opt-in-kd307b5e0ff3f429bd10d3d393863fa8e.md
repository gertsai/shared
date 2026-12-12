---
id: PRD-075
kind: prd
title: "Portable API transport settings and opt-in operation documentation"
depth: standard
status: draft
assigned_number: 75
created: 2026-12-12
predicted_number: 75
slug: prd-portable-api-transport-settings-and-opt-in-kd307b5e0ff3f429bd10d3d393863fa8e
updated: 2026-12-12
---

# PRD-075: Portable API transport settings and opt-in operation documentation

## Executive Summary
### Vision
Operators should be able to rely on configured transport settings. API consumers and assistants should be able to discover explicitly documented operations without reading handlers.
### Problem
Broker configuration loses separately supplied connection settings. Subscriber registration accepts options but drops them before starting the listener. Route descriptions are maintained separately from action definitions. Operators can configure resource limits that appear valid but are never applied. Service authors cannot attach a public description to a registered operation and reuse that description in generated client documentation. This makes capacity planning unreliable and requires manual reconciliation of the published contract.
### Target Users
Service maintainers, API consumers and documentation tooling.

## Success Criteria
Before release, both supported subscriber client versions compile, separate connection settings survive adapter resolution, and a mixed set of actions emits only documented routes.

## Product Scope
Transport configuration, subscriber option propagation and opt-in operation metadata. No changes to application storage, provider-specific data models, release infrastructure or existing endpoints.

## User Journeys
An operator sets a broker address and separate login. A subscriber limits concurrent work on existing and new subscriptions. A service author marks a public operation and supplies a short summary and contract for documentation.

## Functional Requirements
- FR-001: Preserve the configured broker destination and separate connection settings without changing other transport modes.
- FR-002: Apply subscriber options to both existing and newly created subscriptions while preserving legacy defaults when omitted.
- FR-003: Generate documented endpoint paths and methods with stable operation IDs, summaries and descriptions only on explicit inclusion. Do not expose internal actions by inference.

## Non-Functional Requirements
No additional runtime dependency, no external infrastructure needed for regression tests, no automatic changes to a running service or previously generated documents.

## Acceptance Criteria
- AC-001 (FR-001): Broker adapter tests distinguish URL-derived settings from separate fields and preserve local and alternative modes.
- AC-002 (FR-002): Tests observe flow control across the registration boundary for both resource branches. The strict installed-consumer matrix compiles on both supported client versions.
- AC-003 (FR-003): String and object route registrations emit the expected operation metadata; disabled and non-REST actions are absent, conflicts fail visibly, and current schema consumers remain compatible.

## Dependencies
Existing API broker factory, subscriber lifecycle, action registration and schema aggregation.

## Risks & Mitigations
Preserve explicit overrides. Do not claim that opening a subscription changes server metadata. Require affirmative publication rather than guessing from names.

## Timeline
Transport fixes first, followed by opt-in documentation and focused verification before release review.

## Stakeholders
Shared infrastructure and service maintainers.

## Affected Files
- packages/api-core/src/moleculer/
- packages/api-core/src/lib/controller/types.ts
- packages/api-pubsub/src/

## Related Artifacts

RFC-031 defines the adapter contracts. EVID-117 covers local verification. See the [upgrade guide](../../guides/api-core/INDEX.md) for api-core 0.10.0 and api-pubsub 0.3.0.
