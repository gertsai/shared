// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';
import type { Subscription } from '@google-cloud/pubsub';

import { bootPubsubSubscriptions, type PubsubAwareService } from './lifecycle';
import { createSubscriberSchemaFragment } from './schema';

describe('subscriber option propagation', () => {
  it('carries subscribeOnTopic options through schema boot into getSubscription', async () => {
    const options = { flowControl: { maxMessages: 6, maxBytes: 4096 } };
    const fragment = createSubscriberSchemaFragment({
      topicName: 'orders',
      options: {
        name: 'orders-worker',
        options,
        handler: vi.fn(),
      },
    } as Parameters<typeof createSubscriberSchemaFragment>[0]);
    const subscription = { on: vi.fn() } as unknown as Subscription;
    const getSubscription = vi.fn().mockResolvedValue(subscription);
    const service = {
      schema: { subscriptions: { orders: fragment } },
      $subscriptions: {},
      getSubscription,
    } as unknown as PubsubAwareService;

    bootPubsubSubscriptions(service);
    await vi.waitFor(() => {
      expect(getSubscription).toHaveBeenCalledWith('orders-worker', 'orders', options);
    });
  });
});
