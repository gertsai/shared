---
assigned_number: 117
created: 2026-12-12
depth: standard
id: EVID-117
kind: evidence
links:
- relation: informs
  target: prd-composable-resource-ownership-and-narrow-k547ac50de2dc2130c8fda419e35a9703
- relation: informs
  target: prd-portable-api-transport-settings-and-opt-in-kd307b5e0ff3f429bd10d3d393863fa8e
- relation: informs
  target: rfc-preserve-nats-and-subscriber-options-and-k22343d020b4ec22c90f2dd2d41c4340c
- relation: informs
  target: rfc-scoped-cleanup-optional-id-projection-and-kabeb347561c063800bfacd9972fdcfae
predicted_number: 117
slug: evidence-rfc-031-and-rfc-032-portable-api-and-kcd99d6503ed5843809209934cf5e3ef5
status: draft
title: 'RFC-031 and RFC-032: portable API and SOLID contract verification'
updated: 2026-12-12
---

## Structured Fields
verdict: supports
congruence_level: 3
evidence_type: test_result

## Measurement
Scoped checks in the shared working tree, Node 22.18.0, pnpm 10.29.2. Built the four changed libraries, installed the example with the frozen lockfile and exercised package entrypoints and the actual generated service handlers.

## Result
152 focused Vitest tests passed: api-core 66, api-pubsub 17, di 8, entity-queries 32, m9s-example 29. All five typechecks passed. Demo assertions matched in both a normal run and one with conflicting environment defaults. Dependency-cruiser found no violations over 164 modules and 400 dependencies. docs:check passed 13 tests and checked 16 documents, 208 links and 25 imports.

## Research

Compared service lifetimes with provider capabilities. The design keeps native adapters and isolates ownership in the caller.

## Hypotheses considered
Checked registration versus actual startup, matching query results across readers, synchronous termination before cleanup registration, event receipt during embedding and absence of success after write errors.

## Findings
NATS override and OpenAPI conflict regressions are covered. Pub/Sub startup resolves handles before attaching listeners. The package-consumer check passed with Pub/Sub 4.0.0 and 4.11.0 using local packed packages after preferring cached dependency downloads. Explicit cleanup and narrow read capability are exercised without a broker.

## Interpretation
The evidence supports the local contracts in PRD-075 and PRD-076. It does not assert release readiness of other changesets.

## Congruence Level Justification
CL3: the implementation and test subjects are from the same shared workspace; the example runs the public exports built there.

## Sources and Provenance
Local pnpm builds, typechecks and focused vitest run for the named packages. pnpm check:package-consumers, pnpm depcruise, pnpm run docs:check, pnpm --filter @gertsai-examples/m9s-example demo:contracts. Changesets readChangesets and assembleReleasePlan returned three pending changesets with twelve effective bumps.

## Limitations

These local checks did not use a live broker or an authenticated registry. The exact working-tree revision was not recorded. ESLint ignored api-pubsub; scoped oxlint reported four naming warnings and no errors. The version preview was not a publication receipt.

## Related Artifacts
PRD-075, RFC-031, PRD-076 and RFC-032.
