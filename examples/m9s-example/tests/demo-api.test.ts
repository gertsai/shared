// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { runApiDemo } from '../scripts/demo-api';

describe('runApiDemo', () => {
  it('returns JSON-safe NATS, OpenAPI, and Pub/Sub helper results', () => {
    const result = runApiDemo();

    const serialized = JSON.stringify(result);
    expect(serialized).toBeDefined();
    expect(JSON.parse(serialized ?? 'null')).toEqual(result);
    expect(result.servers).toEqual(['nats://demo-nats:4222']);
    expect(result.paths['/api/v1/demo/events']?.post).toMatchObject({
      operationId: 'demo.events.publish',
      summary: 'Publish a demo event',
      responses: { '202': { description: 'Event accepted' } },
    });
    expect(result.flowControl).toEqual({ maxMessages: 12, maxBytes: 65_536 });
  });
});
