// SPDX-License-Identifier: Apache-2.0
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __resetConfigForTests } from '../config';
import { createMoleculerConfig } from '../moleculer/moleculerConfig.template';

const setTransportConfig = (values: Record<string, string>): void => {
  vi.stubEnv('TRANSPORT_TYPE', 'Nats');
  vi.stubEnv('TRANSPORT_NATS_URL', 'nats://127.0.0.1:4222');
  vi.stubEnv('TRANSPORT_NATS_USERNAME', '');
  vi.stubEnv('TRANSPORT_NATS_PASSWORD', '');
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
  __resetConfigForTests();
};

describe('createMoleculerConfig NATS transport', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    __resetConfigForTests();
  });

  it('uses server addresses for assigned credentials, not Moleculer v2 URL parsing', () => {
    setTransportConfig({
      TRANSPORT_NATS_URL:
        'nats://embedded-user:embedded-password@nats.example.test:4222',
      TRANSPORT_NATS_USERNAME: 'configured-user',
      TRANSPORT_NATS_PASSWORD: 'configured-password',
    });

    expect(createMoleculerConfig().transporter).toEqual({
      type: 'Nats',
      options: {
        servers: ['nats.example.test:4222'],
        user: 'configured-user',
        pass: 'configured-password',
      },
    });
  });

  it('keeps URL-only configuration, including credentials embedded in the URL', () => {
    const url = 'nats://url-user:url-password@nats.example.test:4222';
    setTransportConfig({ TRANSPORT_NATS_URL: url });

    expect(createMoleculerConfig().transporter).toEqual({
      type: 'Nats',
      options: { url, user: '', pass: '' },
    });
  });
  it('recognizes lowercase configured NATS transport', () => {
    const url = 'nats://url-user:url-password@nats.example.test:4222';
    setTransportConfig({
      TRANSPORT_TYPE: 'nats',
      TRANSPORT_NATS_URL: url,
    });

    expect(createMoleculerConfig().transporter).toEqual({
      type: 'nats',
      options: { url, user: '', pass: '' },
    });
  });

  it('leaves URL-only percent-encoded credentials untouched', () => {
    const url = 'nats://url-user:pass%word@nats.example.test:4222';
    setTransportConfig({ TRANSPORT_NATS_URL: url });

    expect(createMoleculerConfig().transporter).toEqual({
      type: 'Nats',
      options: { url, user: '', pass: '' },
    });
  });

  it('preserves comma-separated URL addresses, including IPv6, without separate credentials', () => {
    const url = 'nats://first.example.test:4222,nats://[::1]:4223';
    setTransportConfig({ TRANSPORT_NATS_URL: url });

    expect(createMoleculerConfig().transporter).toEqual({
      type: 'Nats',
      options: { url, user: '', pass: '' },
    });
  });

  it('normalizes caller URLs once and preserves every server, including IPv6', () => {
    setTransportConfig({
      TRANSPORT_NATS_USERNAME: 'configured-user',
      TRANSPORT_NATS_PASSWORD: 'configured-password',
    });

    expect(
      createMoleculerConfig({
        transporter: {
          type: 'Nats',
          options: {
            url: 'nats://url-user:url-password@first.example.test:4222,nats://[::1]:4223',
          },
        },
      }).transporter,
    ).toEqual({
      type: 'Nats',
      options: {
        servers: ['first.example.test:4222', '[::1]:4223'],
        user: 'configured-user',
        pass: 'configured-password',
      },
    });
  });

  it('keeps caller credentials when normalizing a caller URL', () => {
    setTransportConfig({ TRANSPORT_NATS_URL: 'nats://default.example.test:4222' });

    expect(
      createMoleculerConfig({
        transporter: {
          type: 'Nats',
          options: {
            url: 'nats://embedded-user:embedded-password@caller.example.test:4222',
            user: 'override-user',
            pass: 'override-password',
          },
        },
      }).transporter,
    ).toEqual({
      type: 'Nats',
      options: {
        servers: ['caller.example.test:4222'],
        user: 'override-user',
        pass: 'override-password',
      },
    });
  });

  it('lets explicit caller servers replace the merged URL and configured servers', () => {
    setTransportConfig({ TRANSPORT_NATS_URL: 'nats://default.example.test:4222' });
    expect(
      createMoleculerConfig({
        transporter: {
          type: 'Nats',
          options: {
            url: 'nats://leftover.example.test:4222',
            servers: ['caller.example.test:4223'],
          },
        },
      }).transporter,
    ).toEqual({
      type: 'Nats',
      options: { servers: ['caller.example.test:4223'], user: '', pass: '' },
    });

    setTransportConfig({
      TRANSPORT_NATS_USERNAME: 'configured-user',
      TRANSPORT_NATS_PASSWORD: 'configured-password',
    });
    expect(
      createMoleculerConfig({
        transporter: {
          type: 'Nats',
          options: { servers: ['caller-a.example.test:4223', 'caller-b.example.test:4224'] },
        },
      }).transporter,
    ).toEqual({
      type: 'Nats',
      options: {
        servers: ['caller-a.example.test:4223', 'caller-b.example.test:4224'],
        user: 'configured-user',
        pass: 'configured-password',
      },
    });
  });

  it('preserves URL credentials when only one separate credential is configured', () => {
    setTransportConfig({
      TRANSPORT_NATS_URL: 'nats://url-user:url-password@nats.example.test:4222',
      TRANSPORT_NATS_USERNAME: 'configured-user',
    });
    expect(createMoleculerConfig().transporter).toEqual({
      type: 'Nats',
      options: {
        servers: ['nats.example.test:4222'],
        user: 'configured-user',
        pass: 'url-password',
      },
    });

    setTransportConfig({
      TRANSPORT_NATS_URL: 'nats://url-user:url-password@nats.example.test:4222',
      TRANSPORT_NATS_PASSWORD: 'configured-password',
    });
    expect(createMoleculerConfig().transporter).toEqual({
      type: 'Nats',
      options: {
        servers: ['nats.example.test:4222'],
        user: 'url-user',
        pass: 'configured-password',
      },
    });
  });

  it('recognizes lowercase NATS overrides without inheriting Redis connection defaults', () => {
    setTransportConfig({
      TRANSPORT_TYPE: 'Redis',
      TRANSPORT_NATS_URL:
        'nats://embedded-user:embedded-password@nats.example.test:4222',
      TRANSPORT_NATS_USERNAME: 'configured-user',
      TRANSPORT_NATS_PASSWORD: 'configured-password',
    });

    expect(createMoleculerConfig({ transporter: { type: 'nats' } }).transporter).toEqual({
      type: 'nats',
      options: {
        servers: ['nats.example.test:4222'],
        user: 'configured-user',
        pass: 'configured-password',
      },
    });
  });

  it('supports a NATS override over Local transport without supplied options', () => {
    setTransportConfig({
      TRANSPORT_TYPE: 'Local',
      TRANSPORT_NATS_URL: 'nats://url-user:url-password@nats.example.test:4222',
      TRANSPORT_NATS_USERNAME: 'configured-user',
    });

    expect(createMoleculerConfig({ transporter: { type: 'NATS' } }).transporter).toEqual({
      type: 'NATS',
      options: {
        servers: ['nats.example.test:4222'],
        user: 'configured-user',
        pass: 'url-password',
      },
    });
  });

  it('leaves string transporter overrides untouched', () => {
    setTransportConfig({
      TRANSPORT_NATS_USERNAME: 'configured-user',
      TRANSPORT_NATS_PASSWORD: 'configured-password',
    });

    expect(createMoleculerConfig({ transporter: 'NATS' }).transporter).toBe('NATS');
  });

  it('rejects a password without a username', () => {
    setTransportConfig({
      TRANSPORT_NATS_URL: 'nats://nats.example.test:4222',
      TRANSPORT_NATS_PASSWORD: 'private-password',
    });

    expect(() => createMoleculerConfig()).toThrow('NATS password requires a username');
  });

  it('does not expose malformed URL text in errors', () => {
    const privateValue = 'not-a-valid-nats-url-with-private-text';
    setTransportConfig({
      TRANSPORT_NATS_URL: privateValue,
      TRANSPORT_NATS_USERNAME: 'configured-user',
    });

    try {
      createMoleculerConfig();
      throw new Error('Expected invalid NATS URL to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('Invalid NATS server URL');
      expect((error as Error).message).not.toContain(privateValue);
    }
  });

  it('leaves Local and Redis transport configuration unchanged', () => {
    setTransportConfig({ TRANSPORT_TYPE: 'Local' });
    expect(createMoleculerConfig().transporter).toBeNull();

    setTransportConfig({ TRANSPORT_TYPE: 'Redis' });
    expect(createMoleculerConfig().transporter).toEqual({
      type: 'Redis',
      options: { host: 'localhost', port: 6379 },
    });
  });
});
