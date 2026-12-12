---
id: PRD-076
kind: prd
title: "Composable resource ownership and narrow application ports"
depth: standard
status: draft
assigned_number: 76
created: 2026-12-12
predicted_number: 76
slug: prd-composable-resource-ownership-and-narrow-k547ac50de2dc2130c8fda419e35a9703
updated: 2026-12-12
---

# PRD-076: Composable resource ownership and narrow application ports

## Executive Summary
### Vision
Demonstrate interchangeable implementations and explicit resource ownership in a running service without adding a second application framework.
### Problem
The example can finish a stream synchronously before its unsubscribe function is available. The worker and inline ingest paths report progress at different points in the same operation. Consumers requesting only identifiers still have to retrieve whole records. These gaps make application behavior depend on its execution mode and on incidental properties of the current provider.
### Target Users
Library consumers, developers building a service, and maintainers adding new adapters.

## Success Criteria
Before release, deterministic tests must show identical identifier results across two readers, exactly-once cleanup under synchronous termination and consistent progress around successful and failed operations.

## Product Scope
One reusable cleanup facility, an optional narrow read capability, example integrations and usage guides. No change of storage provider, global container, persistent session policy or application protocols.

## User Journeys
An application closes an event stream and immediately admits a replacement. A board requests only identifiers without transferring full records. Queue and inline callers reuse the same progress contract.

## Functional Requirements
- FR-001: Resource owners register callbacks on acquisition, close once and clean up resources that arrive after close.
- FR-002: A capable reader can return only identifiers under the same visibility, lifecycle, field and pagination rules as full reads.
- FR-003: Report progress when work starts and after both writes succeed, irrespective of how a caller starts the work.
- FR-004: Document the concrete ownership and substitution rules with runnable examples, dependency boundaries and release notes.

## Non-Functional Requirements
No additional external services for tests. Keep current reader and application callers source compatible. Do not depend on vendor-specific application data.

## Acceptance Criteria
- AC-001 (FR-001): Test reentry, exceptions, late registration and synchronous stream termination with no lingering timer or occupied slot.
- AC-002 (FR-002): Prove fallback and projection parity, guard denial before reads, no full read on projection failure and no hidden identifier exposure.
- AC-003 (FR-003): Check progress around pending work in both entrypoints and absence of success on failed writes.
- AC-004 (FR-004): Verify guide discovery, runnable example and changeset preview.

## Dependencies
Existing service ownership, application ports, query checks and shared metadata contracts.

## Risks & Mitigations
A connection must never release shared services. An optional capability must not bypass policy. Keep delivery details in caller adapters.

## Timeline
Integrate and verify before the next release preview. Publish only after explicit approval of versions.

## Stakeholders
Library and example maintainers.

## Affected Files
- packages/di/src/
- packages/entity-queries/src/
- examples/m9s-example/
- guides/

## Related Artifacts

RFC-032, ADR-002, ADR-005, ADR-007 and EVID-117. See the [implementation guide](../../guides/api-core/solid.md) for di 0.4.0, entity-queries 2.0.0 and the reference application.
