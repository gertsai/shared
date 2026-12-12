// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';

import { bootPubsubSubscriptions, stopPubsubSubscriptions } from './lifecycle';
import type { PubsubAwareService } from './lifecycle';

describe('stopPubsubSubscriptions', () => {
  it('is a no-op when service has no $subscriptions', async () => {
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = {} as PubsubAwareService;
    await expect(stopPubsubSubscriptions(svc)).resolves.toBeUndefined();
  });

  it('drops every entry from service.$subscriptions (EVID-067 §Doctor Strange #5 closure)', async () => {
    const subA = { close: () => Promise.resolve() };
    const subB = { close: () => Promise.resolve() };
    const svc = {
      $subscriptions: { 'sub-A': subA, 'sub-B': subB },
    } as unknown as PubsubAwareService;

    await stopPubsubSubscriptions(svc);

    expect(Object.keys(svc.$subscriptions)).toHaveLength(0);
  });

  it('tolerates falsy subscription entries without throwing', async () => {
    const svc = {
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      $subscriptions: { 'sub-A': null as any, 'sub-B': undefined as any },
    } as unknown as PubsubAwareService;

    await expect(stopPubsubSubscriptions(svc)).resolves.toBeUndefined();
  });
});

describe('bootPubsubSubscriptions', () => {
  it('resolves only after it attaches the message listener', async () => {
    const subscription = { on: vi.fn() };
    const service = {
      schema: {
        subscriptions: {
          orders: {
            handler: vi.fn(),
          },
        },
      },
      $subscriptions: {},
      getSubscription: vi.fn().mockResolvedValue(subscription),
    } as unknown as PubsubAwareService;

    await bootPubsubSubscriptions(service);

    expect(subscription.on).toHaveBeenCalledWith('message', expect.any(Function));
  });

  it('rejects when resolving a subscription fails', async () => {
    const setupError = new Error('subscription setup failed');
    const service = {
      schema: {
        subscriptions: {
          orders: {
            handler: vi.fn(),
          },
        },
      },
      $subscriptions: {},
      getSubscription: vi.fn().mockRejectedValue(setupError),
    } as unknown as PubsubAwareService;

    await expect(bootPubsubSubscriptions(service)).rejects.toBe(setupError);
  });
  it('resolves all subscriptions before attaching any listener', async () => {
    const firstSubscription = {
      on: vi.fn(),
      removeListener: vi.fn(),
    };
    const setupError = new Error('second subscription setup failed');
    const service = {
      schema: {
        subscriptions: {
          first: { handler: vi.fn() },
          second: { handler: vi.fn() },
        },
      },
      $subscriptions: {},
      getSubscription: vi
        .fn()
        .mockResolvedValueOnce(firstSubscription)
        .mockRejectedValueOnce(setupError),
    } as unknown as PubsubAwareService;

    await expect(bootPubsubSubscriptions(service)).rejects.toBe(setupError);

    expect(firstSubscription.on).not.toHaveBeenCalled();
    expect(firstSubscription.removeListener).not.toHaveBeenCalled();
  });

  it('rolls back earlier listeners on the same subscription if a later listener fails', async () => {
    const listenerError = new Error('listener attachment failed');
    const subscription = {
      on: vi.fn((event: string) => {
        if (event === 'error') throw listenerError;
      }),
      removeListener: vi.fn(),
    };
    const service = {
      schema: {
        subscriptions: {
          orders: {
            handler: vi.fn(),
            on: { error: vi.fn() },
          },
        },
      },
      $subscriptions: {},
      getSubscription: vi.fn().mockResolvedValue(subscription),
    } as unknown as PubsubAwareService;

    await expect(bootPubsubSubscriptions(service)).rejects.toBe(listenerError);

    expect(subscription.removeListener).toHaveBeenCalledWith(
      'message',
      subscription.on.mock.calls[0]?.[1],
    );
  });
});
