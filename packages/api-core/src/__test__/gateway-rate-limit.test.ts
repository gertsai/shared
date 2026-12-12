import { describe, expect, it } from 'vitest';
import type { ServiceSchema } from 'moleculer';
import type { ApiSettingsSchema, IncomingRequest } from 'moleculer-web';

import pjson from '../../package.json';
import { createApiService } from '../moleculer/apiGateService.template';

type RateLimitOptions = NonNullable<ApiSettingsSchema['rateLimit']>;
function getRateLimitKey(
  gateway: ServiceSchema<ApiSettingsSchema>,
): NonNullable<RateLimitOptions['key']> {
  const key = gateway.settings?.rateLimit?.key;
  if (typeof key !== 'function') {
    throw new Error('Expected API gateway rate-limit key to be configured');
  }
  return key;
}

describe('default API gateway rate-limit key', () => {
  const gateway = createApiService({ name: 'rate-limit-test', version: 'v1' }, pjson);
  const key = getRateLimitKey(gateway);
  const request = (
    socket: { remoteAddress: string },
    headers: Record<string, string | string[] | undefined>,
  ) => ({ socket, headers }) as IncomingRequest;

  it('keeps a socket peer in the same bucket when clients rotate trusted-looking headers', () => {
    const socket = { remoteAddress: '198.51.100.10' };
    const first = key(request(socket, {
      'x-real-ip': '203.0.113.1',
      'x-forwarded-for': '203.0.113.2, 203.0.113.3',
    }));
    const rotated = key(request(socket, {
      'x-real-ip': '203.0.113.4',
      'x-forwarded-for': '203.0.113.5, 203.0.113.6',
    }));

    expect(first).toBe('198.51.100.10');
    expect(rotated).toBe(first);
  });

  it('uses a distinct bucket for a different socket peer', () => {
    expect(
      key(request(
        { remoteAddress: '198.51.100.11' },
        {
          'x-real-ip': '203.0.113.1',
          'x-forwarded-for': '203.0.113.2',
        },
      )),
    ).toBe('198.51.100.11');
  });

  it('keeps default limits and headers when only the key is overridden', () => {
    const keyOverride = () => 'trusted-ingress:client-99';
    const gatewayWithKey = createApiService({
      name: 'rate-limit-key-only-test',
      version: 'v1',
      settings: { rateLimit: { key: keyOverride } },
    }, pjson);
    const rateLimit = gatewayWithKey.settings?.rateLimit;

    expect(rateLimit?.key).toBe(keyOverride);
    expect(rateLimit?.window).toBe(60_000);
    expect(rateLimit?.limit).toBe(30);
    expect(rateLimit?.headers).toBe(true);
  });

  it('keeps the default key, window, and headers when only the limit is overridden', () => {
    const gatewayWithLimit = createApiService({
      name: 'rate-limit-limit-only-test',
      version: 'v1',
      settings: { rateLimit: { limit: 7 } },
    }, pjson);
    const rateLimit = gatewayWithLimit.settings?.rateLimit;
    const retainedKey = getRateLimitKey(gatewayWithLimit);

    expect(rateLimit?.limit).toBe(7);
    expect(rateLimit?.window).toBe(60_000);
    expect(rateLimit?.headers).toBe(true);
    expect(retainedKey(request(
      { remoteAddress: '198.51.100.12' },
      { 'x-forwarded-for': '203.0.113.20' },
    ))).toBe('198.51.100.12');
  });

  it('preserves explicit null to disable the built-in gateway limiter', () => {
    const gatewayWithoutLimit = createApiService({
      name: 'rate-limit-disabled-test',
      version: 'v1',
      settings: { rateLimit: null },
    }, pjson);

    expect(gatewayWithoutLimit.settings?.rateLimit).toBeNull();
  });

  it('preserves an explicit consumer key override for trusted-ingress setups', () => {
    const gatewayWithOverride = createApiService(
      {
        name: 'rate-limit-override-test',
        version: 'v1',
        settings: {
          rateLimit: {
            key: () => 'trusted-ingress:client-42',
          },
        },
      },
      pjson,
    );
    const overrideKey = getRateLimitKey(gatewayWithOverride);

    expect(
      overrideKey(request(
        { remoteAddress: '198.51.100.10' },
        { 'x-forwarded-for': '203.0.113.1' },
      )),
    ).toBe('trusted-ingress:client-42');
  });
});
