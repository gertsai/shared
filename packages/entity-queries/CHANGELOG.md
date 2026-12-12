# @gertsai/entity-queries

## 2.0.0

### Major Changes

- e1c2191: Enforce read scopes, preserve error statuses and harden default gateway rate-limit identities.
  
  - **Breaking — entity-queries:** `loadOne` now enforces own, literal pinned fields before projecting a row. Missing fields and undefined expected pins never grant access. Nonempty or malformed query constraints reject after the guard and before storage instead of being silently ignored. Use `loadPage` for constrained queries; omitted or empty `loadOne` constraints remain supported. Object-valued pins use identity equality, not deep equality.
  - **Pre-1.0 migration — api-core:** the default gateway limiter uses the socket address rather than trusting `X-Real-IP` or `X-Forwarded-For`. Applications behind an ingress may provide a custom key only when the ingress sanitizes those headers and clients cannot bypass it. Public `extractClientIp` defaults are unchanged. Publish the Bunyan and QS declaration dependencies and a portable logger-stream return type.
  - **api-envelope / errors:** preserve authoritative integer error statuses from 400 through 599, classify supported client and server errors consistently, and honor explicit retryability metadata. Preserve registered string-code conflicts and legacy responses; numeric Moleculer error policy is unchanged.
  - **api-pubsub:** make the existing `StatusError` type import resolvable in strict NodeNext ESM consumers without weakening the class contract or narrowing the Pub/Sub 4.x peer range.

### Minor Changes

- e1c2191: - Add a synchronous cleanup scope for registering and draining LIFO cleanup callbacks.
  - Allow entity queries to read UID projections without fetching full rows when the reader supports it.

### Patch Changes

- @gertsai/storage-core@3.0.1
  - @gertsai/query-dsl@3.0.0

## 1.0.0

### Major Changes

- 604b88b: Require the storage-core 3 peer contract. This is a major release because an existing storage-core 2.x installation cannot satisfy the new peer dependency range. Upgrade query-dsl, entity-queries and storage-core together.

### Minor Changes

- f6fcc92: RFC-024 shared tier (Fluxis merge groundwork, Orchestra parity):
  
  - `entity-queries` (new): validated read-path over `IStorageProvider` — guard → sanitizeConstraints (allowedOps/allowedFields/maxLimit) → pinnedFields → lifecycle filter → stripFields; `loadOne`/`loadPage`/`loadUids`/`loadCount` + `getLive`/`listLive`.
  - `entity-storage`: write-rules engine — `TableWriteRules` (verb + `update_action.type` → predicate), fail-closed `assertWriteAllowed`, protected audit/lifecycle fields, `computeAffectedKeys`, `allowFields`; `BaseEntityStorageService.opts.rules` evaluates before stamping/routing, `resource` = committed row.
  - `rpc-proxy-builder`: `createTypedApi` — structural `ActionContract` union → nested typed call surface via recursive Proxy; `invokeTransport`/`restTransport` adapters, `RestError`.
  - `entity`: `node:crypto` → `globalThis.crypto.randomUUID()` (browser bundlers).
  - `entity-react`: bundler-safe React resolution — public `setUseSyncExternalStore()` + `process.getBuiltinModule` Node path (was static `node:module` import breaking Vite).
  - `fetch`: undici FormData facade casts — undici@7 `buffer.File` vs undici-types@6 `File[Symbol.toStringTag]` divergence unblocked repo typecheck.

### Patch Changes

- Updated dependencies [604b88b]
- Updated dependencies [c8a19b9]
- Updated dependencies [3c6a4b7]
  - @gertsai/query-dsl@3.0.0
  - @gertsai/storage-core@3.0.0
