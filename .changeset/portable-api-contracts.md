---
"@gertsai/api-core": minor
"@gertsai/api-pubsub": minor
---

- API Core: preserve native NATS credentials and expose explicitly documented REST actions through `createOpenApiPaths`. When supplying a NATS password, also supply a username.
- Pub/Sub: apply subscriber options to both new and existing handles. Startup now waits for subscriber registration and rejects on setup failure. Check subscription access and any previously ignored flow-control settings before upgrading.
