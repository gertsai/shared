# SOLID: Three Practical Scenarios

[English](solid.md) | [Русский](solid.ru.md)

These examples from `shared` show how to change data-reading strategies, report ingestion progress, and close connections. Broker settings and upgrade checks are covered in the [API Core guide](INDEX.md). [На русском](INDEX.ru.md).

## S — Single responsibility

Each SSE connection (a server-sent event stream) gets its own `createCleanupScope()` from `@gertsai/di`. When a client disconnects, a timeout occurs, or the stream ends, the [handler](../../examples/m9s-example/src/mol-services/sse-ingest.handler.ts) releases only that connection's resources. Other connections continue running. See the [cleanup tests](../../examples/m9s-example/tests/sse-ownership.test.ts).

Document ingestion reports when embedding starts (`embedding`) and when both writes finish (`persisted`). The request handler and queue worker turn these notifications into SSE events. The request handler owns the HTTP response. The worker publishes `document.indexed` when the channels middleware is configured. See the [tests for both paths](../../examples/m9s-example/tests/ingest-progress.test.ts).

## O — Open for extension

`loadUids` accepts a regular `RowReader` and extracts IDs from the returned rows. A storage adapter that can return IDs directly may additionally implement `UidReader`, whose contract is `getUids(path, query, idField)`. The query is typed as `unknown`, so the adapter must validate its shape before using it. This does not require Firestore types.

## L — Liskov substitution

With the same filters, sort order, and limit, both read strategies must return the same IDs in the same order. If `strip` includes the ID field (for example, `strip: ['id']` for the default field), `loadUids` returns `[]`. `policy.allowedFields` limits query fields, not output. If `getUids` fails, the library passes the error to the caller rather than retrying by loading every field. See the [substitution example](../../examples/m9s-example/tests/uid-projection.example.test.ts).

## I — Interface segregation

A single callback that receives a progress event is enough to observe ingestion. Reading IDs does not require implementing writes. The resource owner registers synchronous cleanup functions with `add` and calls `close`; it does not manage the application's entire container.

## D — Dependency inversion

Ingestion code does not import SSE or choose between HTTP and a queue. The caller provides a notification callback. Likewise, `loadUids` receives a reader instead of creating a database client.

When `createCleanupScope` closes, it marks itself closed before running registered cleanup functions in reverse order. It collects errors and throws an `AggregateError` after attempting every function. Repeated calls to `close` do nothing. If a subscription immediately returns a completion event, `add` invokes its unsubscribe function at once, even if that function is returned after the scope has closed.

## Run the demo

Use the [interactive `/contracts` demo in m9s-example-web](../../examples/m9s-example-web/README.md) to explore the API in a browser. The independent [released-contracts example](../../examples/standalone/released-contracts/README.md) demonstrates a consumer pinned to published npm package versions.

To run the repository's local demo, install dependencies and build the packages from the repository root. The example uses their public exports.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @gertsai-examples/m9s-example demo:contracts
```

The command prints JSON. Check these four results:

- `solid.progress` reports `embedding` first, then `persisted:2`. The example stored one document and two chunks in memory.
- `solid.ids` and `solid.fullReadIds` both return `["first", "middle"]`. `fullReadCalls` and `projectionCalls` count queries, not rows.
- `solid.closed: true` means the example removed its `EventEmitter` handlers. A handler registered after closure received no events (`lateListenerCalls: 0`).
- `api.servers` contains `nats://demo-nats:4222`; `api.paths` describes the OpenAPI operation `POST /api/v1/demo/events`; and `api.flowControl` shows Pub/Sub subscription settings of 12 messages and 65,536 bytes.

The demo requires no Firestore, credentials, or network access. It checks configuration, not broker connectivity or message delivery. A non-zero exit code means the scenario stopped with an error. To verify the values as well, run the tests:

```bash
pnpm --filter @gertsai-examples/m9s-example exec vitest run tests/demo-api.test.ts tests/demo-solid.test.ts
```

## Verify handlers and packages

After building, run these commands from the repository root:

```bash
pnpm --filter @gertsai/di test
pnpm --filter @gertsai/entity-queries test
pnpm --filter @gertsai-examples/m9s-example exec vitest run tests/uid-projection.example.test.ts tests/ingest-progress.test.ts tests/sse-ownership.test.ts
pnpm run docs:check
```

These checks use local packages. In another project, verify the installed package versions and available exports separately.
