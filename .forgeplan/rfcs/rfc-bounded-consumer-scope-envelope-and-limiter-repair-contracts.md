---
assigned_number: 30
created: 2026-11-03
depth: standard
id: RFC-030
kind: rfc
links:
- relation: based_on
  target: prd-verified-consumer-contract-and-limiter-repairs
predicted_number: 30
slug: rfc-bounded-consumer-scope-envelope-and-limiter-repair-contracts
status: active
title: Bounded consumer scope, envelope and limiter repair contracts
updated: 2026-11-03
---

## Summary

Repair the single-record read, error envelope, gateway defaults and consumer declarations in PRD-074. The public IP helper and the legacy response format retain their existing defaults.

## Motivation

A document guard alone does not enforce field restrictions. An HTTP response and its error body should report the same status. Default limits need a connection identity, and declarations must work outside the monorepo.

## Options Considered

1. **Chosen: local repairs with explicit contracts.** Enforce single-read pins, preserve authoritative response status, restrict the gateway caller's trust, repair example identity sources, keep upstream type identity with extension-explicit imports, and add an installed-consumer gate.
2. **Rejected: broad public-default/API migration.** Changing every IP helper caller, adding a generic authorizer or automatically exposing arbitrary numeric error fields adds compatibility and security risk without repairing a demonstrated requirement.
3. **Rejected: documentation-only or one-case exceptions.** Ignored scope options and duplicated status derivation are executable defects; fixing only 422 or documenting header spoofability does not remove them.

## Proposed Direction

### Single-record scope
Run the document guard first. Reject non-array or nonempty query constraints before storage; use `loadPage` for filtered queries. After `getDoc`, enforce lifecycle rules and each server-owned pin before returning projected data. Compare own string keys literally, without traversing dotted paths. A missing field or an undefined expected value never grants access. Object values compare by identity.

### Error envelope
Use an integer `info.http_code` between 400 and 599 as the error status, otherwise fall back to 500. Prefer registered response-code classifications to coarse status categories. Only a boolean `retryable` overrides the code default. Keep the legacy response format and registered string-code conflicts. Numeric framework errors retain the existing translation policy.

### Limiter identity
Use the connection address for default gateway and example pre-authentication limits. Clients behind a proxy may share a bucket. Use a custom key only when the ingress sanitizes forwarding headers and clients cannot bypass it. Keep the public `extractClientIp` defaults and verified-tenant SSE caps unchanged.

### Declarations and dependencies
Publish the Bunyan and QS declaration dependencies, type the logger stream from the SDK and keep the Pub/Sub error class identity with an extension-explicit import. Check strict NodeNext ESM/CJS and Bundler consumers against packed dependencies with library checking enabled. Keep compatible dependency branches separate. Document optional storage peers.

## Implementation Phases

1. Exercise the read, HTTP and limiter contracts in isolated regressions.
2. Rebuild and install the package closure outside the workspace.
3. Run the SDK compatibility matrix and review migration notes.

## Ownership and Integration

The query package owns visibility checks, the envelope owns the response body and the gateway owns its default key. The reference application configures its own pre-authentication limits.

## Release and Verification Decisions

See the [entity-queries changelog](../../packages/entity-queries/CHANGELOG.md) for 2.0.0 and the [upgrade guide](../../guides/api-core/INDEX.md) for api-core 0.10.0. Related releases include api-envelope and errors 0.3.1 and api-pubsub 0.3.0. EVID-115 and EVID-116 describe local checks, not registry access.

## Invariants

Document guards precede storage. No single-record row is returned before scope/lifecycle checks, and undefined expected pins never grant access. Unsupported single-read constraints are not silently ignored. Known response-code meaning and explicit boolean retryability metadata remain authoritative under the documented classification precedence. Default limiter keys do not trust raw request headers; public helper defaults and verified-tenant SSE caps are unchanged. No source aliases, relaxed compiler checks, registry credentials, production probes or publication are used as acceptance shortcuts.

## Rollback Plan

Correct released behavior with a reviewed follow-up version. Recheck dependent declarations and the read policy before rollout. Do not restore affected dependency versions.
