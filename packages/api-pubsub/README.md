# @gertsai/api-pubsub

Tier-2 Google Cloud Pub/Sub topic-subscription lifecycle for `@gertsai/api-core` services.

Extracted from `@gertsai/api-core/lib/controller/ApiController.class.ts` in
Wave 15.C (PRD-052 / EVID-067 §15.C).

## Install

The package manifest marks this package non-private and configures GitHub
Packages as its publish registry. This metadata does not establish whether a
release has been published. External consumers need GitHub Packages registry
configuration and authentication.

`@google-cloud/pubsub`, `bullmq` and `moleculer` are optional runtime peers in
the package manifest. Its declarations reference types from all three, so
TypeScript consumers must also make those packages resolvable even when the
corresponding runtime integration is unused.

## What's inside

- **Types** — `ApiControllerSubscribedTopics`, `ApiControllerSubscriptions`,
  `SubscribeOptions`, `SubscribeHandler`, `SubscriberHandlerCtx`,
  `SubscriptionProcessingEvents`, `SubscriptionSchemaFragment`,
  `CtxLoggerType`, `SubscriberCallFunction`.
- **`createSubscriberSchemaFragment(subscription, opts)`** — pure function
  that builds the Moleculer service-schema subscription block (wrapped
  handler with error translator). Accepts an `errorTranslator` so api-core
  can wire its `APIError` scrub semantics back in.
- **`createPubsubServiceMethods(config)`** — returns the `getSubscription`
  method that Moleculer mixes into the service instance. Only emits a method
  when `config.pubSub` is supplied. Optional `colorize` hooks let api-core
  keep its `colorts` formatting without this package taking the dep.
- **`bootPubsubSubscriptions(service)`** — iterates `service.schema.subscriptions`,
  resolves each topic + subscription via `service.getSubscription(...)`,
  attaches the wrapped `message` handler + any extra event handlers.
- **`stopPubsubSubscriptions(service)`** — drops every entry from
  `service.$subscriptions`. See **EVID-067 §Doctor Strange #5** below.

### Upgrading from 0.2.x

Await subscriber registration before marking a service ready. Setup failures
now reject startup instead of surfacing after the service has started. Check
that every configured subscription can be resolved before rolling out the new
version. Review existing `options` values: the subscriber now applies them
even when the subscription already exists.

### Propagating subscriber options

`subscribeOnTopic` forwards its client-side subscription options to the SDK handle
whether the subscription already exists or is created during service startup.
For example, `flowControl` limits the number and total size of unacknowledged
messages held by the subscriber:

```ts
controller.subscribeOnTopic('orders', {
  name: 'orders-worker',
  options: {
    flowControl: {
      maxMessages: 10,
      maxBytes: 10 * 1024 * 1024,
    },
  },
  handler: async ({ message }) => {
    await processOrder(message);
  },
});
```

When options are omitted, the existing behavior remains in effect, including
message ordering being enabled by default for newly created subscriptions.

When no subscription overrides are needed, pass an empty `options` object to
`subscribeOnTopic`:

```ts
controller.subscribeOnTopic('orders', {
  name: 'orders-worker',
  options: {},
  handler: async ({ message }) => processOrder(message),
});
```

`flowControl.maxMessages` and `flowControl.maxBytes` are target limits for
unacknowledged messages, not hard caps: the streaming subscriber can receive a
batch that temporarily exceeds them.

## EVID-067 §Doctor Strange #5 — disabled `detachSubscription()` resolution

Pre-extraction `ApiController.stopped()` carried ~17 lines of commented-out
code that called `subscription.detached()` + `pubSub.detachSubscription(name)`.

The standard `@google-cloud/pubsub` client exposes `detachSubscription`, but
teardown deliberately does not call it. The SDK operation can drop retained
messages and is not equivalent to evicting this service's local cache entry.

**Decision (PRD-052 FR-005): do not call `detachSubscription` during teardown.**

`stopPubsubSubscriptions(...)` removes cached handles from
`service.$subscriptions`; it does not close their local message streams and
does not detach the server-side subscription. Local stream shutdown is outside
this lifecycle helper's current contract.

## Origin

Extracted from `@gertsai/api-core` in Wave 15.C.
`@gertsai/api-core` keeps a back-compat re-export shim at
`lib/controller/types.ts` for the type surface.

## License

Apache-2.0
