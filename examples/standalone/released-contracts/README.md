# Released package contracts: standalone Node consumer

A small external-consumer example for the published `@gertsai/api-core@0.10.0`,
`@gertsai/api-pubsub@0.3.0`, `@gertsai/di@0.4.0`, and
`@gertsai/entity-queries@2.0.0` packages. It uses their public exports and
contains no workspace links or monorepo imports. The extra `@gertsai/query-dsl`
and `@gertsai/storage-core` entries are the published peer dependencies required
by `entity-queries`; the other direct packages satisfy required `api-core` peers.

## Requirements and install

Use Node.js 22 or newer and npm. GitHub Packages requires a GitHub token with
`read:packages` access to the `@gertsai` packages. Supply it through the
`GITHUB_PACKAGES_TOKEN` environment variable; `.npmrc` contains only the scoped
registry and an environment-variable reference, never a credential.

Copy this directory outside the monorepo. From the copy, with the token already
provided by your environment or secret manager, run:

```sh
npm install --ignore-scripts --no-audit
```

For example, set the variable in your shell or CI secret store. Do not paste the
token into a tracked file. The project `.npmrc` sends only `@gertsai` package
requests to GitHub Packages; npm's default registry remains in use for other
packages. `package-lock=false` keeps installation from generating a lockfile.

## Run

```sh
npm start
npm test
```

The CLI prints a JSON report. The tests use Node's built-in `node:test` and
`node:assert`; no test runner or additional package is needed. The demo uses
in-memory fixtures, makes no cloud calls, and needs no credentials after
installation. Once dependencies are installed, both commands run offline.

## Behaviors shown

- `@gertsai/di`: cleanup scopes invoke callbacks in reverse registration order.
- `@gertsai/entity-queries`: scoped page reads exclude another board and deleted
  rows, remove `update_action`, and `loadUids` returns IDs without full rows.
- `@gertsai/api-core/moleculer`: the explicit OpenAPI path takes precedence over
  the internal REST route. The undocumented action stays out of the schema.
- `@gertsai/api-pubsub`: registering a subscription preserves the worker name and
  flow limits. The demo does not connect to a broker or test message delivery.
