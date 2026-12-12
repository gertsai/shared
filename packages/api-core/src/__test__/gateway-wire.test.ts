// SPDX-License-Identifier: Apache-2.0
import { createServer } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ServiceBroker } from 'moleculer';
import { parseHttpProblemDetails } from '@gertsai/errors/http';

import packageJson from '../../package.json';
import { APIError } from '../lib/error/APIError.class';
import { ResponseCode } from '../lib/apiResponse/types';
import { createApiService } from '../moleculer/apiGateService.template';

async function reserveLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw new Error('Could not reserve a loopback TCP port');
  }

  const { port } = address;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

describe('canonical API wire over loopback HTTP', () => {
  const broker = new ServiceBroker({ logger: null, transporter: null });
  let port: number;

  beforeAll(async () => {
    port = await reserveLoopbackPort();

    broker.createService({
      name: 'canonical-wire-actions',
      actions: {
        throwConflict() {
          throw new APIError(ResponseCode.CONFLICT, { entityId: 'item-7' }, 'already exists');
        },
        throwValidation() {
          throw new APIError(
            ResponseCode.UNPROCESSABLE_ENTITY,
            { field: 'name' },
            'is invalid',
          );
        },
        throwRedirectStatus() {
          // 302 is not a valid error status for the canonical ProblemDetails wire.
          throw new APIError(ResponseCode.FOUND, undefined, 'redirect status used as an error');
        },
        returnValidationFailure() {
          return {
            code: ResponseCode.UNPROCESSABLE_ENTITY,
            data: { field: 'name' },
            success: false,
            raw: false,
          };
        },
      },
    });

    broker.createService(
      createApiService(
        {
          name: 'canonical-wire-gateway',
          version: 'v1',
          settings: { ip: '127.0.0.1', port },
          useGertsEnvelope: true,
          routes: [
            {
              path: '/api',
              whitelist: ['canonical-wire-actions.*'],
              aliases: {
                'GET /throw/conflict': 'canonical-wire-actions.throwConflict',
                'GET /throw/validation': 'canonical-wire-actions.throwValidation',
                'GET /throw/redirect-status': 'canonical-wire-actions.throwRedirectStatus',
                'GET /return/validation-failure': 'canonical-wire-actions.returnValidationFailure',
              },
            },
          ],
        },
        packageJson,
      ),
    );

    await broker.start();
  });

  afterAll(async () => {
    await broker.stop();
  });

  async function get(path: string): Promise<Response> {
    return fetch(`http://127.0.0.1:${port}/api${path}`);
  }

  it.each([
    ['/throw/conflict', 409, 'urn:gertsai:errors:conflict'],
    ['/throw/validation', 422, 'urn:gertsai:errors:validation'],
  ] as const)('serializes thrown typed APIError at %s as canonical status %i', async (path, status, type) => {
    const response = await get(path);
    const body: unknown = await response.json();

    expect(response.status).toBe(status);
    expect(body).toMatchObject({ status, type });

    if (status === 422) {
      expect(
        parseHttpProblemDetails(body as Parameters<typeof parseHttpProblemDetails>[0]).name,
      ).toBe('ValidationError');
    }
  });

  it('normalizes a thrown 302 APIError to canonical HTTP 500', async () => {
    const response = await get('/throw/redirect-status');
    const body: unknown = await response.json();

    expect(response.status).toBe(500);
    expect(body).toMatchObject({ status: 500, type: 'urn:gertsai:errors:server' });
  });

  it('uses the normalized canonical status for an action-returned failure', async () => {
    const response = await get('/return/validation-failure');
    const body: unknown = await response.json();

    expect(response.status).toBe(422);
    expect(body).toMatchObject({
      status: 422,
      type: 'urn:gertsai:errors:validation',
    });
    expect(
      parseHttpProblemDetails(body as Parameters<typeof parseHttpProblemDetails>[0]).name,
    ).toBe('ValidationError');
  });

  it('enforces a limit-only quota across changed client headers from the same socket peer', async () => {
    const quotaPort = await reserveLoopbackPort();
    const quotaBroker = new ServiceBroker({ logger: null, transporter: null });
    quotaBroker.createService({
      name: 'quota-actions',
      actions: {
        ping() {
          return {
            code: ResponseCode.SUCCESS,
            data: { ok: true },
            success: true,
            raw: false,
          };
        },
      },
    });
    quotaBroker.createService(
      createApiService(
        {
          name: 'quota-gateway',
          version: 'v1',
          settings: {
            ip: '127.0.0.1',
            port: quotaPort,
            rateLimit: { limit: 1 },
          },
          routes: [
            {
              path: '/api',
              whitelist: ['quota-actions.*'],
              aliases: { 'GET /quota': 'quota-actions.ping' },
            },
          ],
        },
        packageJson,
      ),
    );

    await quotaBroker.start();
    try {
      const url = `http://127.0.0.1:${quotaPort}/api/quota`;
      const first = await fetch(url, {
        headers: {
          'x-real-ip': '203.0.113.10',
          'x-forwarded-for': '203.0.113.11',
        },
      });
      const second = await fetch(url, {
        headers: {
          'x-real-ip': '203.0.113.20',
          'x-forwarded-for': '203.0.113.21, 203.0.113.22',
        },
      });

      expect(first.status).toBe(200);
      expect(second.status).toBe(429);
    } finally {
      await quotaBroker.stop();
    }
  });

  it('keeps explicit legacy negotiation on the legacy error wire', async () => {
    const response = await get('/throw/conflict?format=legacy');
    const body: unknown = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({
      success: false,
      code: ResponseCode.CONFLICT,
      http_code: 409,
    });
    expect(body).not.toHaveProperty('status');
  });
});
