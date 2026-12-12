/**
 * `initialize()` must clear a rejected promise for retry and coalesce
 * concurrent calls while discovery is in flight.
 */
import type * as OpenFgaSdk from '@openfga/sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  failOnce: false,
  listStoresCalls: 0,
  beforeListStores: null as (() => Promise<void>) | null,
}));

vi.mock('@openfga/sdk', async () => {
  const actual = await vi.importActual<typeof OpenFgaSdk>('@openfga/sdk');
  class ConstructableOpenFgaClient {
    async listStores() {
      state.listStoresCalls += 1;
      if (state.beforeListStores) await state.beforeListStores();
      if (state.failOnce) {
        state.failOnce = false;
        throw new Error('transient: OpenFGA cold start');
      }
      return { stores: [{ id: '01ARZ3NDEKTSV4RRFFQ69G5FAV', name: 'gerts.ai' }] };
    }

    async readAuthorizationModels() {
      return { authorization_models: [{ id: '01ARZ3NDEKTSV4RRFFQ69G5FAW' }] };
    }

    async createStore() {
      return { id: '01ARZ3NDEKTSV4RRFFQ69G5FAV' };
    }
  }
  return {
    ...actual,
    OpenFgaClient: ConstructableOpenFgaClient,
  };
});

import { GertsFgaClient } from '../client.js';

beforeEach(() => {
  state.failOnce = false;
  state.listStoresCalls = 0;
  state.beforeListStores = null;
});

describe('GertsFgaClient.initialize retry and concurrency', () => {
  it('clears initPromise after failure so a subsequent call reruns discovery', async () => {
    state.failOnce = true;
    const client = new GertsFgaClient({ apiUrl: 'http://127.0.0.1:8080' });

    await expect(client.initialize()).rejects.toThrow('transient: OpenFGA cold start');
    expect(state.listStoresCalls).toBe(1);

    const resolved = await client.initialize();
    expect(resolved.apiUrl).toBe('http://127.0.0.1:8080');
    expect(resolved.storeId).toBe('01ARZ3NDEKTSV4RRFFQ69G5FAV');
    expect(resolved.authorizationModelId).toBe('01ARZ3NDEKTSV4RRFFQ69G5FAW');
    expect(state.listStoresCalls).toBe(2);
  });

  it('shares one in-flight initialization across concurrent callers', async () => {
    const storesStarted = Promise.withResolvers<void>();
    const releaseStores = Promise.withResolvers<void>();
    state.beforeListStores = async () => {
      storesStarted.resolve();
      await releaseStores.promise;
    };
    const client = new GertsFgaClient({ apiUrl: 'http://127.0.0.1:8080' });

    const firstInitialization = client.initialize();
    await storesStarted.promise;
    const secondInitialization = client.initialize();
    releaseStores.resolve();
    const [first, second] = await Promise.all([firstInitialization, secondInitialization]);

    expect(first).toBe(second);
    expect(state.listStoresCalls).toBe(1);
  });
});
