---
assigned_number: 118
author: null
created: 2026-12-13
depth: tactical
id: EVID-118
kind: evidence
links:
- target: prd-native-type-checks-with-backwards-k03c526ebd5aedf047279426cc537863f
  relation: informs
- target: rfc-split-native-type-checking-from-the-k339c0123e124f43b2b66c06781f14f40
  relation: informs
parent_epic: null
predicted_number: 118
slug: evidence-rfc-033-native-typescript-checks-ke117df18c0aa72cd14cd7e50b78fffad
status: draft
tags: []
title: 'RFC-033: native TypeScript checks, emitted validators and packed consumers'
updated: 2026-12-13
valid_until: null
---

---
assigned_number: 118
created: 2026-12-13
predicted_number: 118
slug: evidence-rfc-033-native-typescript-checks-ke117df18c0aa72cd14cd7e50b78fffad
updated: 2026-12-13
---

# Native toolchain and consumer verification

## Structured Fields

verdict: supports
congruence_level: 3
evidence_type: measurement

## Measurement

On 7af9e0d9dc3933b3b0c90385171d0ba2790fd814, run the frozen install, pnpm build, the emitted contracts demo, pnpm test, pnpm typecheck and pnpm check:package-consumers. Inspect separate CI jobs for lint, documentation routes, dependency rules, package metadata, type exports and version intent.

## Result

Seven CI jobs passed. The 43 Vitest summaries reported 5884 passes and 116 skips, including 121 passes and 3 skips in the backend. Both emitted action cases and four database-free CLI preflight cases ran. Local library builds and native checks covered all 42 libraries. The web check reported zero diagnostics. Changesets selected no package releases.

## Research

The old bundler injected baseUrl during declaration generation and failed with TS5101 under the JS API. Local binaries selected TypeScript 5.9.3 for seven otherwise unpinned checks. A clean SDK 4.0.0 install failed with TS8023 on precise-date 3.0.1 under 7.0.2.

## Hypotheses considered

A PATH-based upgrade was insufficient. Replacing the compiler API with the native executable would not support the JS plugins. The selected split uses explicit native checks, tsup 9 with the 6.0.3 JS API and a compatible package-local plugin API where needed.

## Findings

Both Pub/Sub 4.0.0 and 4.11.0 packed fixtures passed ESM import, CJS require and strict NodeNext and Bundler checks. The TypeScript 5.9.3 checks use stock dependencies. The 7.0.2 checks remove only an invalid external:Date JSDoc tag from precise-date 3.0.1 and 4.0.0 respectively; skipLibCheck remains false. No library runtime dependency was replaced.

## Interpretation

The native checks and compiled backend validation are supported on the tested versions. This is not a claim that the unpatched Google SDK graph passes TypeScript 7 or that typia 9 runs on the native compiler API.

## Congruence Level Justification

CL3: the actual repository, its built actions, package archives and dependency graphs were exercised by CI, not a simplified replacement.

## Sources and Provenance

[PR 147](https://github.com/gertsai/shared/pull/147), [CI 49083718158](https://github.com/gertsai/shared/actions/runs/49083718158), [build and tests](https://github.com/gertsai/shared/actions/runs/49083718158/job/150984268998). Commands and fixture: .github/workflows/ci.yml and .github/scripts/check-package-consumers.mjs.

## Limitations

The local Mac ran out of disk while compiling the Go plugin. Clean Linux CI built it and executed the demo and tests. External infrastructure tests, interactive restart recovery, registry publication and post-publication installs are not established by this run.

## Related Artifacts

PRD-077 and RFC-033.