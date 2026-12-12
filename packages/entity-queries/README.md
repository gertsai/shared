<div align="center">

# @gertsai/entity-queries

### Validated entity read-path over `IStorageProvider<Meta>`

`loadOne` / `loadPage` / `loadUids` / `loadCount` centralize authorization,
scope and lifecycle checks before returning projected rows. Page and count
queries enforce policy in the provider query; single-record reads check
scope after fetching the document.

[![License](https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square)](#license)

</div>

---

## Why

Port of Orchestra's `sdk-admin/entityQueries`. In Orchestra every read
that crosses a trust boundary goes through `loadEntitiesPage`: scope
resolution, per-document access assertions, `buildSafeQuery`
(operator whitelist, pinned `space_uid`, `MAX_LIMIT` cap), and a
projection that strips internal fields (`update_action`, embeddings)
before rows reach the wire.

The pieces already existed but were scattered: `validateQuery` +
`QueryCapabilities` live in `@gertsai/query-dsl`, the tombstone rule in
`@gertsai/entity-audit`, and every app rewrote the glue ad hoc — which
is exactly how embeddings once leaked through a path that skipped the
provider. This package is the glue, once.

## Usage

```ts
import {
  loadPage,
  loadOne,
  loadCount,
  SCALAR_WHERE_OPS,
  DEFAULT_SERVER_FIELDS,
} from '@gertsai/entity-queries';

const page = await loadPage({
  reader: cardsProvider,            // any IStorageProvider<Meta>
  path: 'cards',
  constraints: clientQuery,          // untrusted input — sanitized
  policy: {
    allowedOps: SCALAR_WHERE_OPS,    // no 'in'/'array-contains-*' for clients
    allowedFields: new Set(['board_id', 'list_id', 'position']),
    pinnedFields: { board_id: scope.boardId }, // server-owned scope pin
    maxLimit: 200,
  },
  strip: DEFAULT_SERVER_FIELDS,      // 'update_action' never leaves
  guard: ({ path, constraints }) => assertCanRead(session, path, constraints),
});
```

Single-record and collection reads share the guard and lifecycle rules,
but query constraints are supported by `loadPage`, `loadUids`, and
`loadCount`. `loadUids` applies the same constraints, policy, guard,
lifecycle, strip, and limit cap as `loadPage`. Readers may implement the
optional `UidReader.getUids(path, query, idField)` capability to return only
the requested string IDs without constructing full row documents; projection
errors reject and are never retried through `getDocs`. Readers without that
capability retain the existing fetch-and-strip path. If `strip` includes the
ID field, `loadUids` returns an empty list without exposing that field.
`loadOne` accepts omitted or
empty `constraints`; any supplied non-array or non-empty value rejects
after the guard and before storage is touched.
For single-record reads, every own string-named property of
`policy.pinnedFields` (including non-enumerable properties; inherited
properties are ignored) is checked after `getDoc` against an own, literal
top-level row field using strict equality, before strip fields are removed.
Symbol-named pins are not considered. Missing row fields and undefined
expected pins fail; `null` compares normally and objects compare by
identity. Dotted names are literal keys, not nested paths. This post-fetch
enforcement ensures an out-of-scope row is never returned, but the provider
may already have read it.

For every call, the remaining pipeline is:

1. **guard** — authz hook, throws to deny; sees path + caller's
   constraints (+ `id` for `loadOne`), runs before storage is touched.
2. **sanitizeConstraints** — for `loadPage`/`loadUids`/`loadCount`, validates query
   shape and applies `allowedOps` / `allowedFields` whitelists. `limit`
   is clamped to `maxLimit` (default 1000) or injected when absent.
3. **pinnedFields** — for pages/counts, appended as `where field == value`
   after validation; conflicting pins yield no matching rows.
4. **lifecycle** — `entity_status != 'deleted'` by default, unless
   `lifecycle: false` (restore flows, admin views).
5. **stripFields** — rows are copied, never mutated (providers may
   return references into an internal cache).


| Export                   | Purpose                                             |
| ------------------------ | --------------------------------------------------- |
| `loadOne`                | `getDoc` + lifecycle + scope pins + strip (+ guard `id`) |
| `loadPage`               | `getDocs` with the full pipeline                    |
| `loadUids`               | ID projection when supported; otherwise fetches rows |
| `loadCount`              | `count` with the same query (`RowCounter` readers)  |
| `getLive` / `listLive`   | Lifecycle-filtered low-level reads                  |
| `liveConstraint`         | The tombstone predicate as a query-dsl `where`      |
| `isLive`                 | Row-level tombstone check                           |
| `sanitizeConstraints`    | Policy validation standalone                        |
| `SafeQueryPolicy`        | `allowedOps`/`allowedFields`/`pinnedFields`/`maxLimit` |
| `SCALAR_WHERE_OPS`       | `==` `!=` `<` `<=` `>` `>=` — untrusted default     |
| `ALL_WHERE_OPS`          | Every op the DSL defines                            |
| `DEFAULT_SERVER_FIELDS`  | `['update_action']`                                 |
| `stripFields`/`stripRows`| Projection helpers (copy, never mutate)             |
| `RowReader`/`RowCounter` | Minimal structural provider contracts               |
| `UidReader`              | Optional structural ID-only query projection         |
| `ReadGuard`              | `(ctx) => void \| Promise<void>` authz hook         |

## Design notes

- `RowReader` is deliberately structural (`getDoc`/`getDocs`) — any
  `IStorageProvider<Meta>` satisfies it by method bivariance, keeping the
  loaders Meta-agnostic with no adapter casts. `UidReader` is an optional
  structural capability; its presence does not change guards or sanitized
  query construction, and its absence preserves the row-based implementation.
- The policy layer is a *trust* boundary, orthogonal to
  `QueryCapabilities` (a *backend* boundary): pass both — capabilities
  to `validateQuery` where backend parity matters, `SafeQueryPolicy`
  here for authorization.
- `lifecycle: false` is the deliberate escape hatch — the tombstone
  filter is the default, not a wall.
