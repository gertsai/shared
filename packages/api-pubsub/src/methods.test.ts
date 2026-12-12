// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';

import { createPubsubServiceMethods } from './methods';

type FakeSubscription = {
  __name: string;
  isOpen: boolean;
  exists: () => Promise<[boolean]>;
  setOptions: (options: unknown) => void;
};

type FakeTopic = {
  exists: () => Promise<[boolean]>;
  subscription: (name: string, options?: unknown) => FakeSubscription;
  createSubscription: (
    name: string,
    opts: unknown,
  ) => Promise<[FakeSubscription, unknown]>;
};

/**
 * Build a fake `PubSub` client + the spies we want to assert on.
 *
 * `topicExists` / `subscriptionExists` toggle the create-if-missing branches
 * of `getSubscription`.
 */
function makeFakePubSub({
  topicExists,
  subscriptionExists,
}: {
  topicExists: boolean;
  subscriptionExists: boolean;
}) {
  const subscription: FakeSubscription = {
    __name: 'sub-A',
    isOpen: false,
    exists: vi.fn().mockResolvedValue([subscriptionExists]),
    setOptions: vi.fn(),
  };
  const createdSubscription: FakeSubscription = {
    __name: 'sub-A-created',
    isOpen: false,
    exists: vi.fn().mockResolvedValue([true]),
    setOptions: vi.fn(),
  };
  const topic: FakeTopic = {
    exists: vi.fn().mockResolvedValue([topicExists]),
    subscription: vi.fn().mockReturnValue(subscription),
    createSubscription: vi
      .fn()
      .mockImplementation((_name: string, _opts: unknown) =>
        Promise.resolve([createdSubscription, {}]),
      ),
  };
  const pubSub = {
    topic: vi.fn().mockReturnValue(topic),
    createTopic: vi.fn().mockResolvedValue([{ name: 'topic-A' }]),
  };
  return { pubSub, topic, subscription, createdSubscription };
}

describe('createPubsubServiceMethods', () => {
  it('returns an empty record when config is undefined', () => {
    const empty = createPubsubServiceMethods(undefined);
    expect(Object.keys(empty)).toHaveLength(0);
  });

  it('returns getSubscription when config.pubSub is provided', () => {
    const { pubSub } = makeFakePubSub({ topicExists: true, subscriptionExists: true });
    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    expect(typeof methods.getSubscription).toBe('function');
  });

  it('getSubscription reuses an existing topic + subscription and memoizes on $subscriptions', async () => {
    const { pubSub, subscription } = makeFakePubSub({
      topicExists: true,
      subscriptionExists: true,
    });
    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    const getSubscription = methods.getSubscription as (
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      this: any,
      sub: string,
      topic: string,
    ) => Promise<unknown>;

    const svc = { $subscriptions: {} as Record<string, unknown>, logger: { info: vi.fn() } };
    const a = await getSubscription.call(svc, 'sub-A', 'topic-A');
    const b = await getSubscription.call(svc, 'sub-A', 'topic-A');

    expect(a).toBe(subscription);
    expect(b).toBe(subscription); // memoized via $subscriptions
    expect(pubSub.createTopic).not.toHaveBeenCalled();
  });

  it('passes client options to an existing subscription handle', async () => {
    const { pubSub, topic, subscription } = makeFakePubSub({
      topicExists: true,
      subscriptionExists: true,
    });
    const options = Object.freeze({
      flowControl: Object.freeze({ maxMessages: 7, maxBytes: 2048 }),
      streamingOptions: Object.freeze({ maxStreams: 3 }),
    });
    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    const svc = { $subscriptions: {}, logger: { info: vi.fn() } };
    const getSubscription = methods.getSubscription as (
      this: typeof svc,
      sub: string,
      topicName: string,
      subscriptionOptions: typeof options,
    ) => Promise<unknown>;

    await getSubscription.call(svc, 'sub-A', 'topic-A', options);

    expect(topic.subscription).toHaveBeenCalledWith('sub-A', {
      flowControl: { maxMessages: 7, maxBytes: 2048 },
      streamingOptions: { maxStreams: 3 },
    });
    const passedOptions = vi.mocked(topic.subscription).mock.calls[0]?.[1] as {
      flowControl: object;
      streamingOptions: object;
    };
    expect(passedOptions).not.toBe(options);
    expect(passedOptions.flowControl).not.toBe(options.flowControl);
    expect(passedOptions.streamingOptions).not.toBe(options.streamingOptions);
    expect(subscription).toBe(svc.$subscriptions['sub-A']);
  });

  it('getSubscription creates a missing topic + subscription', async () => {
    const { pubSub, topic, createdSubscription } = makeFakePubSub({
      topicExists: false,
      subscriptionExists: false,
    });
    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    const getSubscription = methods.getSubscription as (
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      this: any,
      sub: string,
      topic: string,
    ) => Promise<unknown>;

    const svc = { $subscriptions: {} as Record<string, unknown>, logger: { info: vi.fn() } };
    const resolved = await getSubscription.call(svc, 'sub-A', 'topic-A');

    expect(pubSub.createTopic).toHaveBeenCalledWith('topic-A');
    expect(topic.createSubscription).toHaveBeenCalledWith('sub-A', {
      enableMessageOrdering: true,
    });
    expect(resolved).toBe(createdSubscription);
    expect(svc.$subscriptions['sub-A']).toBe(createdSubscription);
  });

  it('passes flow control through creation and configures the returned handle', async () => {
    const { pubSub, topic, createdSubscription } = makeFakePubSub({
      topicExists: true,
      subscriptionExists: false,
    });
    const durationLike = new (class DurationLike {})();
    const options = Object.freeze({
      flowControl: Object.freeze({ maxMessages: 4, maxBytes: 1024 }),
      batching: Object.freeze({ maxMessages: 10, durationLike }),
      streamingOptions: Object.freeze({ maxStreams: 2 }),
    });
    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    const svc = { $subscriptions: {} as Record<string, unknown>, logger: { info: vi.fn() } };
    const getSubscription = methods.getSubscription as (
      this: typeof svc,
      sub: string,
      topicName: string,
      subscriptionOptions: typeof options,
    ) => Promise<unknown>;

    const resolved = await getSubscription.call(svc, 'sub-A', 'topic-A', options);

    expect(topic.createSubscription).toHaveBeenCalledWith('sub-A', {
      enableMessageOrdering: true,
      flowControl: { maxMessages: 4, maxBytes: 1024 },
    });
    const appliedOptions = vi.mocked(createdSubscription.setOptions).mock
      .calls[0]?.[0] as typeof options;
    expect(appliedOptions).toEqual(options);
    expect(appliedOptions).not.toBe(options);
    expect(appliedOptions.flowControl).not.toBe(options.flowControl);
    expect(appliedOptions.batching).not.toBe(options.batching);
    expect(appliedOptions.batching.durationLike).toBe(durationLike);
    expect(appliedOptions.streamingOptions).not.toBe(options.streamingOptions);
    expect(resolved).toBe(createdSubscription);
    expect(svc.$subscriptions['sub-A']).toBe(createdSubscription);
  });

  it('applies warm-cache options to the returned handle before opening and rejects later reconfiguration', async () => {
    const { pubSub, topic, subscription } = makeFakePubSub({
      topicExists: true,
      subscriptionExists: true,
    });
    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    const svc = { $subscriptions: {} as Record<string, unknown>, logger: { info: vi.fn() } };
    const getSubscription = methods.getSubscription as (
      this: typeof svc,
      sub: string,
      topicName: string,
      subscriptionOptions?: { flowControl: { maxMessages: number } },
    ) => Promise<unknown>;

    const first = await getSubscription.call(svc, 'sub-A', 'topic-A');
    const options = Object.freeze({
      flowControl: Object.freeze({ maxMessages: 5 }),
    });
    const configured = await getSubscription.call(svc, 'sub-A', 'topic-A', options);

    expect(configured).toBe(first);
    expect(subscription.setOptions).toHaveBeenCalledWith({
      flowControl: { maxMessages: 5 },
    });
    expect(topic.subscription).toHaveBeenCalledTimes(1);

    subscription.isOpen = true;
    await expect(
      getSubscription.call(svc, 'sub-A', 'topic-A', {
        flowControl: { maxMessages: 6 },
      }),
    ).rejects.toThrow('Cannot reconfigure subscription "sub-A" after it is open.');
    expect(subscription.setOptions).toHaveBeenCalledTimes(1);

    // An option-free lookup remains an existence check and returns the cached handle.
    await expect(getSubscription.call(svc, 'sub-A', 'topic-A')).resolves.toBe(first);
    expect(subscription.exists).toHaveBeenCalledTimes(3);
  });

  it('serializes concurrent cold lookups and applies options to the winning handle', async () => {
    const { pubSub, topic, createdSubscription } = makeFakePubSub({
      topicExists: true,
      subscriptionExists: false,
    });
    let resolveCreation!: (result: [FakeSubscription, unknown]) => void;
    const creation = new Promise<[FakeSubscription, unknown]>((resolve) => {
      resolveCreation = resolve;
    });
    let signalCreateStarted!: () => void;
    const createStarted = new Promise<void>((resolve) => {
      signalCreateStarted = resolve;
    });
    vi.mocked(topic.createSubscription).mockImplementation(() => {
      signalCreateStarted();
      return creation;
    });

    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    const svc = { $subscriptions: {} as Record<string, unknown>, logger: { info: vi.fn() } };
    const getSubscription = methods.getSubscription as (
      this: typeof svc,
      sub: string,
      topicName: string,
      options?: { flowControl: { maxMessages: number } },
    ) => Promise<unknown>;

    const firstLookup = getSubscription.call(svc, 'sub-A', 'topic-A');
    const secondLookup = getSubscription.call(svc, 'sub-A', 'topic-A', {
      flowControl: { maxMessages: 9 },
    });
    await createStarted;
    resolveCreation([createdSubscription, {}]);

    const [first, second] = await Promise.all([firstLookup, secondLookup]);

    expect(topic.createSubscription).toHaveBeenCalledTimes(1);
    expect(first).toBe(createdSubscription);
    expect(second).toBe(createdSubscription);
    expect(createdSubscription.setOptions).toHaveBeenCalledWith({
      flowControl: { maxMessages: 9 },
    });
    expect(svc.$subscriptions['sub-A']).toBe(createdSubscription);
  });

  it('does not retain a rejected cold lookup', async () => {
    const { pubSub, topic, createdSubscription } = makeFakePubSub({
      topicExists: true,
      subscriptionExists: false,
    });
    vi.mocked(topic.createSubscription)
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce([createdSubscription, {}]);
    const methods = createPubsubServiceMethods({
      pubSub: pubSub as unknown as Parameters<typeof createPubsubServiceMethods>[0]['pubSub'],
    } as Parameters<typeof createPubsubServiceMethods>[0]);
    const svc = { $subscriptions: {} as Record<string, unknown>, logger: { info: vi.fn() } };
    const getSubscription = methods.getSubscription as (
      this: typeof svc,
      sub: string,
      topicName: string,
    ) => Promise<unknown>;

    await expect(getSubscription.call(svc, 'sub-A', 'topic-A')).rejects.toThrow(
      'temporary failure',
    );
    await expect(getSubscription.call(svc, 'sub-A', 'topic-A')).resolves.toBe(
      createdSubscription,
    );
    expect(topic.createSubscription).toHaveBeenCalledTimes(2);
  });
});
