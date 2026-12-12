# @gertsai/api-envelope

## 0.3.1

### Patch Changes

- e1c2191: Enforce read scopes, preserve error statuses and harden default gateway rate-limit identities.
  
  - **Breaking — entity-queries:** `loadOne` now enforces own, literal pinned fields before projecting a row. Missing fields and undefined expected pins never grant access. Nonempty or malformed query constraints reject after the guard and before storage instead of being silently ignored. Use `loadPage` for constrained queries; omitted or empty `loadOne` constraints remain supported. Object-valued pins use identity equality, not deep equality.
  - **Pre-1.0 migration — api-core:** the default gateway limiter uses the socket address rather than trusting `X-Real-IP` or `X-Forwarded-For`. Applications behind an ingress may provide a custom key only when the ingress sanitizes those headers and clients cannot bypass it. Public `extractClientIp` defaults are unchanged. Publish the Bunyan and QS declaration dependencies and a portable logger-stream return type.
  - **api-envelope / errors:** preserve authoritative integer error statuses from 400 through 599, classify supported client and server errors consistently, and honor explicit retryability metadata. Preserve registered string-code conflicts and legacy responses; numeric Moleculer error policy is unchanged.
  - **api-pubsub:** make the existing `StatusError` type import resolvable in strict NodeNext ESM consumers without weakening the class contract or narrowing the Pub/Sub 4.x peer range.
- Updated dependencies [e1c2191]
  - @gertsai/errors@0.3.1

## 0.3.0

### Minor Changes

- e16d41f: Wave 14.6 (PRD-054 / EVID-057 §Error Envelope — FINAL) — remove the deprecated RFC-030 `GertsErrorResponse` envelope.

  **Removed** (closes the deprecation path opened in Wave 14.4):

  - `GertsErrorResponse` interface
  - `GertsErrorDetail` interface
  - `createGertsError` factory
  - `validateGertsError`, `validateGertsErrorEquals`, `assertGertsError`, `isGertsError` typia validators
  - `toProblemDetails` migration helper
  - `ProblemDetailsLike` interface (consumers should import canonical `ProblemDetails` from `@gertsai/errors/http`)
  - Convenience creators returning `GertsErrorResponse`: `validationError`, `notFoundError`, `authError`, `rateLimitError`, `internalError`
  - `isErrorResponse` type guard

  **Migrated**:

  - `wrapErrorResponse(options)` now returns canonical RFC 9457 `ProblemDetails & { _legacy }` from `@gertsai/errors/http` (per ADR-006 §A1.5). Taxonomy-specific extras (`code`, `type`, `retryable`, `retryAfter`, `stage`, `requestId`, `timestamp`, `tenantId`) live in `ProblemDetails.details` per RFC 9457 §3.2 ("extension members"). `trace_id` maps to `correlationId`.
  - `@gertsai/api-core/moleculer/apiGateService.template.ts` — reads `X-Request-ID` from `problem._legacy.request_id` (top-level field replaced by `details.requestId`).
  - `GertsAnyResponse` union — error arm is now `ProblemDetails` (was `GertsErrorResponse`).

  **Kept** (still useful taxonomy support; not wire envelopes):

  - `GertsErrorType`, `GertsErrorCode`, `GertsProcessingStage` types — live inside `ProblemDetails.details`
  - `ERROR_STATUS_CODES`, `RETRYABLE_ERROR_CODES` lookup tables
  - `generateRequestId()`, `getStatusCode()`, `isRetryable()` helpers
  - `GERTS_TYPE_TO_PROBLEM_URN` mapping (newly exported — used by `wrapErrorResponse`)

  **Migration path for downstream consumers**:

  ```ts
  // Before
  import {
    createGertsError,
    type GertsErrorResponse,
  } from "@gertsai/api-envelope";
  const err: GertsErrorResponse = createGertsError({
    type: "not_found_error",
    code: "ENTITY_NOT_FOUND",
    message: "Entity not found",
  });

  // After
  import { appErrorToHttpResponse } from "@gertsai/errors/http";
  import { NotFoundError } from "@gertsai/errors";
  const { status, body } = appErrorToHttpResponse(
    new NotFoundError({
      message: "Entity not found",
      details: { code: "ENTITY_NOT_FOUND" },
    })
  );
  ```

  The `body` is canonical RFC 9457 `ProblemDetails`. For OpenAI-compatible domain-code routing, place the code in `details.code` — the api-envelope `wrapErrorResponse` does this automatically for inbound Orchestra responses.

  Per audit (Wave 14.4 / EVID-057) there are no external consumers of the removed symbols. Breaking change is contained inside `@gertsai/api-envelope` + `@gertsai/api-core` and pre-1.0 SemVer permits a minor bump.

## 0.2.0

### Minor Changes

- 20c748f: Wave 15.A — Extract envelope cluster from `@gertsai/api-core` into new Tier-1 `@gertsai/api-envelope` package per EVID-067 §15.A.

  **Rationale**: api-core's envelope cluster (~1,901 LOC across 6 files: `types/{error,response,list,index}.ts` + `response-wrapper.ts` + `type-guards.ts`) is pure typia tagged interfaces + helpers — browser-safe, zero Moleculer coupling. Its prior location in api-core (Tier-4) blocked consumption by FastAPI / Rust ts-types generators (already advertised in `contracts/index.ts` JSDoc).

  **New package**: `@gertsai/api-envelope@0.1.0` (Tier-1, browser-safe).

  - Deps: `typia ^9.7.0`, `@standard-schema/spec ^1.1.0`. NO `@gertsai/*` deps.
  - Includes 9 files moved via `git mv` (6 production + 3 co-located test files).
  - Plus new `orchestra-shim.ts` (41 LOC) — structural counterparts of api-core's `OrchestraApiResponse<CODE>` / `ResponseCode`. Solves the type-only cross-boundary dep that previously bound the envelope to api-core's `apiResponse/` subsystem. Real `OrchestraApiResponse` instances duck-type into the shim, so existing api-core callers compile and run unchanged.

  **api-core changes**:

  - `packages/api-core/src/lib/envelope/index.ts` → thin re-export shim from `@gertsai/api-envelope`. Preserves deliberate non-re-exports per EVID-067 §Doctor Strange #1 (`validationError`, `notFoundError`, `authError`, `rateLimitError`, `internalError`, `GertsProcessingStage` — fossil of incomplete RFC-030 migration).
  - `packages/api-core/package.json` → adds `@gertsai/api-envelope: workspace:*` dep.
  - 2 api-core test files updated to import directly from `@gertsai/api-envelope` (was `'../lib/envelope/...'`).

  **Behaviour**: zero change. All existing `import { ... } from '@gertsai/api-core/contracts'` / `'@gertsai/api-core'` continue resolving identically via shim.

  **Tests**: 95 envelope tests now run in api-envelope package; 284 + 95 = 379 total preserved across api-core + api-envelope (was 379 in api-core alone). Workspace typecheck 0 errors across 39 packages + 3 example apps.

  **Workspace size**: 38 packages + 3 examples → **39 packages + 3 examples**.

  Net diff: 22 files / +379 insertions / -35 deletions (mostly scaffold for new package; moved files show as renames with 0 line delta via git's rename-detection).

  Refs: PRD-050, EVID-067 (Wave 15 audit — §15.A recommendation), EVID-058 (Wave 12.G top-ranked action).
