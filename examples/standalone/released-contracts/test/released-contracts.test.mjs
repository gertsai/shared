// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  runCleanupExample,
  runEntityReadExample,
  runOpenApiExample,
  runPubsubExample,
} from '../src/demo.mjs';

test('DI cleanup scope closes callbacks in reverse registration order', () => {
  assert.deepEqual(runCleanupExample(), {
    closed: true,
    order: ['unsubscribe listener', 'close connection'],
  });
});

test('entity query reads enforce board scope, lifecycle, and server-field projection', async () => {
  const { page, uids, reads } = await runEntityReadExample();
  assert.deepEqual(reads, { full: 1, projected: 1 });

  assert.deepEqual(uids, ['doc-1']);
  assert.deepEqual(page, [{
    id: 'doc-1',
    board_id: 'board-1',
    title: 'Release notes',
    entity_status: 'active',
  }]);
  assert.equal(Object.hasOwn(page[0], 'update_action'), false);
});

test('OpenAPI projection publishes only the explicitly supplied public path', () => {
  const paths = runOpenApiExample();

  assert.deepEqual(Object.keys(paths), ['/api/v1/documents/{id}']);
  assert.equal(paths['/api/v1/documents/{id}'].get.operationId, 'v1.documents.getById');
  assert.equal(paths['/api/v1/documents/{id}'].get.parameters[0].name, 'id');
});

test('Pub/Sub registration retains the subscription name and both flow limits', () => {
  assert.deepEqual(runPubsubExample(), {
    name: 'contracts-worker',
    flowControl: { maxMessages: 5, maxBytes: 65_536 },
  });
});
