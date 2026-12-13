---
assigned_number: 33
author: null
created: 2026-12-13
depth: standard
id: RFC-033
kind: rfc
links:
- target: prd-native-type-checks-with-backwards-k03c526ebd5aedf047279426cc537863f
  relation: based_on
parent_epic: null
prd: null
predicted_number: 33
slug: rfc-split-native-type-checking-from-the-k339c0123e124f43b2b66c06781f14f40
status: draft
tags: []
title: Split native type checking from the declaration compiler and transform the example with ttsc
updated: 2026-12-13
valid_until: null
---

---
assigned_number: 33
created: 2026-12-13
prd: null
predicted_number: 33
slug: rfc-split-native-type-checking-from-the-k339c0123e124f43b2b66c06781f14f40
updated: 2026-12-13
---


# Split native type checking from the declaration compiler and transform the example with ttsc

## Summary

Use TypeScript 7.0.2 for library type checks and the backend example. Keep the JavaScript compiler API available for tsup declaration emit, tests and framework tooling.

## Motivation

The native binary cannot stand in for the legacy programmatic API. The application needs actual validation code at runtime, whereas published packages require stable imports, requires and declaration maps.

## Goals

Preserve ESM and CJS delivery, explicit strictness and the existing consumer baseline. Make missing transforms visible in the example and prevent compiler selection by accidental PATH order.

## Non-Goals

No wholesale replacement of package bundling, no public API migration and no automatic publication.

## Options

1. Replace every compiler at once. Rejected: the declaration bundler and legacy plugins import the JS API.
2. Retain the old compiler everywhere. Rejected: native diagnostics and consumer compatibility would go untested.
3. Split compilers by role. Selected: keep the API-compatible compiler for tooling and explicitly route native checks and the example through their own compiler. Extra installation cost is confined to development.

## Implementation Phases

1. Pin compiler versions, modernize package resolution and specify required ambient types.
2. Build the reference backend with ttsc and typia 15. Exercise emitted validators and make the Go prerequisite explicit in CI.
3. Compile strict packed consumers under TypeScript 5.9 and 7 in NodeNext and Bundler modes. Check exports and application behavior before merging.

## Risks

Native binaries and plugin compilation must work on development and CI hosts. Do not mask failures with broader skip settings, suppressed diagnostics or runtime validation substitutes.

## Testing

Run frozen installation, library type checks, dual builds, packed-consumer probes, backend tests and the built example demo. Review CI on the exact commit.

## Rollback

Revert the toolchain PR and reinstall the previous frozen lockfile. No database or package release changes are required.

## Related Artifacts

PRD-077.

## Proposed Direction

Make library checks resolve a pinned native binary independently of the TypeScript API used by build plugins. Use package-local tooling for the backend. Retain the old consumer check alongside native diagnostics.

## Invariants

No new compiler is required to run an installed library. Never substitute unchecked requests for generated validation, remove a supported entry point or suppress failing type tests.