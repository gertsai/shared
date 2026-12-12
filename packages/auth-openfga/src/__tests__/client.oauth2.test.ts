/**
 * Consumer-level OAuth2 client-credentials authentication against the
 * loopback OpenFGA and token-endpoint fixture.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  GertsFgaClient,
  getFgaClient,
  resetFgaClient,
} from '../index.js';
import type { FgaOAuth2Config } from '../types.js';
import { startAuthHttpFixture, type AuthHttpFixture } from './auth-http-fixture.js';

let fixture: AuthHttpFixture;

beforeAll(async () => {
  fixture = await startAuthHttpFixture();
});

beforeEach(() => {
  resetFgaClient();
  fixture.resetRequests();
});

afterAll(async () => {
  resetFgaClient();
  await fixture.close();
});

function oauthConfig(overrides: Partial<FgaOAuth2Config> = {}): FgaOAuth2Config {
  return {
    clientId: fixture.expectedClientId,
    clientSecret: fixture.expectedClientSecret,
    issuer: fixture.issuer,
    audience: fixture.expectedAudience,
    ...overrides,
  };
}

describe('GertsFgaClient OAuth2 authentication', () => {
  it('discovers the store using its OAuth token when storeId is omitted', async () => {
    const client = new GertsFgaClient({
      apiUrl: fixture.apiUrl,
      oauth2: oauthConfig(),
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
      authorization: 'Bearer fixture-access-token',
    });
    expect(fixture.requests).toContainEqual({
      method: 'POST',
      path: `/stores/${fixture.storeId}/check`,
      authorization: 'Bearer fixture-access-token',
    });
  });

  it('obtains an access token and allows a real check', async () => {
    const client = new GertsFgaClient({
      apiUrl: fixture.apiUrl,
      storeId: fixture.storeId,
      oauth2: oauthConfig(),
    });

    await expect(client.check({
      userId: 'alice',
      relation: 'viewer',
      resourceType: 'document',
      resourceId: 'report',
    })).resolves.toEqual({ allowed: true });
  });

  it('fails a consumer check when client credentials are rejected by the token endpoint', async () => {
    const client = new GertsFgaClient({
      apiUrl: fixture.apiUrl,
      storeId: fixture.storeId,
      oauth2: oauthConfig({ clientSecret: 'incorrect-fixture-secret' }),
    });

    await expect(client.check({
      userId: 'alice',
      relation: 'viewer',
      resourceType: 'document',
      resourceId: 'report',
    })).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects simultaneous API-token and OAuth2 configuration', () => {
    expect(() => new GertsFgaClient({
      apiUrl: fixture.apiUrl,
      apiToken: fixture.expectedApiToken,
      oauth2: oauthConfig(),
    })).toThrow('FgaClientConfig: apiToken and oauth2 are mutually exclusive');
  });

  it('keeps cache reuse and credential-scope isolation', () => {
    const base = { apiUrl: fixture.apiUrl, storeId: fixture.storeId };
    const sameConfig = {
      ...base,
      oauth2: oauthConfig(),
    };
    const first = getFgaClient(sameConfig);
    expect(getFgaClient(sameConfig)).toBe(first);

    const changedSecret = getFgaClient({
      ...base,
      oauth2: oauthConfig({ clientSecret: 'different-fixture-secret' }),
    });
    const apiTokenClient = getFgaClient({
      ...base,
      apiToken: fixture.expectedApiToken,
    });
    const anonymousClient = getFgaClient(base);

    expect(changedSecret).not.toBe(first);
    expect(apiTokenClient).not.toBe(first);
    expect(anonymousClient).not.toBe(first);
  });
});
