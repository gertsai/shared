import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Session } from '@gertsai/session';

import { IngestDocumentUseCase } from '../src/application/IngestDocumentUseCase';
import type { IDocumentStore } from '../src/domain/ports/IDocumentStore';
import type { IChunkStore } from '../src/domain/ports/IChunkStore';
import type { IEmbedder } from '../src/domain/ports/IEmbedder';
import type { IPermissionGate } from '../src/domain/ports/IPermissionGate';
import {
  __resetSseReplayForTests,
  __resetSseSubscribersForTests,
  emitSse,
  subscribe,
  type SseEvent,
} from '../src/services/ingest/src/sse-emitter';

vi.mock('typia', () => ({
  default: {
    createValidate: () => (value: unknown) => ({ success: true, data: value }),
  },
}));

const vectors = [
  [0.1, 0.2, 0.3, 0.4],
  [0.5, 0.6, 0.7, 0.8],
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function makeUseCase(options: {
  readonly embed?: IEmbedder['embed'];
  readonly chunkWriteError?: Error;
} = {}) {
  const writes: string[] = [];
  const docStore: IDocumentStore = {
    save: vi.fn(async () => {
      writes.push('document');
    }),
    findById: vi.fn().mockResolvedValue(null),
  };
  const chunkStore: IChunkStore = {
    addChunks: vi.fn(async () => {
      if (options.chunkWriteError !== undefined) throw options.chunkWriteError;
      writes.push('chunks');
    }),
    search: vi.fn().mockResolvedValue([]),
  };
  const embedder: IEmbedder = {
    dimensions: 4,
    embed: vi.fn(options.embed ?? (async () => vectors)),
  };
  const gate: IPermissionGate = { can: vi.fn().mockResolvedValue(true) };
  return {
    useCase: new IngestDocumentUseCase({ docStore, chunkStore, embedder, gate }),
    embedder,
    docStore,
    chunkStore,
    writes,
  };
}

function makeSession() {
  return new Session({
    operatorUuid: 'progress-test-user',
    operatorType: 'web',
    tokenGetter: async () => 'test-token',
    dialog: { confirm: async () => true, alert: () => {}, error: () => {} },
    clientPlatform: 'web',
    clientVersion: '0.0.0-test',
    tenantId: 'tenant-progress-test',
  });
}

function capture(docId: string) {
  const events: SseEvent[] = [];
  const unsubscribe = subscribe(docId, 'tenant-progress-test', (event) => events.push(event));
  return { events, unsubscribe };
}

let registeredActionHandler:
  | ((this: unknown, ctx: unknown) => Promise<unknown>)
  | undefined;
let registeredQueueHandler:
  | ((this: unknown, ctx: unknown) => Promise<unknown>)
  | undefined;

beforeAll(async () => {
  // The actual action module captures this switch when it registers with the
  // controller; the inline action path is therefore exercised here.
  vi.stubEnv('DOTENV_CONFIG_PATH', '/dev/null');
  vi.stubEnv('REDIS_URL', '');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('GERTSAI_TEST_SESSION_ALLOW', '1');

  const [actionModule, workerModule] = await Promise.all([
    import('../src/services/ingest/src/actions/ingest-document.action.js'),
    import('../src/services/ingest/src/queues/ingest-chunk.worker.js'),
  ]);

  // Exercise the controller-generated handlers rather than invoking the use
  // case directly: actions pass through the pipeline, and queue workers use
  // the registered schema wrapper that api-core installs.
  const schema = workerModule.controller.generateServiceSchema() as unknown as {
    actions: Record<string, { handler: (this: unknown, ctx: unknown) => Promise<unknown> }>;
    queues: Record<
      string,
      { handlers: Array<{ handler: (this: unknown, ctx: unknown) => Promise<unknown> }> }
    >;
  };
  expect(actionModule.ingestDocument.name).toBe('document');
  registeredActionHandler = schema.actions.document?.handler;
  registeredQueueHandler = schema.queues[workerModule.INGEST_QUEUE_NAME]?.handlers[0]?.handler;
});

afterEach(() => {
  __resetSseReplayForTests();
  __resetSseSubscribersForTests();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

async function invokeInlineAction(
  docId: string,
  useCase: IngestDocumentUseCase,
): Promise<unknown> {
  if (registeredActionHandler === undefined) {
    throw new Error('ingest action was not wired into the generated service schema');
  }

  const params = {
    docId,
    text: 'First sentence. Second sentence.',
    userId: 'progress-test-user',
  };
  const ctx = {
    params,
    meta: {
      testSession: makeSession(),
      headers: { 'x-tenant-id': 'tenant-progress-test' },
    },
    requestID: 'ingest-progress-test',
    action: { name: 'v1.ingest.document' },
  };
  const service = {
    useCase,
    logger: { info: vi.fn(), warn: vi.fn() },
  };
  return registeredActionHandler.call(service, ctx);
}

async function invokeRegisteredWorker(
  docId: string,
  useCase: IngestDocumentUseCase,
  options: {
    readonly destroyed?: () => boolean;
    readonly sendToChannel?: (topic: string, payload: Record<string, unknown>) => Promise<void>;
  } = {},
): Promise<unknown> {
  if (registeredQueueHandler === undefined) throw new Error('ingest worker was not registered');

  const service = {
    useCase,
    logger: { info: vi.fn(), warn: vi.fn() },
    _destroyed: false,
    broker: {
      tracer: undefined,
      ...(options.sendToChannel !== undefined && { sendToChannel: options.sendToChannel }),
    },
  };
  const job = {
    id: `job-${docId}`,
    name: 'process-document',
    data: { docId, text: 'First sentence. Second sentence.', userId: 'progress-test-user' },
  };

  if (options.destroyed !== undefined) {
    Object.defineProperty(service, '_destroyed', { get: options.destroyed });
  }
  return registeredQueueHandler.call(service, job);
}

describe('registered ingest progress adapters', () => {
  it('inline action receives the real embedding receipt while work is pending and reports persistence only after writes', async () => {
    const embedding = deferred<number[][]>();
    const { useCase, embedder, writes } = makeUseCase({ embed: () => embedding.promise });
    const { events, unsubscribe } = capture('inline-progress-pending');
    let settled = false;

    const result = invokeInlineAction('inline-progress-pending', useCase).finally(() => {
      settled = true;
    });
    try {
      await vi.waitFor(() => expect(embedder.embed).toHaveBeenCalledOnce());
      expect(events.map(({ kind }) => kind)).toEqual(['started', 'embedding']);
      expect(settled).toBe(false);
      expect(writes).toEqual([]);

      embedding.resolve(vectors);
      await expect(result).resolves.toMatchObject({ data: { mode: 'inline', chunkCount: 2 } });
      expect(writes).toEqual(['document', 'chunks']);
      expect(events.map(({ kind }) => kind)).toEqual([
        'started',
        'embedding',
        'persisted',
        'done',
      ]);
      expect(events[2]).toMatchObject({ detail: 'chunkCount=2' });
    } finally {
      unsubscribe();
    }
  });

  it('inline action fails without a persisted/done receipt when chunk persistence fails', async () => {
    const chunkWriteError = new Error('chunk store unavailable');
    const { useCase, writes } = makeUseCase({ chunkWriteError });
    const { events, unsubscribe } = capture('inline-progress-write-error');

    try {
      await expect(
        invokeInlineAction('inline-progress-write-error', useCase),
      ).rejects.toBeInstanceOf(Error);
      expect(writes).toEqual(['document']);
      expect(events.map(({ kind }) => kind)).toEqual(['started', 'embedding', 'error']);
    } finally {
      unsubscribe();
    }
  });

  it.each(['inline', 'queue'])('%s stops before chunks if the document write fails', async (mode) => {
    const { useCase, docStore, chunkStore } = makeUseCase();
    vi.mocked(docStore.save).mockRejectedValueOnce(new Error('document store unavailable'));
    const docId = `${mode}-document-failure`;
    const { events, unsubscribe } = capture(docId);
    try {
      const invoke = mode === 'inline' ? invokeInlineAction : invokeRegisteredWorker;
      await expect(invoke(docId, useCase)).rejects.toBeInstanceOf(Error);
      expect(docStore.save).toHaveBeenCalledOnce();
      expect(chunkStore.addChunks).not.toHaveBeenCalled();
      expect(events.map(({ kind }) => kind)).toEqual(
        mode === 'inline' ? ['started', 'embedding', 'error'] : ['embedding', 'error'],
      );
    } finally {
      unsubscribe();
    }
  });

  it('registered queue worker reports progress and publishes only after successful persistence', async () => {
    const embedding = deferred<number[][]>();
    const { useCase, embedder, writes } = makeUseCase({ embed: () => embedding.promise });
    const { events, unsubscribe } = capture('queue-progress-pending');
    const sendToChannel = vi.fn(async () => {});
    let settled = false;

    const result = invokeRegisteredWorker('queue-progress-pending', useCase, { sendToChannel }).finally(
      () => {
        settled = true;
      },
    );
    try {
      await vi.waitFor(() => expect(embedder.embed).toHaveBeenCalledOnce());
      expect(events.map(({ kind }) => kind)).toEqual(['embedding']);
      expect(settled).toBe(false);
      expect(writes).toEqual([]);
      expect(sendToChannel).not.toHaveBeenCalled();

      embedding.resolve(vectors);
      await expect(result).resolves.toEqual({ docId: 'queue-progress-pending', chunkCount: 2 });
      expect(writes).toEqual(['document', 'chunks']);
      expect(sendToChannel).toHaveBeenCalledOnce();
      expect(events.map(({ kind }) => kind)).toEqual(['embedding', 'persisted', 'done']);
      expect(events[1]).toMatchObject({ detail: 'chunkCount=2' });
    } finally {
      unsubscribe();
    }
  });

  it('registered queue worker rejects failed persistence without persisted/done or channel publication', async () => {
    const chunkWriteError = new Error('chunk store unavailable');
    const { useCase, writes } = makeUseCase({ chunkWriteError });
    const { events, unsubscribe } = capture('queue-progress-write-error');
    const sendToChannel = vi.fn(async () => {});

    try {
      await expect(
        invokeRegisteredWorker('queue-progress-write-error', useCase, { sendToChannel }),
      ).rejects.toBeInstanceOf(Error);
      expect(writes).toEqual(['document']);
      expect(events.map(({ kind }) => kind)).toEqual(['embedding', 'error']);
      expect(sendToChannel).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it('registered queue worker does not resolve successfully when shutdown skips required publication', async () => {
    const embedding = deferred<number[][]>();
    const { useCase, embedder } = makeUseCase({ embed: () => embedding.promise });
    const { events, unsubscribe } = capture('queue-progress-drain');
    const sendToChannel = vi.fn(async () => {});
    let destroyed = false;

    const result = invokeRegisteredWorker('queue-progress-drain', useCase, {
      sendToChannel,
      destroyed: () => destroyed,
    });
    try {
      await vi.waitFor(() => expect(embedder.embed).toHaveBeenCalledOnce());
      destroyed = true;
      embedding.resolve(vectors);

      await expect(result).rejects.toBeInstanceOf(Error);
      expect(sendToChannel).not.toHaveBeenCalled();
      expect(events.map(({ kind }) => kind)).toEqual(['embedding', 'error']);
      expect(events.map(({ kind }) => kind)).not.toContain('done');
    } finally {
      unsubscribe();
    }
  });

  it('continues delivery after a subscriber throws and still reaches wildcard subscribers', () => {
    const docId = 'progress-subscriber-error';
    const received: string[] = [];
    const stopThrowing = subscribe(docId, 'tenant-throwing', () => {
      throw new Error('sensitive listener failure');
    });
    const stopNext = subscribe(docId, 'tenant-next', () => received.push('document'));
    const stopWildcard = subscribe('*', 'tenant-wildcard', () => received.push('wildcard'));

    try {
      expect(() => {
        emitSse({ kind: 'embedding', docId, ts: Date.now() });
      }).not.toThrow();
      expect(received).toEqual(['document', 'wildcard']);
    } finally {
      stopThrowing();
      stopNext();
      stopWildcard();
    }
  });
});
