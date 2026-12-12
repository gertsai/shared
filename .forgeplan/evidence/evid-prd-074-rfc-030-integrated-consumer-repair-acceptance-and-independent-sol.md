---
assigned_number: 115
created: 2026-11-03
depth: standard
id: EVID-115
kind: evidence
links:
- relation: informs
  target: prd-verified-consumer-contract-and-limiter-repairs
- relation: informs
  target: rfc-bounded-consumer-scope-envelope-and-limiter-repair-contracts
predicted_number: 115
slug: evid-prd-074-rfc-030-integrated-consumer-repair-acceptance-and-independent-sol
status: active
title: 'PRD-074 / RFC-030: consumer contract checks and independent review'
updated: 2026-11-03
---

## Structured Fields

verdict: supports
congruence_level: 3
evidence_type: measurement

## Measurement

Historical working-tree run based on 4c98800, before the release commit. Node 22.18.0, pnpm 10.29.2, TypeScript 5.9.3 and Vitest 4.1.12. The final tree was not pinned to a commit.

## Result

The workspace run reported 5,784 passed and 116 skipped tests. Build, typecheck, lint, documentation checks, publint, attw and dependency checks passed. The reported lockfile resolved body-parser 1.20.9 and 2.4.0, proxy-addr 2.0.8, and Vitest and its mocker at 4.1.12.

## Research

Compared single-record access, error response status, limiter keys and declaration resolution in the workspace with the behavior seen by an installed consumer.

## Hypotheses considered

A documentation-only change could not enforce ignored scope checks. Replacing the default behavior of every IP helper would affect unrelated consumers. The tests instead exercised the gateway caller and the bounded read and response contracts.

## Findings

Local gateway and read checks covered guard ordering, field pins, typed conflicts, response classification and connection-based limits. Strict consumers exercised rebuilt tarballs, including the Pub/Sub client matrix. Independent review was static, not a second test run.

## Interpretation

The results support the five repair requirements in PRD-074 for that working tree. They do not establish that a specific downstream deployment used those versions.

## Congruence Level Justification

CL3 applies to the measured workspace and its packed outputs only.

## Sources and Provenance

Historical commands included `pnpm -r --no-bail --workspace-concurrency=4 run test`, `pnpm check:package-consumers` and `pnpm run docs:check`. The [migration guide](../../guides/api-core/INDEX.md) describes the subsequent release, not the tested revision.

## Limitations

Skipped tests were not run. No production ingress, registry install or release commit was verified by this run. Numeric framework conflict handling was not changed.

## Related Artifacts

PRD-074, RFC-030 and the separate follow-up EVID-116.
