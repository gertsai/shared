<div align="center">

# @gertsai/api-core

### API primitives for Gerts Moleculer services

Unified errors, response envelope, controller class, Moleculer mixins, OpenAPI merge,
and diagnostics — the layer everything HTTP-shaped sits on.

[![Tier](https://img.shields.io/badge/tier-4-orange?style=flat-square)](#status)
[![Build](https://img.shields.io/badge/build-tsup-blue?style=flat-square)](#status)
[![Registry](https://img.shields.io/badge/registry-GitHub%20Packages-blue?style=flat-square)](#status)

</div>

---

`@gertsai/api-core` is the shared API toolkit for every Gerts service. It owns the
on-the-wire contract: how errors look, how responses are wrapped, how controllers
register actions/queues/subscriptions, how Moleculer is configured, and how OpenAPI
schemas are stitched together across nodes.

If a Gerts service speaks HTTP, it speaks through this package.

## Why @gertsai/api-core

- **`APIError` + `ResponseCode`** — RFC-053 unified error class extending
  `GertsError` from `@gertsai/core`, paired with a hierarchical `ResponseCode` enum
  (`200/ok`, `401/02/token_expired`, `409/conflict`, ...) so HTTP status, semantic
  `ErrorKind`, and retryable flag all derive from one source.
- **`OIDCError`** — OAuth2/OIDC-flavored `APIError` subclass with RFC 6749 codes
  (`invalid_grant`, `interaction_required`, `mfa_required`, ...) and proper
  `WWW-Authenticate` formatting for `/oauth2/*` endpoints.
- **`ApiController`** — typed registration surface for actions, BullMQ queues,
  and Pub/Sub subscriptions; auto-generates Moleculer `ServiceSchema`, wires Typia
  validators, coerces query params, and exposes a typed `ServiceContext`.
- **Moleculer mixins & templates** — drop-in `createApiService`,
  `createOpenApiService`, `createMoleculerConfig`, plus an auth-error →
  `ResponseCode` mapper for the API gateway. (The legacy `MX()` OAuth mixin
  was removed in Wave 16.A — mount your own auth via `settings.use`.)
- **OpenAPI merge** — aggregates per-service OpenAPI v3.1 documents across the
  cluster via `openapi-merge`, exposed at `/schema.json` and `/schema.local.json`.
- **Envelope + type guards** — RFC-030 `GertsResponse` / `GertsListResponse`
  types, response/error wrappers, cursor pagination, and tenant-context guards
  (`SEC-002` validation included). Outbound errors use canonical RFC 9457
  `ProblemDetails` from `@gertsai/errors/http` per ADR-006 §A1.5 (Wave 14.6 /
  PRD-054 retired the legacy `GertsErrorResponse` envelope).
- **Diagnostics** — pluggable startup-check registry with a pretty-box renderer,
  so services fail loudly with actionable output instead of cryptic stack traces.

## Install

Use `workspace:*` only when consuming `@gertsai/api-core` inside this pnpm
monorepo. The package manifest marks it non-private and configures GitHub
Packages as its publish registry. That metadata does not establish whether a
release has been published; external consumers need GitHub Packages registry
access and authentication.

```jsonc
// package.json
{
  "dependencies": {
    "@gertsai/api-core": "workspace:*"
  },
  "peerDependencies": {
    "@google-cloud/pubsub": "^4.0.0",
    "@moleculer/workflows": "^0.1.2",
    "ioredis": "^5.8.0",
    "moleculer": "^0.14.35",
    "moleculer-repl": "^0.7.3",
    "moleculer-web": "^0.10.6",
    "nats": "^2.13.1"
  }
}
```

```bash
pnpm install
pnpm --filter @gertsai/api-core build
```

`@google-cloud/pubsub` and `@moleculer/workflows` are optional peers in the
package metadata. The other listed peers are required. The `/moleculer`
entrypoint's declarations reference Pub/Sub types through the controller
surface, so strict TypeScript consumers may also need `@google-cloud/pubsub`
even when not using Pub/Sub at runtime.

The package builds with tsup; its manifest declares `build`, `typecheck` and
`lint` scripts and no `ts-patch` postinstall step.

## Quickstart

Throw a typed error, get the right HTTP status, semantic `ErrorKind`, and a
client-safe JSON shape — all from one constructor.

```ts
import {
  APIError,
  ResponseCode,
  notFoundError,
  validationError,
  rateLimitError,
} from '@gertsai/api-core';

// 1. Direct construction — full control
throw new APIError(
  ResponseCode.NOT_AUTHORIZED__TOKEN_EXPIRED,
  undefined,
  'Refresh required',
);

// 2. Helpers — concise and consistent
throw notFoundError('User', userId);          // 404, "User 'abc123' not found"
throw validationError('Email is required', {  // 400/01/invalid_params
  fields: { email: ['required'] },
});
throw rateLimitError(60);                     // 429, retryAfter: 60

// 3. Inspect on the gateway side
try {
  await action();
} catch (e) {
  if (e instanceof APIError) {
    console.log(e.code);          // '404/not_found'
    console.log(e.httpCode);      // 404
    console.log(e.kind);          // 'NotFound' (ErrorKind from @gertsai/core)
    console.log(e.isClientError); // true
    console.log(e.toClientJSON()); // safe-to-expose payload
  }
}
```

`APIError.fromError(e)` auto-detects `ResponseCode` from a numeric `statusCode`
field on the source error — handy for wrapping domain errors (e.g.
`FileStorageError`) without losing the HTTP mapping.

## What you get

| Surface                          | What it does                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `APIError` + helpers             | RFC-053 unified error; factories for 400/401/403/404/409/412/413/429/500/503/504/507          |
| `OIDCError` + `OAuth2ErrorCode`  | OAuth2/OIDC errors with RFC 6749 codes and `WWW-Authenticate` headers                         |
| `ResponseCode` + `responseMetadata` | Hierarchical enum (`401/02/token_expired`); HTTP code + retryable flag from one source     |
| `OrchestraApiResponse`           | Typed response envelope class consumed by the API gateway                                     |
| `ApiController`                  | Typed actions / BullMQ queues / Pub/Sub subscriptions → Moleculer `ServiceSchema`             |
| Envelope (RFC-030)               | `GertsResponse`, `GertsListResponse` + validators, type guards (errors → RFC 9457 `ProblemDetails`) |
| Response wrapper                 | `wrapSuccessResponse`, `wrapErrorResponse`, `buildResponsePayload`, `wantsLegacyFormat`       |
| Type guards                      | `isOrchestraInfo`, `extractTenantId`, `extractTraceId`, `validateTenantIdFormat` (SEC-002)    |
| `createApiService`               | Moleculer Web gateway template with auth-error → `ResponseCode` mapping                       |
| `createOpenApiService`           | Aggregates OpenAPI v3.1 across the cluster via `openapi-merge`                                |
| `createMoleculerConfig`          | Broker config with NATS/Redis transports, Bunyan + Google Cloud logging, healthcheck         |
| `IP utils`                       | `parseForwarded`, `extractClientIp`, IPv4/IPv6 helpers used by the gateway                    |
| Typia params                     | `getValidator`, `isTypiaParamsWithSchema`, `TypiaValidator` for typed action parameters       |
| Coercion                         | `smartCoerce`, `coerceQueryParams` — string → typed primitive for query strings               |
| `DiagnosticRegistry`             | Pluggable startup checks + `renderDiagnosticBox` ASCII output                                 |
| `loadConfig`                     | `process.env` overlay over typed defaults (`project-config`)                                  |

## API surface

### Errors

```ts
import {
  APIError, OIDCError, ResponseCode, responseMetadata,
  // helpers
  notFoundError, conflictError, forbiddenError, unauthorizedError,
  tokenInvalidError, tokenExpiredError, validationError, badRequestError,
  internalError, serviceUnavailableError, rateLimitError,
  preconditionFailedError, payloadTooLargeError, insufficientStorageError,
  notImplementedError, requestTimeoutError, gatewayTimeoutError,
  // domain code dictionaries
  AuthErrorCodes, OIDCErrorCodes, FilesErrorCodes,
  DatabaseErrorCodes, ValidationErrorCodes, PRISMA_ERROR_MAP,
} from '@gertsai/api-core';
```

### Response & envelope

```ts
import {
  OrchestraApiResponse,
  type GertsResponse, type GertsListResponse,
  type GertsAnyResponse, type UsageInfo, type PaginationInfo,
  createGertsResponse, createGertsListResponse,
  validateGertsResponse, isGertsResponse, isSuccessResponse,
  isListResponse,
  wrapSuccessResponse, wrapErrorResponse, buildResponsePayload, wantsLegacyFormat,
  extractTenantId, extractTraceId, extractUsageInfo, extractPackageInfo,
  validateTenantIdFormat, TENANT_ID_REGEX,
} from '@gertsai/api-core';
```

### Controller & Moleculer

```ts
import {
  ApiController, type ServiceContextBase, type ActionHandler,
  createApiService, createOpenApiService, createMoleculerConfig,
  mapAuthErrorToResponseCode,
} from '@gertsai/api-core';
```

### Common utilities

```ts
import {
  parseForwarded, extractClientIp,                        // IP
  smartCoerce, coerceQueryParams,                         // query coercion
  getValidator, isTypiaParamsWithSchema,                  // typia params
  type TypiaValidator, type TypiaParamsWithSchema,
  DiagnosticRegistry, renderDiagnosticBox,                // diagnostics
  type DiagnosticEntry, type DiagnosticResult,
  loadConfig,                                             // project-config
} from '@gertsai/api-core';
```

## Moleculer integration

`createApiService` produces a Moleculer Web gateway `ServiceSchema` that wraps
every action response in `OrchestraApiResponse`, maps thrown `APIError`
instances to the right HTTP status, and (when `USE_GERTS_ENVELOPE=1`
or `options.useGertsEnvelope`) emits the RFC-030 `GertsResponse` envelope. Auth
middleware errors flow through `mapAuthErrorToResponseCode` so `401/KEY_EXPIRED`,
`401/UNAUTHORIZED`, and `403/INSUFFICIENT_SCOPES` land on the correct
`ResponseCode`. `createOpenApiService` exposes per-node and aggregated OpenAPI
schemas at `/schema.local.json` and `/schema.json`.

```ts
// service.ts
import { ServiceBroker } from 'moleculer';
import {
  createApiService,
  createOpenApiService,
  createMoleculerConfig,
} from '@gertsai/api-core';
import packageJson from '../package.json';
import openapi from './openapi.json';

const broker = new ServiceBroker(createMoleculerConfig());

broker.createService(createApiService({ port: 3000 }, packageJson));
broker.createService(createOpenApiService(openapi));

await broker.start();
```

### NATS credentials

When NATS credentials are supplied separately, `createMoleculerConfig` converts
the configured URL list into `servers` and keeps credentials in the NATS
options. URL-only settings remain URLs, including credentials embedded in a
URL. A caller-provided `servers` list takes precedence over any merged URL.

```bash
TRANSPORT_TYPE=Nats
TRANSPORT_NATS_URL='nats://nats-1.example.test:4222,nats://[::1]:4223'
TRANSPORT_NATS_USERNAME='service-user'
TRANSPORT_NATS_PASSWORD='service-password'
```

For a broker override, use the native NATS transporter options:

```ts
import { ServiceBroker } from 'moleculer';
import { createMoleculerConfig } from '@gertsai/api-core/moleculer';

const broker = new ServiceBroker(
  createMoleculerConfig({
    transporter: {
      type: 'NATS',
      options: {
        servers: ['nats://nats-1.example.test:4222'],
        user: 'service-user',
        pass: 'service-password',
      },
    },
  }),
);
```

### Opt-in OpenAPI paths

`createOpenApiPaths` projects only registered actions with an explicit
`openapi` entry. `openapi.path` is the public route; it is not inferred from a
service or gateway mount. The registered REST action supplies the HTTP method
and the action's stable path supplies `operationId`.

```ts
import {
  ApiController,
  createOpenApiPaths,
  createOpenApiService,
  type OpenApiActionOptions,
} from '@gertsai/api-core/moleculer';
import typia from 'typia';

const controller = new ApiController({ version: 'v1', name: 'documents' });

const getDocument = controller.register('getDocument', {
  auth: 'required',
  rest: 'GET /:id',
  params: typia.createValidate<{ id: string }>(),
  response: typia.createValidate<{ id: string; title: string }>(),
  openapi: {
    enabled: true,
    path: '/api/v1/documents/{id}',
    summary: 'Get a document',
    description: 'Returns a document by its identifier.',
    responses: {
      '200': {
        description: 'Document returned',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
              },
              required: ['id', 'title'],
            },
          },
        },
      },
    },
  } satisfies OpenApiActionOptions,
  handler({ respond, params }) {
    return respond({ id: params.id, title: 'Example' });
  },
});

const paths = createOpenApiPaths([getDocument]);
const schema = {
  openapi: '3.1.0',
  info: { title: 'Documents API', version: '1.0.0' },
  paths,
} satisfies Parameters<typeof createOpenApiService>[0];

broker.createService(createOpenApiService(schema));
```

The helper changes `:id` and `{id}` path placeholders to OpenAPI `{id}` syntax.
It adds a required string path parameter when one is not supplied and marks an
inline supplied path parameter as required. Path-parameter references must be
inline because the helper has no document components to resolve; operations
with path placeholders and referenced parameters are rejected. Unsupported
templates, such as optional or wildcard parameters, are rejected rather than
published with a misleading contract. Disabled and undocumented actions,
actions without REST routes, and actions whose visibility is not unset or
`published` are skipped. The helper does not mutate registration metadata.
`createOpenApiService` still accepts caller-built documents and does not
automatically expose registered actions.

The built-in gateway rate-limit key uses the direct socket peer and ignores
`X-Real-IP` and `X-Forwarded-For`. The exported `extractClientIp` helper keeps
its existing trust-by-default options for consumers that explicitly need them.
If a gateway is behind a trusted ingress, override `settings.rateLimit.key`
only when that ingress strips and replaces **all** client-IP headers the key
trusts, and direct access to the gateway is blocked. Only the sanitizing
ingress may reach the origin; otherwise verify the socket peer before
trusting any forwarding header. Keep socket-based keys for untrusted peers.

```ts
createApiService({
  name: 'api',
  version: 'v1',
  settings: {
    rateLimit: {
      key: (req) =>
        extractClientIp(req, {
          trustRealIp: true,
          trustForwardedFor: true,
        }),
    },
  },
}, packageJson);
```

When moving from header-derived to socket-derived keys, existing proxy-based
buckets split or coalesce according to the socket peer seen by the gateway;
plan for that bucket migration rather than assuming the old identities persist.

## Action pipeline (Wave 27)

The action-handling pipeline is composed of 11 named stages (plus `translateError` +
`cleanup` hard-wired into the runner). Each stage is a typed `Stage<TIn, TOut>`
function exported from `@gertsai/api-core/pipeline`.

### Default stages (in order)

1. `extractParams` — resolve params/file/fileMeta from `ctx.meta.$params` vs `ctx.params`
2. `mergeMultipart` — merge `$multipart` into params
3. `coerceQueryString` — typia smartCoerce or legacy coerceQueryParams for GET/DELETE endpoints
4. `injectTenantId` — auto-pop `tenantId` from meta into params
5. `validateRequest` — typia validator + throw `APIError(BAD_REQUEST__INVALID_PARAMS)` on failure
6. `establishAuthSession` — auth-required check + `sessionFactory` call
7. `buildTraceContext` — W3C traceparent for downstream job injection
8. `invokeHandler` — central `action.options.handler.call(...)` invocation
9. `rawResponseShortcut` — early-return for streaming/raw responses
10. `validateResponse` — strict/loose response validation per `RESPONSE_VALIDATION` config
11. `wrapResponse` — wrap result in `{success, code, message, data}` envelope

`translateError` (catches all stage errors, maps to `APIError`) and `cleanup`
(logs + `session.$destroy()`) are hard-wired into `PipelineRunner.run()` per
SPEC-021 I-1/I-2.

### Custom pipeline composition — `setStageOverride`

Use `setStageOverride` to inject custom logic into a single named stage without
forking the controller class. Overrides are per-controller-instance and are
captured at action schema-build time (snapshot isolation: already-registered
actions retain their original pipeline).

```ts
import { ApiController } from '@gertsai/api-core';
import type { Stage } from '@gertsai/api-core/pipeline';

const myAuthStage: Stage = async (ctx, deps) => {
  // custom logic — call the next stage or return ctx directly
  return ctx;
};

const controller = ApiController.resolveController('v1', 'graph');
controller.setStageOverride('establishAuthSession', myAuthStage);

// Actions registered AFTER this call use myAuthStage for stage 6:
controller.register('query', { ... });
```

NOTE: Call `setStageOverride` **before** `register()` for actions you want
the override to apply to. Actions registered before `setStageOverride` retain
the default stage.

### Security boundary — sensitive stages

Four stages are load-bearing security boundaries:

- `establishAuthSession` — authentication enforcement
- `validateRequest`      — input validation
- `validateResponse`     — output validation
- `injectTenantId`       — tenant-scoping invariant

Overriding any of these via `setStageOverride` silently removes the corresponding
check unless your override preserves the security semantics. Each call to
`setStageOverride` for a sensitive stage emits `logger.warn` at startup so the
override is visible in logs.

If you need custom behaviour BEFORE or AFTER the default check, the cleanest
pattern is to import the default stage and compose:

```ts
import { ApiController } from '@gertsai/api-core';
import { establishAuthSession, type Stage } from '@gertsai/api-core/pipeline';

const myAuthStage: Stage = async (ctx, deps) => {
  // ... pre-auth logic (e.g., extract custom auth header)
  const result = await establishAuthSession(ctx, deps);  // default check
  // ... post-auth logic (e.g., custom telemetry)
  return result;
};

controller.setStageOverride('establishAuthSession', myAuthStage);
```

For more invasive patterns, use the additive Wave 34.A extension API below.

### Extension API — `addStageBefore` / `addStageAfter` / `wrapStage` (Wave 34.A / EVID-083 W3)

When `setStageOverride` is too coarse — e.g. you want to **add** behaviour
around a default stage rather than replace it — use the three additive
extension methods. All three share `setStageOverride`'s snapshot-isolation
semantics (effective stages frozen at schema-build time) and emit the same
sensitive-stage `logger.warn`.

```ts
import { ApiController } from '@gertsai/api-core';
import type { Stage } from '@gertsai/api-core/pipeline';

const controller = ApiController.resolveController('v1', 'graph');

// 1. Insert BEFORE the anchor — multiple calls compose in INSERTION ORDER:
//    addStageBefore('validateRequest', A) then ('validateRequest', B)
//    → effective order: A → B → validateRequest
const requestIdStage: Stage = async (ctx, _deps) => {
  const id = ctx.ctx.meta.requestId ?? crypto.randomUUID();
  return { ...ctx, ctx: { ...ctx.ctx, meta: { ...ctx.ctx.meta, requestId: id } } };
};
controller.addStageBefore('validateRequest', requestIdStage);

// 2. Insert AFTER the anchor — multiple calls also compose in insertion order:
const auditLogStage: Stage = async (ctx, deps) => {
  deps.logger?.info('action invoked', { action: deps.action.path });
  return ctx;
};
controller.addStageAfter('invokeHandler', auditLogStage);

// 3. Wrap with around-advice — multiple wrappers compose ONION-STYLE:
//    first-pushed = innermost, last-pushed = outermost (runs first / last around).
const tracingWrap = (next: Stage): Stage => async (ctx, deps) => {
  const start = performance.now();
  try {
    return await next(ctx, deps);
  } finally {
    deps.logger?.info('stage timing', { elapsedMs: performance.now() - start });
  }
};
controller.wrapStage('invokeHandler', tracingWrap);
```

The three methods are **additive** — they coexist with `setStageOverride`:
the anchor used for inserts/wrappers is the **already-overridden stage** when
`setStageOverride` is also set on the same name.

For sensitive anchors (`establishAuthSession`, `validateRequest`,
`validateResponse`, `injectTenantId`), every `addStageBefore` /
`addStageAfter` / `wrapStage` call emits a `logger.warn`. A `before` stage
that throws or short-circuits with `PipelineShortCircuit` can bypass the
anchor's security check — design inserts to **compose**, not pre-empt.

### Building custom runners

Compose your own pipeline from the exported stages:

```ts
import {
  PipelineRunner,
  extractParams,
  validateRequest,
  invokeHandler,
} from '@gertsai/api-core/pipeline';

const minimalRunner = new PipelineRunner([
  extractParams,
  validateRequest,
  invokeHandler,
]);
```

See `SPEC-021` for the frozen per-stage behaviour contract.

---

## Status

- **Tier 4** in the Gerts shared graph.
- **Package**: version `0.9.1`, `private: false`; metadata marks it public and
  sets `publishConfig.registry` to GitHub Packages. This describes the
  configured publication target, not whether a release has already been
  published.
- **Build**: tsup; the manifest declares `build`, `typecheck` and `lint`
  scripts. No `ts-patch` postinstall is required.
- **Peers**: `moleculer ^0.14.35`, `moleculer-web ^0.10.6`,
  `moleculer-repl ^0.7.3`, `ioredis ^5.8.0` and `nats ^2.13.1` are required;
  `@google-cloud/pubsub ^4.0.0` and `@moleculer/workflows ^0.1.2` are optional.
- **Wave 16.A**: the legacy `MX()` OAuth mixin and the entire
  `./lib/oauth` module were removed. `apiGateService.template.ts` no
  longer mounts any auth mixin by default — consumers wanting auth must
  mount their own Express-style middleware via `settings.use`. The
  `OrchestraApiGateOptions.disableAuth` field is preserved as a no-op
  for type-shape back-compat (will be removed at v1.0.0).
- RFC-030 envelope output is opt-in via `USE_GERTS_ENVELOPE=true` or
  `createApiService({ useGertsEnvelope: true })`; legacy
  `OrchestraApiResponse` is the default.

## License

Apache-2.0 — see [LICENSE](../../LICENSE).
