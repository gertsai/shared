/**
 * Consumer-level API token authentication against a loopback OpenFGA fixture.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GertsFgaClient } from '../client.js';
import { startAuthHttpFixture, type AuthHttpFixture } from './auth-http-fixture.js';

let fixture: AuthHttpFixture;

beforeAll(async () => {
  fixture = await startAuthHttpFixture();
});

beforeEach(() => {
  fixture.resetRequests();
});

afterAll(async () => {
  await fixture.close();
});

describe('GertsFgaClient API token authentication', () => {
  it('discovers the store with an API token when storeId is omitted', async () => {
    const client = new GertsFgaClient({
      apiUrl: fixture.apiUrl,
      apiToken: fixture.expectedApiToken,
    });

    await expect(client.check({
      userId: 'alice',
      relation: 'viewer',
      resourceType: 'document',
      resourceId: 'report',
    })).resolves.toEqual({ allowed: true });

    expect(fixture.requests).toContainEqual({
      method: 'GET',
      path: '/stores',
      authorization: `Bearer ${fixture.expectedApiToken}`,
    });
    expect(fixture.requests).toContainEqual({
      method: 'POST',
      path: `/stores/${fixture.storeId}/check`,
      authorization: `Bearer ${fixture.expectedApiToken}`,
    });
  });

  it('allows a real check when the expected API token is sent', async () => {
    const client = new GertsFgaClient({
      apiUrl: fixture.apiUrl,
      storeId: fixture.storeId,
      apiToken: fixture.expectedApiToken,
    });

    await expect(client.check({
      userId: 'alice',
      relation: 'viewer',
      resourceType: 'document',
      resourceId: 'report',
    })).resolves.toEqual({ allowed: true });
  });

  it.each([
    ['omitted', undefined],
    ['incorrect', 'wrong-fixture-token'],
  ] as const)('rejects an %s token on a consumer check', async (_description, apiToken) => {
    const client = new GertsFgaClient({
      apiUrl: fixture.apiUrl,
      storeId: fixture.storeId,
      authorizationModelId: fixture.modelId,
      ...(apiToken !== undefined && { apiToken }),
    });

    await expect(client.check({
      userId: 'alice',
      relation: 'viewer',
      resourceType: 'document',
      resourceId: 'report',
    })).rejects.toMatchObject({ statusCode: 401 });

    if (apiToken === undefined) {
      expect(fixture.requests).toContainEqual({
        method: 'POST',
        path: `/stores/${fixture.storeId}/check`,
        authorization: undefined,
      });
    }
  });
});
