// SPDX-License-Identifier: Apache-2.0
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SseEvent } from '../src/services/ingest/src/sse-emitter';
import type { sseIngestAliasHandler } from '../src/mol-services/sse-ingest.handler';

const mocks = vi.hoisted(() => ({
  extractClientIp: vi.fn(
    (req: { socket?: { remoteAddress?: string } }) =>
      req.socket?.remoteAddress ?? '198.51.100.1',
  ),
  verifyToken: vi.fn(),
  subscribe: vi.fn(),
}));

vi.mock('@gertsai/api-core/contracts', () => ({
  extractClientIp: mocks.extractClientIp,
}));
vi.mock('../src/services/auth/src/jwt', () => ({
  verifyToken: mocks.verifyToken,
}));
vi.mock('../src/services/ingest/src/sse-emitter', () => ({
  subscribe: mocks.subscribe,
}));

class FakeResponse extends EventEmitter {
  statusCode = 0;
  headersSent = false;
  writableEnded = false;
  readonly setHeader = vi.fn();
  readonly flushHeaders = vi.fn((): void => {
    this.headersSent = true;
  });
  readonly write = vi.fn(() => true);
  readonly end = vi.fn(() => {
    if (!this.writableEnded) {
      this.writableEnded = true;
      this.emit('close');
    }
    return this;
  });
}

function makeConnection(ip: string, docId = 'document-1') {
  const req = Object.assign(new EventEmitter(), {
    url: `/api/stream/ingest?docId=${docId}&tenantId=tenant-acme`,
    headers: { cookie: 'auth_token=valid-token' },
    socket: { remoteAddress: ip },
  }) as IncomingMessage;
  const res = new FakeResponse() as unknown as ServerResponse & FakeResponse;
  return { req, res };
}

// The handler reads the stream cap from the environment at module load, so
// import it after each test installs a one-slot cap.
async function loadHandler() {
  vi.resetModules();
  return (await import('../src/mol-services/sse-ingest.handler.js')).sseIngestAliasHandler;
}

let runHandler: typeof sseIngestAliasHandler;

beforeEach(async () => {
  vi.stubEnv('SSE_RATE_LIMIT_TENANT_OPEN', '1');
  vi.stubEnv('SSE_RATE_LIMIT_IP_BURST', '100');
  vi.useFakeTimers();
  mocks.extractClientIp.mockImplementation(
    (req) => req.socket?.remoteAddress ?? '198.51.100.1',
  );
  mocks.verifyToken.mockReturnValue({ kind: 'access', tenantId: 'tenant-acme' });
  mocks.subscribe.mockReset();
  mocks.subscribe.mockImplementation(
    (_docId: string, _tenantId: string, _listener: (event: SseEvent) => void) => vi.fn(),
  );
  vi.doMock('../src/services/ingest/src/sse-emitter', () => ({
    subscribe: mocks.subscribe,
  }));
  runHandler = await loadHandler();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('SSE connection resource ownership', () => {
  it('releases the subscription, timer, hooks, response, and tenant slot once on disconnect', async () => {
    const teardown = vi.fn();
    let listener: ((event: SseEvent) => void) | undefined;
    mocks.subscribe.mockImplementation(
      (_docId: string, _tenantId: string, onEvent: (event: SseEvent) => void) => {
        listener = onEvent;
        return teardown;
      },
    );

    const connection = makeConnection('198.51.100.11');
    runHandler(connection.req, connection.res);
    expect(listener).toBeDefined();
    expect(vi.getTimerCount()).toBe(1);
    expect(connection.req.listenerCount('close')).toBe(1);
    expect(connection.res.listenerCount('close')).toBe(1);

    connection.req.emit('close');
    connection.res.emit('close');

    expect(teardown).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    expect(connection.req.listenerCount('close')).toBe(0);
    expect(connection.res.listenerCount('close')).toBe(0);
    expect(connection.res.end).toHaveBeenCalledOnce();

    const next = makeConnection('198.51.100.12');
    runHandler(next.req, next.res);
    expect(next.res.statusCode).toBe(200);
    next.req.emit('close');
  });

  it('disposes a subscription returned after a synchronous terminal callback without arming another timer', async () => {
    const teardown = vi.fn();
    mocks.subscribe.mockImplementation(
      (_docId: string, _tenantId: string, onEvent: (event: SseEvent) => void) => {
        onEvent({ kind: 'started', docId: 'document-1', ts: 1 });
        onEvent({ kind: 'done', docId: 'document-1', ts: 2 });
        return teardown;
      },
    );

    const connection = makeConnection('198.51.100.21');
    runHandler(connection.req, connection.res);

    expect(teardown).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    expect(connection.req.listenerCount('close')).toBe(0);
    expect(connection.res.listenerCount('close')).toBe(0);
    expect(connection.res.end).toHaveBeenCalledOnce();

    const next = makeConnection('198.51.100.22');
    runHandler(next.req, next.res);
    expect(next.res.statusCode).toBe(200);
    next.req.emit('close');
  });

  it('cleans acquired resources and releases the tenant slot when hook setup fails', async () => {
    const teardown = vi.fn();
    mocks.subscribe.mockReturnValue(teardown);

    const connection = makeConnection('198.51.100.31');
    vi.spyOn(connection.res, 'on').mockImplementationOnce(() => {
      throw new Error('hook setup failed');
    });

    expect(() => runHandler(connection.req, connection.res)).toThrow('hook setup failed');
    expect(mocks.subscribe).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(connection.req.listenerCount('close')).toBe(0);
    expect(connection.res.headersSent).toBe(false);
    expect(connection.res.flushHeaders).not.toHaveBeenCalled();
    expect(connection.res.end).not.toHaveBeenCalled();

    const next = makeConnection('198.51.100.32');
    runHandler(next.req, next.res);
    expect(next.res.statusCode).toBe(200);
    next.req.emit('close');
  });

  it('does not throw a live emitter write failure or retain connection resources', () => {
    const teardown = vi.fn();
    let listener: ((event: SseEvent) => void) | undefined;
    mocks.subscribe.mockImplementation(
      (_docId: string, _tenantId: string, onEvent: (event: SseEvent) => void) => {
        listener = onEvent;
        return teardown;
      },
    );

    const connection = makeConnection('198.51.100.41');
    runHandler(connection.req, connection.res);
    connection.res.write.mockImplementation(() => {
      throw new Error('socket write failed');
    });

    expect(() => listener?.({ kind: 'started', docId: 'document-1', ts: 1 })).not.toThrow();
    expect(teardown).toHaveBeenCalledOnce();
    expect(connection.res.end).toHaveBeenCalledOnce();
    expect(connection.req.listenerCount('close')).toBe(0);
    expect(connection.res.listenerCount('close')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not throw a timeout write failure or retain connection resources', () => {
    const teardown = vi.fn();
    mocks.subscribe.mockReturnValue(teardown);
    const connection = makeConnection('198.51.100.42');
    runHandler(connection.req, connection.res);
    connection.res.write.mockImplementation(() => {
      throw new Error('socket write failed');
    });

    expect(() => vi.advanceTimersByTime(30_000)).not.toThrow();
    expect(teardown).toHaveBeenCalledOnce();
    expect(connection.res.end).toHaveBeenCalledOnce();
    expect(connection.req.listenerCount('close')).toBe(0);
    expect(connection.res.listenerCount('close')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes terminal replay from the real emitter and releases the tenant slot', async () => {
    vi.doUnmock('../src/services/ingest/src/sse-emitter');
    vi.resetModules();
    const emitter = await import('../src/services/ingest/src/sse-emitter.js');
    const terminalEvents: SseEvent[] = [
      { kind: 'started', docId: 'document-1', ts: 1 },
      { kind: 'done', docId: 'document-1', ts: 2 },
    ];
    for (const event of terminalEvents) emitter.emitSse(event);

    runHandler = (await import('../src/mol-services/sse-ingest.handler.js'))
      .sseIngestAliasHandler;
    const connection = makeConnection('198.51.100.51');
    runHandler(connection.req, connection.res);

    expect(connection.res.write).toHaveBeenNthCalledWith(
      1,
      `data: ${JSON.stringify(terminalEvents[0])}\n\n`,
    );
    expect(connection.res.write).toHaveBeenNthCalledWith(
      2,
      `data: ${JSON.stringify(terminalEvents[1])}\n\n`,
    );
    expect(connection.res.end).toHaveBeenCalledOnce();

    emitter.__resetSseReplayForTests();
    emitter.emitSse({ kind: 'started', docId: 'document-1', ts: 3 });
    expect(connection.res.write).toHaveBeenCalledTimes(2);
    emitter.__resetSseReplayForTests();
    expect(vi.getTimerCount()).toBe(0);

    const next = makeConnection('198.51.100.52', 'document-2');
    runHandler(next.req, next.res);
    expect(next.res.statusCode).toBe(200);
    next.req.emit('close');

    const live = makeConnection('198.51.100.53', 'document-3');
    runHandler(live.req, live.res);
    live.res.write.mockImplementation(() => {
      throw new Error('socket write failed');
    });
    expect(() =>
      emitter.emitSse({ kind: 'started', docId: 'document-3', ts: 4 }),
    ).not.toThrow();
    expect(live.res.end).toHaveBeenCalledOnce();
    expect(live.req.listenerCount('close')).toBe(0);
    emitter.__resetSseReplayForTests();
  });
});
