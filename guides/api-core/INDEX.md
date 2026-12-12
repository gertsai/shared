# API Core: Integration and Upgrade Guide

[English](INDEX.md) | [Русский](INDEX.ru.md)

Open the [interactive `/contracts` page](../../examples/m9s-example-web/README.md#contracts-inspector) to run the examples against this checkout. To test exact versions from GitHub Packages outside the workspace, use the [standalone consumer](../../examples/standalone/released-contracts/README.md).

The [SOLID guide](solid.md) explains the implementation patterns behind the examples, including ID-only reads, ingestion progress, and resource cleanup. [На русском](solid.ru.md).

## Checks before upgrading

- **[entity-queries 2.0](../../packages/entity-queries/README.md).** Find `loadOne` calls with non-empty `constraints`. These were previously ignored; they now fail before storage access. Use `loadPage` for constrained queries and handle a page rather than a single record. For ID reads, keep `loadOne` and ensure the record owns every scope field as a property. Dotted keys are treated literally. A missing field or an expected value of `undefined` does not grant access. Objects are compared by reference.
- **[HTTP gateway](../../packages/api-core/README.md).** By default, rate limits use the direct connection address. Behind a proxy, several clients may share a bucket. Set a custom key only when a trusted proxy sanitizes headers and clients cannot bypass it to reach the service. Test two distinct clients through your proxy.
- **[HTTP errors](../../packages/api-envelope/README.md).** Check how the client handles confirmed 4xx and 5xx statuses and the retryability flag. A numeric code on an arbitrary Moleculer error does not, by itself, determine its HTTP status.
- **[NATS and OpenAPI](../../packages/api-core/README.md).** Send the username together with the password. For documented actions, set the public `openapi.path` with the gateway mount point in mind. Compare `createOpenApiPaths` output with the actual routes.
- **[Pub/Sub 0.3](../../packages/api-pubsub/README.md).** Check subscription availability and `flowControl` settings. Parameters that were previously unused now affect message handling. Service startup fails if a subscription cannot be prepared. Verify readiness against a test broker before switching traffic.

Check dependency versions against the installed packages. Examples on the development branch may use exports that have not yet been published.
