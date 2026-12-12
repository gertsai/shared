import { EventEmitter } from 'node:events';
import { devNull } from 'node:os';
import { ServiceBroker } from 'moleculer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const rateLimitState = vi.hoisted(() => ({
  buckets: new Map<string, { startedAt: number; hits: number }>(),
}));

vi.mock('ioredis', async () => {
  // vi.mock hoists this factory before the file's static imports initialize.
  const { EventEmitter: RedisEventEmitter } = await import('node:events');

  class ControlledRedis extends RedisEventEmitter {
    defineCommand(_name: string, _options: { lua: string; numberOfKeys: number }): void {}

    async incrementSW(
      key: string,
      timeFrame: number,
      limit: number,
      now: number,
    ): Promise<[number, number, number, number]> {
      let bucket = rateLimitState.buckets.get(key);
      if (bucket === undefined || now - bucket.startedAt >= timeFrame) {
        bucket = { startedAt: now, hits: 0 };
        rateLimitState.buckets.set(key, bucket);
      }
      bucket.hits += 1;
      return [
        bucket.hits <= limit ? 1 : 0,
        bucket.hits,
        Math.max(0, limit - bucket.hits),
        Math.max(0, timeFrame - (now - bucket.startedAt)),
      ];
    }

    quit(): Promise<string> {
      return Promise.resolve('OK');
    }
  }

  return { default: ControlledRedis };
});

import type { createDocumentsApiService as CreateDocumentsApiService } from '../src/mol-services/api.service';
import type { resolvePreAuthBucketKey as ResolvePreAuthBucketKey } from '../src/mol-services/api.service';
import type { sseIngestAliasHandler as SseIngestAliasHandler } from '../src/mol-services/sse-ingest.handler';
import type { signAccessToken as SignAccessToken } from '../src/services/auth/src/jwt';

const previousEnv = {
  jwtSecret: process.env.JWT_SECRET,
  ipBurst: process.env.SSE_RATE_LIMIT_IP_BURST,
  tenantCap: process.env.SSE_RATE_LIMIT_TENANT_OPEN,
  dotenvConfigPath: process.env.DOTENV_CONFIG_PATH,
  nodeEnv: process.env.NODE_ENV,
  redisUrl: process.env.REDIS_URL,
  rlrEnabled: process.env.RLR_ENABLED,
  rlrLimit: process.env.RLR_LIMIT,
  rlrPrefix: process.env.RLR_PREFIX,
  rlrStrategy: process.env.RLR_STRATEGY,
  rlrTimeFrame: process.env.RLR_TIMEFRAME,
  webServerPort: process.env.WEB_SERVER_PORT,
};

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

let resolvePreAuthBucketKey: typeof ResolvePreAuthBucketKey;
let createDocumentsApiService: typeof CreateDocumentsApiService;
let sseIngestAliasHandler: typeof SseIngestAliasHandler;
let signAccessToken: typeof SignAccessToken;
let gatewayBroker: ServiceBroker | undefined;

type MockResponse = EventEmitter & {
  statusCode: number;
  headers: Map<string, string>;
  body: string;
  writableEnded: boolean;
  setHeader(name: string, value: string): void;
  write(chunk: string): void;
  end(chunk?: string): void;
  flushHeaders(): void;
};

interface MockRequest extends EventEmitter {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress: string };
  url: string;
}

function makeResponse(): MockResponse {
  const response = new EventEmitter() as MockResponse;
  response.statusCode = 200;
  response.headers = new Map();
  response.body = '';
  response.writableEnded = false;
  response.setHeader = (name, value) => response.headers.set(name.toLowerCase(), value);
  response.write = (chunk) => {
    response.body += chunk;
  };
  response.end = (chunk) => {
    if (chunk) response.body += chunk;
    response.writableEnded = true;
  };
  response.flushHeaders = () => undefined;
  return response;
}

function makeRequest(
  remoteAddress: string,
  headers: Record<string, string | string[] | undefined> = {},
): MockRequest {
  const request = new EventEmitter() as MockRequest;
  request.headers = headers;
  request.socket = { remoteAddress };
  request.url = '/api/stream/ingest?docId=doc-123456&tenantId=tenant-acme';
  return request;
}

function invokeSse(request: MockRequest): MockResponse {
  const response = makeResponse();
  sseIngestAliasHandler(request as never, response as never);
  return response;
}

describe('socket-based gateway and SSE rate-limit identity', () => {
  beforeAll(async () => {
    process.env.DOTENV_CONFIG_PATH = devNull;
    process.env.NODE_ENV = 'test';
    process.env.REDIS_URL = 'redis://controlled.invalid:6379';
    process.env.RLR_ENABLED = 'true';
    process.env.RLR_LIMIT = '1';
    process.env.RLR_PREFIX = 'api-rate-limit-test:';
    process.env.RLR_STRATEGY = 'sliding_window';
    process.env.RLR_TIMEFRAME = '60000';
    process.env.WEB_SERVER_PORT = '0';
    process.env.JWT_SECRET = 'test-only-jwt-signing-key-not-for-deployment';
    process.env.SSE_RATE_LIMIT_IP_BURST = '2';
    process.env.SSE_RATE_LIMIT_TENANT_OPEN = '1';
    vi.resetModules();

    // These modules capture environment-driven limiter settings at import time.
    ({ createDocumentsApiService, resolvePreAuthBucketKey } = await import('../src/mol-services/api.service'));
    ({ sseIngestAliasHandler } = await import('../src/mol-services/sse-ingest.handler'));
    ({ signAccessToken } = await import('../src/services/auth/src/jwt'));
  });

  it('applies the real gateway quota to authenticated SSE handshakes across header changes', async () => {
    rateLimitState.buckets.clear();
    gatewayBroker = new ServiceBroker({
      nodeID: 'api-rate-limit-integration',
      logger: false,
      transporter: null,
    });
    gatewayBroker.createService(createDocumentsApiService());
    await gatewayBroker.start();

    const apiService = gatewayBroker.getLocalService('api') as unknown as {
      server?: { address(): string | { port: number } | null };
    };
    const address = apiService.server?.address();
    if (!address || typeof address === 'string') {
      throw new Error('API gateway did not expose its ephemeral listening port');
    }

    const token = signAccessToken({
      id: 'rlr-integration-user',
      email: 'rlr-integration@example.test',
      tenantId: 'tenant-acme',
    }).token;
    const url = `http://127.0.0.1:${address.port}/api/stream/ingest?docId=doc-123456&tenantId=tenant-acme`;
    let first: Response | undefined;
    let second: Response | undefined;
    const firstController = new AbortController();
    const secondController = new AbortController();

    try {
      first = await fetch(url, {
        headers: {
          cookie: `auth_token=${token}`,
          'x-real-ip': '203.0.113.10',
          'x-forwarded-for': '203.0.113.11',
        },
        signal: firstController.signal,
      });

      expect(first.status).toBe(200);
      expect(first.headers.get('content-type')).toContain('text/event-stream');
      expect(first.headers.get('x-ratelimit-limit')).toBe('1');
      expect(first.headers.get('x-ratelimit-remaining')).toBe('0');

      // Close the live SSE socket before retrying; the open response must not
      // keep the gateway or its test broker alive.
      firstController.abort();
      await first.body?.cancel().catch(() => undefined);

      second = await fetch(url, {
        headers: {
          cookie: `auth_token=${token}`,
          'x-real-ip': '203.0.113.20',
          'x-forwarded-for': '203.0.113.21, 203.0.113.22',
          'x-tenant-id': 'tenant-acme',
        },
        signal: secondController.signal,
      });

      expect(second.status).toBe(429);
      expect(second.headers.get('x-ratelimit-limit')).toBe('1');
      expect(second.headers.get('x-ratelimit-remaining')).toBe('0');
      expect(Number(second.headers.get('retry-after'))).toBeGreaterThan(0);
      const rateLimitBody = await second.json() as {
        message?: string;
        code?: string;
      };
      expect(rateLimitBody.message).toBe('Rate limit exceeded');
      expect(rateLimitBody.code).toBe('429/too_many_requests');
    } finally {
      firstController.abort();
      secondController.abort();
      await first?.body?.cancel().catch(() => undefined);
      await second?.body?.cancel().catch(() => undefined);
    }
  });

  afterAll(async () => {
    const broker = gatewayBroker;
    gatewayBroker = undefined;

    try {
      if (broker !== undefined) await broker.stop();
    } finally {
      restoreEnv('JWT_SECRET', previousEnv.jwtSecret);
      restoreEnv('SSE_RATE_LIMIT_IP_BURST', previousEnv.ipBurst);
      restoreEnv('SSE_RATE_LIMIT_TENANT_OPEN', previousEnv.tenantCap);
      restoreEnv('DOTENV_CONFIG_PATH', previousEnv.dotenvConfigPath);
      restoreEnv('NODE_ENV', previousEnv.nodeEnv);
      restoreEnv('REDIS_URL', previousEnv.redisUrl);
      restoreEnv('RLR_ENABLED', previousEnv.rlrEnabled);
      restoreEnv('RLR_LIMIT', previousEnv.rlrLimit);
      restoreEnv('RLR_PREFIX', previousEnv.rlrPrefix);
      restoreEnv('RLR_STRATEGY', previousEnv.rlrStrategy);
      restoreEnv('RLR_TIMEFRAME', previousEnv.rlrTimeFrame);
      restoreEnv('WEB_SERVER_PORT', previousEnv.webServerPort);
    }
  });

  it('keeps example pre-auth buckets fixed across tenant and forwarding-header rotation', () => {
    const socket = { remoteAddress: '198.51.100.20' };
    const first = resolvePreAuthBucketKey({
      socket,
      headers: {
        'x-tenant-id': 'tenant-one',
        'x-tenant': 'tenant-one',
        'x-real-ip': '203.0.113.20',
        'x-forwarded-for': '203.0.113.21',
      },
    });
    const rotated = resolvePreAuthBucketKey({
      socket,
      headers: {
        'x-tenant-id': 'tenant-two',
        'x-tenant': 'tenant-three',
        'x-real-ip': '203.0.113.22',
        'x-forwarded-for': '203.0.113.23, 203.0.113.24',
      },
    });

    expect(first).toBe('ip:198.51.100.20');
    expect(rotated).toBe(first);
    expect(
      resolvePreAuthBucketKey({ socket: { remoteAddress: '198.51.100.21' }, headers: {} }),
    ).not.toBe(first);
  });

  it('counts SSE burst by socket despite rotating headers, while retaining auth and tenant caps', () => {
    const sharedSocket = '198.51.100.30';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = invokeSse(
        makeRequest(sharedSocket, {
          'x-real-ip': `203.0.113.${attempt + 30}`,
          'x-forwarded-for': `203.0.113.${attempt + 40}`,
        }),
      );
      expect(response.statusCode).toBe(401);
      expect(response.body).toContain('authentication_required');
    }

    expect(
      invokeSse(
        makeRequest(sharedSocket, {
          'x-real-ip': '203.0.113.99',
          'x-forwarded-for': '203.0.113.100, 203.0.113.101',
        }),
      ).statusCode,
    ).toBe(429);
    expect(invokeSse(makeRequest('198.51.100.31')).statusCode).toBe(401);

    const token = signAccessToken({
      id: 'limiter-test-user',
      email: 'limiter@example.test',
      tenantId: 'tenant-acme',
    }).token;
    const authorizedHeaders = { cookie: `auth_token=${token}` };

    const mismatchedTenantRequest = makeRequest('198.51.100.35', authorizedHeaders);
    mismatchedTenantRequest.url =
      '/api/stream/ingest?docId=doc-123456&tenantId=tenant-other';
    const mismatchedTenantResponse = invokeSse(mismatchedTenantRequest);
    expect(mismatchedTenantResponse.statusCode).toBe(403);
    expect(mismatchedTenantResponse.body).toContain('tenant_scope_violation');

    const firstStreamRequest = makeRequest('198.51.100.32', authorizedHeaders);
    const firstStreamResponse = invokeSse(firstStreamRequest);
    expect(firstStreamResponse.statusCode).toBe(200);
    expect(firstStreamResponse.headers.get('content-type')).toBe(
      'text/event-stream; charset=utf-8',
    );

    const cappedResponse = invokeSse(makeRequest('198.51.100.33', authorizedHeaders));
    expect(cappedResponse.statusCode).toBe(429);
    expect(cappedResponse.body).toContain('tenant_stream_cap_exceeded');

    firstStreamRequest.emit('close');
    const releasedResponse = invokeSse(makeRequest('198.51.100.34', authorizedHeaders));
    expect(releasedResponse.statusCode).toBe(200);
    releasedResponse.emit('close');
  });
});
