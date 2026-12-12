// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi, beforeEach } from 'vitest';

import { createQueueServiceMethods } from './methods';
import type { Job, Queue } from 'bullmq';
import type { BullMQConnectionOptions } from './types';

const { queueAdd } = vi.hoisted(() => ({
  queueAdd: vi.fn(),
}));

// Mock BullMQ Queue at module level. The factory builds methods that call
// `new Queue(...)`; we replace the Queue constructor so the smoke tests
// don't need a real Redis.
vi.mock('bullmq', () => {
  return {
    Queue: vi.fn(class MockQueue {
      add = queueAdd;
      close = vi.fn().mockResolvedValue(undefined);
    }),
  };
});

const fakeConnection: BullMQConnectionOptions = {
  connection: { host: 'localhost', port: 6379 },
};

describe('createQueueServiceMethods', () => {
  let methods: ReturnType<typeof createQueueServiceMethods>;
  let mockService: { $queues: Record<string, unknown> };

  beforeEach(() => {
    queueAdd.mockReset();
    methods = createQueueServiceMethods(fakeConnection);
    mockService = { $queues: {} };
  });

  it('returns an empty record when queueConfig is undefined', () => {
    const empty = createQueueServiceMethods(undefined);
    expect(Object.keys(empty)).toHaveLength(0);
  });

  it('addJob applies defaults and returns the queue job', async () => {
    const job = { id: 'job-1' };
    queueAdd.mockResolvedValue(job);

    const queueMethods = methods as {
      getQueue: (this: { $queues: Record<string, Queue> }, name: string) => Queue;
      addJob: (
        this: {
          $queues: Record<string, Queue>;
          getQueue: (name: string) => Queue;
        },
        name: string,
        jobName: string,
        payload: unknown,
        opts: unknown,
      ) => Promise<Job>;
    };
    const service = {
      $queues: {} as Record<string, Queue>,
      getQueue: queueMethods.getQueue,
    };

    const result = await queueMethods.addJob.call(
      service,
      'orders',
      '',
      undefined,
      undefined,
    );

    expect(queueAdd).toHaveBeenCalledWith('*', {}, {});
    expect(result).toBe(job);
  });

  it('getQueue memoizes a Queue per name on service.$queues', () => {
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    const getQueue = methods.getQueue as (this: any, name: string) => any;
    const q1 = getQueue.call(mockService, 'orders');
    const q2 = getQueue.call(mockService, 'orders');
    const q3 = getQueue.call(mockService, 'emails');

    expect(q1).toBe(q2); // cached
    expect(q1).not.toBe(q3); // different queue
    expect(Object.keys(mockService.$queues).sort()).toEqual(['emails', 'orders']);
  });
});
