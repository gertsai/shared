---
"@gertsai/entity-queries": major
"@gertsai/api-core": minor
"@gertsai/api-envelope": patch
"@gertsai/errors": patch
"@gertsai/api-pubsub": patch
---

Enforce read scopes, preserve error statuses and harden default gateway rate-limit identities.

- **Breaking — entity-queries:** `loadOne` now enforces own, literal pinned fields before projecting a row. Missing fields and undefined expected pins never grant access. Nonempty or malformed query constraints reject after the guard and before storage instead of being silently ignored. Use `loadPage` for constrained queries; omitted or empty `loadOne` constraints remain supported. Object-valued pins use identity equality, not deep equality.
- **Pre-1.0 migration — api-core:** the default gateway limiter uses the socket address rather than trusting `X-Real-IP` or `X-Forwarded-For`. Applications behind an ingress may provide a custom key only when the ingress sanitizes those headers and clients cannot bypass it. Public `extractClientIp` defaults are unchanged. Publish the Bunyan and QS declaration dependencies and a portable logger-stream return type.
- **api-envelope / errors:** preserve authoritative integer error statuses from 400 through 599, classify supported client and server errors consistently, and honor explicit retryability metadata. Preserve registered string-code conflicts and legacy responses; numeric Moleculer error policy is unchanged.
- **api-pubsub:** make the existing `StatusError` type import resolvable in strict NodeNext ESM consumers without weakening the class contract or narrowing the Pub/Sub 4.x peer range.
