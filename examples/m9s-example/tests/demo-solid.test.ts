// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { runSolidDemo } from '../scripts/demo-solid';

describe('SOLID capability demo', () => {
  it('reports observed ingest progress, listener cleanup, and scoped UID reads', async () => {
    const result = await runSolidDemo();

    expect(result.progress).toEqual(['embedding', 'persisted:2']);
    expect(result.savedDocumentIds).toEqual(['demo-doc']);
    expect(result.storedChunkCount).toBe(result.resultChunkCount);
    expect(result.resultChunkCount).toBe(2);

    expect(result.closed).toBe(true);
    expect(result.listenerCalls).toBe(1);
    expect(result.lateListenerCalls).toBe(0);
    expect(result.cleanupOrder).toEqual([
      'second-cleanup',
      'initial-listener',
      'late-listener',
    ]);

    expect(result.ids).toEqual(['first', 'middle']);
    expect(result.fullReadIds).toEqual(result.ids);
    expect(result.fullReadCalls).toBe(1);
    expect(result.projectionCalls).toBe(1);
  });
});
