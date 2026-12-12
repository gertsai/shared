// SPDX-License-Identifier: Apache-2.0
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createOpenApiPaths } from '@gertsai/api-core/moleculer';
import { createCleanupScope } from '@gertsai/di';
import {
  DEFAULT_SERVER_FIELDS,
  loadPage,
  loadUids,
  SCALAR_WHERE_OPS,
} from '@gertsai/entity-queries';
import { createSubscriberSchemaFragment } from '@gertsai/api-pubsub';

/** Demonstrate consumer-visible behavior using only local, in-memory fixtures. */
export async function runReleasedContractsDemo() {
  const cleanup = runCleanupExample();
  const entityReads = await runEntityReadExample();
  const openapi = runOpenApiExample();
  const pubsub = runPubsubExample();

  return { cleanup, entityReads, openapi, pubsub };
}

export function runCleanupExample() {
  const order = [];
  const scope = createCleanupScope();
  scope.add(() => order.push('close connection'));
  scope.add(() => order.push('unsubscribe listener'));
  scope.close();
  return { closed: scope.closed, order };
}

export async function runEntityReadExample() {
  const records = [
    {
      id: 'doc-1',
      board_id: 'board-1',
      title: 'Release notes',
      entity_status: 'active',
      update_action: 'internal:update',
    },
    {
      id: 'doc-2',
      board_id: 'board-2',
      title: 'Other board',
      entity_status: 'active',
      update_action: 'internal:update',
    },
    {
      id: 'doc-3',
      board_id: 'board-1',
      title: 'Deleted draft',
      entity_status: 'deleted',
      update_action: 'internal:delete',
    },
  ];
  const queryRows = (query) => {
    const matches = records.filter((row) => query.every((constraint) => {
      if (constraint.kind === 'limit') return true;
      if (constraint.kind !== 'where') throw new Error(`Unsupported constraint: ${constraint.kind}`);
      if (constraint.op === '==') return row[constraint.field] === constraint.value;
      if (constraint.op === '!=') return row[constraint.field] !== constraint.value;
      return false;
    }));
    const limit = query.find((constraint) => constraint.kind === 'limit')?.value;
    return limit === undefined ? matches : matches.slice(0, limit);
  };
  const reads = { full: 0, projected: 0 };
  const reader = {
    async getDoc(path, id) {
      return records.find((row) => row.id === id);
    },
    async getDocs(path, query) {
      reads.full++;
      return queryRows(query);
    },
    async getUids(path, query, idField) {
      reads.projected++;
      return queryRows(query).map((row) => row[idField]);
    },
  };
  const policy = {
    allowedOps: SCALAR_WHERE_OPS,
    allowedFields: new Set(['board_id']),
    pinnedFields: { board_id: 'board-1' },
    maxLimit: 25,
  };
  const guard = ({ path }) => {
    if (path !== 'documents') throw new Error(`Unexpected read path: ${path}`);
  };
  const common = {
    reader,
    path: 'documents',
    policy,
    guard,
    strip: DEFAULT_SERVER_FIELDS,
  };

  const page = await loadPage(common);
  const uids = await loadUids(common);

  return { page, uids, reads };
}

export function runOpenApiExample() {
  const paths = createOpenApiPaths([
    {
      path: 'v1.documents.getById',
      rest: 'GET /:id',
      options: {
        openapi: {
          enabled: true,
          path: '/api/v1/documents/{id}',
          summary: 'Get a document',
          responses: { '200': { description: 'Document returned' } },
        },
      },
    },
    {
      path: 'v1.documents.internalHealth',
      rest: 'GET /health',
      options: {},
    },
  ]);
  return paths;
}

export function runPubsubExample() {
  const fragment = createSubscriberSchemaFragment({
    topicName: 'contracts-topic',
    options: {
      name: 'contracts-worker',
      options: { flowControl: { maxMessages: 5, maxBytes: 65_536 } },
      handler: ({ message }) => message.ack(),
    },
  });
  return { name: fragment.subscriptionName, flowControl: fragment.subscriptionOptions.flowControl };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runReleasedContractsDemo();
  console.log(JSON.stringify(result, null, 2));
}
