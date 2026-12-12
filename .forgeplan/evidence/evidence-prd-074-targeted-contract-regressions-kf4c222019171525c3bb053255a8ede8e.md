---
assigned_number: 116
created: 2026-12-12
depth: standard
id: EVID-116
kind: evidence
links:
- relation: informs
  target: prd-verified-consumer-contract-and-limiter-repairs
- relation: informs
  target: rfc-bounded-consumer-scope-envelope-and-limiter-repair-contracts
predicted_number: 116
slug: evidence-prd-074-targeted-contract-regressions-kf4c222019171525c3bb053255a8ede8e
status: draft
title: 'PRD-074: targeted contract regressions and API Core documentation verification'
updated: 2026-12-12
---

## Verdict

PASS for the selected regressions only. This is not a full-suite or release verdict.

## Structured Fields

verdict: supports
review_verdict: PASS
congruence_level: 3
evidence_type: code_review

## Measurement

Historical report covering five focused Vitest runs, six workspace typechecks, documentation checks and two packed-consumer checks. The report did not record an exact source revision.

## Result

187 passed, 0 failed and 0 skipped: reference application 11, api-core 138, entity-queries 26, api-queue 3 and auth-openfga 9. The reported typechecks and packed-consumer checks passed.

## Research

Compared the focused regression results with the contract boundaries in RFC-030. The report includes both the minimum and the tested later Pub/Sub SDK versions (4.0.0 and 4.11.0).

## Hypotheses considered

A passing workspace build alone does not demonstrate that installed declarations resolve. The packed-consumer checks exercise that difference.

## Findings

The initial lint run over 24 files reported five errors and 31 warnings. Later successful runs covered different sets of three and 19 files, so they do not prove the initial findings were all resolved.

## Interpretation

The selected tests support the repaired behavior. Separate changes to callback order are outside the RFC-030 acceptance criteria.

## Congruence Level Justification

CL3 refers only to the project code exercised in the recorded local checks. There is no independent attestation of the revision.

## Sources and Provenance

```bash
pnpm --filter @gertsai-examples/m9s-example exec vitest run tests/api-rate-limit.test.ts tests/e2e.test.ts
pnpm --filter @gertsai/api-core exec vitest run src/__test__/{gateway-rate-limit,gateway-wire,response-wrapper,type-guards,moleculer}.test.ts
pnpm --filter @gertsai/entity-queries exec vitest run src/__tests__/entity-queries.test.ts
pnpm --filter @gertsai/api-queue exec vitest run src/methods.test.ts
pnpm --filter @gertsai/auth-openfga exec vitest run src/__tests__/client.api-token.test.ts src/__tests__/client.oauth2.test.ts
```

## Limitations

No source snapshot, full-suite coverage measurement, retry analysis, production traffic or registry installation is established by this report. Do not combine these counts with other runs.

## Related Artifacts

PRD-074, RFC-030 and EVID-115.
