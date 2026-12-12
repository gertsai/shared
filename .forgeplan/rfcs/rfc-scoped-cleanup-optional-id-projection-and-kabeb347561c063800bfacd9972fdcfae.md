---
assigned_number: 32
created: 2026-12-12
depth: standard
id: RFC-032
kind: rfc
links:
- relation: based_on
  target: prd-composable-resource-ownership-and-narrow-k547ac50de2dc2130c8fda419e35a9703
predicted_number: 32
slug: rfc-scoped-cleanup-optional-id-projection-and-kabeb347561c063800bfacd9972fdcfae
status: draft
title: Scoped cleanup, optional ID projection and ingest progress ports
updated: 2026-12-12
---

# RFC-032: Scoped cleanup, optional ID projection and ingest progress ports

## Summary

Scope resource cleanup to the owning connection. Use optional capabilities and injected callbacks instead of introducing a shared service hierarchy.

## Motivation
The web session cleanup pattern, optional projection by the storage host and injected notification callbacks all reduce coupling through composition. They do not require a storage vendor or a shared base-class hierarchy.

## Goals
Expose a synchronous cleanup scope and an optional ID reader, then demonstrate these plus an injected progress observer in the example and guides.

## Non-Goals

No replacement DI framework, new storage backend, analytics sink, change to authorization or new queue protocol.

## Options Considered
### Option A: Small structural ports and an owned cleanup scope
Use explicit callbacks and a narrow optional projected read on top of existing application and library contracts.
### Option B: Common abstract service class
Forces unrelated callers to share a lifetime and inheritance model.
### Option C: Keep local flags and always fetch full rows
Avoids new exports but cannot safely register after close and preserves the overfetching path.

## Trade-off Analysis
A is additive, testable without external services and avoids the migration risk of B while addressing the correctness gaps in C.

## Proposed Direction

- **Resource ownership:** give each accepted SSE connection its own synchronous `createCleanupScope()`. Mark the scope closed before invoking callbacks. Drain once in reverse registration order and report failures after all callbacks run. Run late registrations immediately. Never close the application graph with a connection.
- **Identifier reads:** use the optional `getUids` capability with the same guard, visibility and query rules as full reads. Return no identifiers if the identifier field is stripped. Read full rows only when the capability is absent; propagate projection failures.
- **Ingest example:** inject a progress observer into the use case. Both entrypoints report `persisted` only after both writes succeed. That event does not guarantee atomicity or durability. Event delivery and terminal responses belong to the caller.

The [implementation guide](../../guides/api-core/solid.md) distinguishes package exports from example wiring. See EVID-117 for local checks.

## Invariants
A projected read failure never retries a full read. A closed owner cannot acquire a live callback. Streams do not share ownership of resources. Successful persistence precedes success events.

## Risks & Open Questions
Synchronous callbacks may close before registration returns. Cache or transport errors must not be interpreted as unsupported capabilities. Existing behavior without an observer must not change.

## Implementation Phases
1. Add and test additive package contracts.
2. Exercise them through typed examples and existing service flows.
3. Run focused build, tests, typecheck, documentation and changeset preview.

## Rollback Plan
Restore example wiring before removing any new exports. No storage migration or external side effect is required.

## Affected Files
- packages/di/src/
- packages/entity-queries/src/
- examples/m9s-example/src/mol-services/sse-ingest.handler.ts
- examples/m9s-example/src/services/ingest/
- examples/m9s-example/tests/
- guides/BUILDING-APPS.md

## Related Artifacts
PRD-076, ADR-002, ADR-005 and ADR-007. The API transport port is tracked separately in RFC-031.
