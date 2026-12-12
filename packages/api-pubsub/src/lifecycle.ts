// SPDX-License-Identifier: Apache-2.0
/**
 * Pub/Sub topic-subscription lifecycle for `@gertsai/api-core` services.
 *
 * Encapsulates subscription boot (resolve topic → resolve subscription →
 * attach `message` + optional event listeners) and teardown (drop the cache
 * entry). Extracted from `ApiController.generateServiceSchema()`
 * started/stopped blocks in Wave 15.C.
 *
 * ## EVID-067 §Doctor Strange #5 resolution — `detachSubscription()`
 *
 * The pre-Wave-15.C `stopped()` block contained ~17 lines of commented-out
 * code that called `subscription.detached()` + `pubSub.detachSubscription(name)`.
 * The standard `@google-cloud/pubsub` SDK exposes `detachSubscription`, but
 * the operation can drop retained messages and is not equivalent to evicting
 * this service's local subscription cache.
 *
 * Decision (PRD-052 FR-005): do not call `detachSubscription` during teardown.
 *
 * Rationale:
 *  - The SDK detach operation can discard retained messages.
 *  - This lifecycle only removes the cached `Subscription` reference. It does
 *    not close the local message stream or detach the server-side subscription.
 *
 * Stream shutdown is intentionally outside this function's current contract.
 */

import type {
  Message,
  Subscription,
  SubscriptionOptions,
} from '@google-cloud/pubsub';
import _forIn from 'lodash.forin';
import type Moleculer from 'moleculer';

import type { SubscriptionSchemaFragment } from './types';

/**
 * The shape `bootPubsubSubscriptions` expects from the Moleculer service `this`
 * argument. We type only what we touch — keeps the package decoupled from
 * api-core's `CoreServiceSchema`.
 */
export type PubsubAwareService = Moleculer.Service & {
  schema: { subscriptions?: Record<string, SubscriptionSchemaFragment | unknown> };
  $subscriptions: Record<string, Subscription>;
  getSubscription: (
    subscriptionName: string,
    topicName: string,
    options?: SubscriptionOptions,
  ) => Promise<Subscription>;
};

/**
 * Boot every registered Pub/Sub topic subscription on this service.
 *
 * For each `schema.subscriptions[<topic>]` entry, this:
 *  1. resolves the subscription via `service.getSubscription(subName, topic)`
 *     (which is provided by `createPubsubServiceMethods` mixed into the same
 *     service schema), and
 *  2. attaches the wrapped handler to `subscription.on('message', ...)`, and
 *  3. attaches any additional event handlers from the fragment's `on` block.
 *
 * Resolves after every subscription has been obtained and its message and
 * optional event listeners have been attached. A setup failure rejects the
 * returned promise so the service's `started` lifecycle can fail closed.
 *
 * Mirrors the inline `_forIn(this.schema.subscriptions, ...)` block in the
 * pre-Wave-15.C `started()` handler.
 */
export async function bootPubsubSubscriptions(
  service: PubsubAwareService,
): Promise<void> {
  if (!service.schema.subscriptions) return;

  const resolvedSubscriptions: Array<{
    fragment: SubscriptionSchemaFragment;
    subscription: Subscription;
  }> = [];

  for (const name in service.schema.subscriptions) {
    const fragment = service.schema.subscriptions[name] as SubscriptionSchemaFragment;
    const subscription: Subscription = await service.getSubscription(
      fragment.subscriptionName ?? '',
      name,
      fragment.subscriptionOptions,
    );
    resolvedSubscriptions.push({ fragment, subscription });
  }

  const attachedListeners: Array<() => void> = [];

  try {
    for (const { fragment, subscription } of resolvedSubscriptions) {
      const messageHandler = (message: Message) =>
        fragment.handler.call(service, subscription, message);
      subscription.on('message', messageHandler);
      attachedListeners.push(() => subscription.removeListener('message', messageHandler));

      if (fragment.on) {
        for (const [event, handler] of Object.entries(fragment.on)) {
          if (event !== 'message' && handler) {
            // @google-cloud/pubsub Subscription emits a fixed set of named events
            // (error / close / debug / newListener / removeListener); the runtime
            // is permissive, so we cast through `any` to preserve the original
            // calling convention.
            // oxlint-disable-next-line @typescript-eslint/no-explicit-any
            const eventHandler = (args: unknown) =>
              // oxlint-disable-next-line @typescript-eslint/no-explicit-any
              (handler as (...a: any[]) => unknown).call(service, args);
            // oxlint-disable-next-line @typescript-eslint/no-explicit-any
            subscription.on(event as any, eventHandler);
            attachedListeners.push(() =>
              // oxlint-disable-next-line @typescript-eslint/no-explicit-any
              subscription.removeListener(event as any, eventHandler),
            );
          }
        }
      }
    }
  } catch (error) {
    while (attachedListeners.length > 0) {
      try {
        attachedListeners.pop()?.();
      } catch {
        // Preserve the subscription setup error if listener rollback also fails.
      }
    }
    throw error;
  }
}

/**
 * Teardown all Pub/Sub topic subscriptions attached to this service.
 *
 * Drops every entry from `service.$subscriptions` without closing the local
 * message stream or detaching the server-side subscription. See the
 * module-level JSDoc for why SDK `detachSubscription` is not used.
 */
export async function stopPubsubSubscriptions(service: PubsubAwareService): Promise<void> {
  if (!service.$subscriptions) return;

  const subss = Object.entries(service.$subscriptions);
  await Promise.all(
    subss.map(([name, subscription]) => {
      if (subscription) {
        delete service.$subscriptions[name];
      }
      // Return resolved promise to keep this awaitable + parallel-safe.
      return Promise.resolve();
    }),
  );
}
