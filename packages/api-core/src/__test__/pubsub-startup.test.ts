// SPDX-License-Identifier: Apache-2.0
import { ServiceBroker } from 'moleculer';
import type { PubSub, SubscriptionOptions } from '@google-cloud/pubsub';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiController } from '..';
import { sessionMock } from './__mocks__';

function makePubSub(subscriptionExists: () => Promise<[boolean]>) {
  const subscription = {
    isOpen: false,
    exists: vi.fn(subscriptionExists),
    setOptions: vi.fn(),
    on: vi.fn().mockReturnThis(),
  };
  const createdSubscription = {
    isOpen: false,
    exists: vi.fn().mockResolvedValue([true]),
    setOptions: vi.fn(),
    on: vi.fn().mockReturnThis(),
  };
  const topic = {
    exists: vi.fn().mockResolvedValue([true]),
    subscription: vi.fn().mockReturnValue(subscription),
    createSubscription: vi.fn().mockResolvedValue([createdSubscription, {}]),
  };
  const pubSub = {
    topic: vi.fn().mockReturnValue(topic),
    createTopic: vi.fn().mockResolvedValue([{ name: 'orders' }]),
  };

  return {
    pubSub: pubSub as unknown as PubSub,
    subscription,
    createdSubscription,
    topic,
  };
}

function makeController(
  name: string,
  pubSub: PubSub,
  options: SubscriptionOptions = {},
) {
  ApiController.configure({
    sessionFactory: () => sessionMock,
    pubSub,
  });

  const controller = new ApiController({ version: 'v1', name });
  controller.subscribeOnTopic('orders', {
    name: 'orders-worker',
    options,
    handler: vi.fn(),
  });
  return controller;
}

describe('Pub/Sub service startup', () => {
  afterEach(() => {
    ApiController.configure({ sessionFactory: () => sessionMock });
  });

  it('waits for registered subscription listener setup before broker startup resolves', async () => {
    const existsGate = Promise.withResolvers<[boolean]>();
    const reachedGate = Promise.withResolvers<void>();
    const signalSubscriptionExists = reachedGate.resolve;
    const pendingSubscriptionExists = existsGate.promise;
    const { pubSub, subscription } = makePubSub(() => {
      signalSubscriptionExists();
      return pendingSubscriptionExists;
    });
    const controller = makeController('pubsub-startup-waits', pubSub);
    const broker = new ServiceBroker({ logger: null, transporter: null });
    broker.createService(controller.generateServiceSchema());

    let brokerStarted = false;
    const startPromise = broker.start().then(() => {
      brokerStarted = true;
    });

    try {
      await reachedGate.promise;
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(brokerStarted).toBe(false);

      existsGate.resolve([true]);
      await startPromise;

      expect(subscription.on).toHaveBeenCalledWith('message', expect.any(Function));
      expect(brokerStarted).toBe(true);
    } finally {
      if (brokerStarted) await broker.stop();
    }
  });

  it('rejects broker startup when registered subscription setup fails', async () => {
    const setupError = new Error('subscription setup failed');
    const { pubSub } = makePubSub(() => Promise.reject(setupError));
    const controller = makeController('pubsub-startup-fails', pubSub);
    const broker = new ServiceBroker({ logger: null, transporter: null });
    broker.createService(controller.generateServiceSchema());

    await expect(broker.start()).rejects.toThrow(setupError.message);
  });

  it('passes nonempty registered options to an existing SDK subscription', async () => {
    const options = { flowControl: { maxMessages: 6, maxBytes: 4096 } };
    const { pubSub, topic } = makePubSub(() => Promise.resolve([true]));
    const controller = makeController('pubsub-options-existing', pubSub, options);
    const broker = new ServiceBroker({ logger: null, transporter: null });
    broker.createService(controller.generateServiceSchema());

    await broker.start();

    expect(topic.subscription).toHaveBeenCalledWith('orders-worker', options);
    await broker.stop();
  });

  it('applies nonempty registered options to a newly created SDK subscription', async () => {
    const options = { flowControl: { maxMessages: 6, maxBytes: 4096 } };
    const { pubSub, topic, createdSubscription } = makePubSub(() =>
      Promise.resolve([false]),
    );
    const controller = makeController('pubsub-options-new', pubSub, options);
    const broker = new ServiceBroker({ logger: null, transporter: null });
    broker.createService(controller.generateServiceSchema());

    await broker.start();

    expect(topic.subscription).toHaveBeenCalledWith('orders-worker', options);
    expect(topic.createSubscription).toHaveBeenCalledWith('orders-worker', {
      enableMessageOrdering: true,
      flowControl: options.flowControl,
    });
    expect(createdSubscription.setOptions).toHaveBeenCalledWith(options);
    await broker.stop();
  });
});
