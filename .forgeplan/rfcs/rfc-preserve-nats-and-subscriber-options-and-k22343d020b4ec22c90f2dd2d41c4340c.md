---
assigned_number: 31
created: 2026-12-12
depth: standard
id: RFC-031
kind: rfc
links:
- relation: based_on
  target: prd-portable-api-transport-settings-and-opt-in-kd307b5e0ff3f429bd10d3d393863fa8e
predicted_number: 31
slug: rfc-preserve-nats-and-subscriber-options-and-k22343d020b4ec22c90f2dd2d41c4340c
status: draft
title: Preserve NATS and subscriber options and project documented REST operations
updated: 2026-12-12
---

# RFC-031: Preserve NATS and subscriber options and project documented REST operations

## Summary
Adapt the three portable API patterns in PRD-075 within the existing NATS configuration, Pub/Sub integration and OpenAPI service boundaries.

## Motivation
Moleculer 0.14.35 re-parses url into connection options. The subscriber schema currently discards its options. Existing schema aggregation takes a prebuilt document and cannot select explicitly documented operations from registered actions.

## Goals
Preserve subscriber flow control and broker credentials at SDK boundaries. Allow service authors to derive paths and descriptions from registered REST actions with supplied response schemas.

## Non-Goals

No authentication redesign, new server policies, JSDoc parsing, change of gateway routes or automatic exposure of handlers.

## Options Considered
### Option A: Adapt existing boundaries
Keep current APIs and defaults, add explicit documented action metadata and a pure paths builder. Only callers opting in change their documents.
### Option B: Replace transport and schema libraries
Larger peer migration and risk to existing TypeScript consumers, with no necessary capability gain.
### Option C: Configure every application separately
Avoids shared code but duplicates settings and lets documentation drift.

## Trade-off Analysis
A requires three isolated changes but preserves the dependency graph. B has the highest compatibility cost. C fails to address existing silently dropped options.

## Proposed Direction

- **NATS:** preserve explicit `servers` and legacy URL-only configuration. When credentials are supplied separately, use the v2 server list so URL parsing does not replace them. A separate password requires a username.
- **Pub/Sub:** propagate client options to existing and newly created handles. Preserve the defaults when options are absent. Await registration and reject startup if preparation fails. Flow control sets client targets, not hard limits or server-side policy.
- **OpenAPI:** use the explicitly supplied `openapi.path`, the registered REST method and the stable action path as `operationId`. Do not infer the gateway mount. Include supplied schemas, summaries and descriptions. Exclude unmarked, disabled, hidden and non-REST actions. Reject conflicting operations. Keep prebuilt documents compatible with `createOpenApiService`.

See the [API guide](../../guides/api-core/INDEX.md) and EVID-117.

## Risks & Open Questions
Client pull options differ from subscription creation metadata. Validate actual v4 client signatures, pin tests at SDK boundaries and compile both consumer versions. Generated paths must not include unmarked internal actions. Operator-provided broker overrides remain authoritative.

## Implementation Phases
1. Correct NATS and subscriber configuration with regression coverage and package usage notes.
2. Add opt-in REST documentation metadata and a composable paths builder. Exercise through real controller registration and local schema delivery.
3. Run focused build, type, lint, test, docs and consumer gates. Record evidence without publishing packages.

## Affected Files
- packages/api-core/src/moleculer/moleculerConfig.template.ts
- packages/api-pubsub/src/schema.ts
- packages/api-pubsub/src/types.ts
- packages/api-pubsub/src/lifecycle.ts
- packages/api-pubsub/src/methods.ts
- packages/api-core/src/lib/controller/types.ts
- packages/api-core/src/moleculer/index.ts
- packages/api-core/src/__test__/
- packages/api-core/README.md
- packages/api-pubsub/README.md

## Invariants
An unmarked action never creates a documented operation. Explicit transport settings remain authoritative. Existing subscriptions are not reconfigured on the server. No existing schema is modified.

## Rollback Plan
Revert each adapter change independently and rebuild its package; remove calls to the opt-in helper before reverting its export. There is no storage migration.

## Related Artifacts
PRD-075; prior example schema work SPEC-019. Independent of RFC-030 numeric HTTP policy.
