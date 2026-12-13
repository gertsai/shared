// SPDX-License-Identifier: Apache-2.0
import { spawnSync } from 'node:child_process';
import { devNull } from 'node:os';
import { describe, expect, it } from 'vitest';

// Exercise the public commands, including pnpm argument forwarding and the
// native typia transform. Never connect to a developer's database.
describe('migration CLI preflight', () => {
  it.each([
    ['migrate:status', [], 'POSTGRES_URL is required'],
    ['migrate', ['--target-version=2'], 'POSTGRES_URL is required'],
    ['migrate:down', ['--target-version=2'], 'Usage: migrate'],
    ['migrate', ['--target-version=-1'], '--target-version must be a non-negative decimal integer'],
  ] as const)('checks %s %j before connecting', (script, args, expected) => {
    const result = spawnSync('pnpm', ['run', script, ...args], {
      cwd: new URL('../', import.meta.url),
      encoding: 'utf8',
      env: { ...process.env, POSTGRES_URL: '', DOTENV_CONFIG_PATH: devNull },
      timeout: 25_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`[migrate] failed: ${expected}`);
  });
});
