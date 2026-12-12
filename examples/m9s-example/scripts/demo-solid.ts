// SPDX-License-Identifier: Apache-2.0
import { EventEmitter } from 'node:events';
import { createCleanupScope } from '@gertsai/di';
import type { RowReader, UidReader } from '@gertsai/entity-queries';
import { loadUids } from '@gertsai/entity-queries';
import { orderBy, whereField } from '@gertsai/query-dsl';
import type { StorageMetadata } from '@gertsai/storage-core';

import {
  IngestDocumentUseCase,
  type IngestDocumentProgressEvent,
} from '../src/application/IngestDocumentUseCase';
import type { Document } from '../src/domain/document';
import type { IDocumentStore } from '../src/domain/ports/IDocumentStore';
import { AllowAllPermissionGate } from '../src/infrastructure/allow-all-permission.gate';
import { MemoryVectorStore } from '../src/infrastructure/memory-vector.store';
import { MockEmbedder } from '../src/infrastructure/mock-embedder';

type Meta = StorageMetadata;
type Card = {
  readonly uid: string | number;
  readonly board_id: string;
  readonly project_id: string;
  readonly entity_status: 'live' | 'deleted';
  readonly title: string;
  readonly created_at: number;
};

const cards: readonly Card[] = [
  { uid: 'last', board_id: 'board-1', project_id: 'project-7', entity_status: 'live', title: 'Later card', created_at: 40 },
  { uid: 17, board_id: 'board-1', project_id: 'project-7', entity_status: 'live', title: 'Numeric UID', created_at: 30 },
  { uid: 'middle', board_id: 'board-1', project_id: 'project-7', entity_status: 'live', title: 'Middle card', created_at: 20 },
  { uid: 'first', board_id: 'board-1', project_id: 'project-7', entity_status: 'live', title: 'First card', created_at: 10 },
  { uid: 'other-project', board_id: 'board-1', project_id: 'project-8', entity_status: 'live', title: 'Private card', created_at: 5 },
  { uid: 'deleted', board_id: 'board-1', project_id: 'project-7', entity_status: 'deleted', title: 'Archived card', created_at: 15 },
  { uid: 'other-board', board_id: 'board-2', project_id: 'project-7', entity_status: 'live', title: 'Other board card', created_at: 1 },
];

interface QueryConstraintShape {
  readonly kind?: unknown;
  readonly field?: unknown;
  readonly op?: unknown;
  readonly value?: unknown;
  readonly direction?: unknown;
}

function narrowConstraint(value: unknown): QueryConstraintShape | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  return value;
}

function isQuery(value: unknown): value is ReadonlyArray<unknown> {
  return Array.isArray(value);
}

function orderedCards(query: ReadonlyArray<unknown>): Card[] {
  const filtered = cards.filter((card) => query.every((value) => {
    const constraint = narrowConstraint(value);
    if (constraint?.kind !== 'where') return true;
    if (constraint.field === 'board_id') return constraint.op === '==' && card.board_id === constraint.value;
    if (constraint.field === 'project_id') return constraint.op === '==' && card.project_id === constraint.value;
    if (constraint.field === 'entity_status') return constraint.op === '!=' && card.entity_status !== constraint.value;
    throw new Error(`Unexpected where field: ${String(constraint.field)}`);
  }));
  const sort = query.map(narrowConstraint).find((constraint) => constraint?.kind === 'orderBy');
  if (sort?.field === 'created_at') {
    filtered.sort((left, right) => {
      const delta = left.created_at - right.created_at;
      return sort.direction === 'desc' ? -delta : delta;
    });
  }
  const limit = query.map(narrowConstraint).find((constraint) => constraint?.kind === 'limit');
  if (limit === undefined || typeof limit.value !== 'number') return filtered;
  return filtered.slice(0, limit.value);
}

function makeReaders() {
  let fullRowsFetched = 0;
  let idsProjected = 0;
  const fullReader: RowReader = {
    async getDoc() { return undefined; },
    async getDocs(_path, query) {
      fullRowsFetched += 1;
      if (!isQuery(query)) throw new Error('Expected query constraints');
      return orderedCards(query);
    },
  };
  const projectedReader: RowReader & UidReader = {
    async getDoc() { return undefined; },
    async getDocs() { throw new Error('Projected read must not fetch full rows'); },
    async getUids(_path, query, idField) {
      idsProjected += 1;
      if (!isQuery(query)) throw new Error('Expected query constraints');
      return orderedCards(query)
        .map((card) => idField === 'uid' ? card.uid : undefined)
        .filter((uid): uid is string => typeof uid === 'string');
    },
  };
  return { fullReader, projectedReader, reads: () => ({ fullRowsFetched, idsProjected }) };
}

async function runScopedUidReads(): Promise<{ readonly ids: string[]; readonly fullReadIds: string[]; readonly fullRowsFetched: number; readonly idsProjected: number }> {
  const readers = makeReaders();
  const query = {
    path: 'cards',
    idField: 'uid',
    constraints: [
      whereField<Meta, string>('board_id', '==', 'board-1'),
      orderBy<Meta, 'created_at'>('created_at', 'asc'),
    ],
    policy: {
      allowedFields: new Set(['board_id', 'created_at']),
      pinnedFields: { project_id: 'project-7' },
      maxLimit: 3,
    },
  } as const;
  const fullReadIds = await loadUids({ ...query, reader: readers.fullReader });
  const ids = await loadUids({ ...query, reader: readers.projectedReader });
  const reads = readers.reads();
  return { ids, fullReadIds, ...reads };
}

export interface SolidDemoResult {
  readonly progress: string[];
  readonly ids: string[];
  readonly fullReadIds: string[];
  readonly fullReadCalls: number;
  readonly projectionCalls: number;
  readonly closed: boolean;
  readonly listenerCalls: number;
  readonly lateListenerCalls: number;
  readonly cleanupOrder: string[];
  readonly savedDocumentIds: string[];
  readonly storedChunkCount: number;
  readonly resultChunkCount: number;
}

/** Runs the offline ingestion, listener ownership, and scoped ID-read examples. */
export async function runSolidDemo(): Promise<SolidDemoResult> {
  const savedDocuments = new Map<string, Document>();
  const docStore: IDocumentStore = {
    async save(document) { savedDocuments.set(document.id, document); },
    async findById(id) { return savedDocuments.get(id) ?? null; },
  };
  const chunkStore = new MemoryVectorStore();
  const useCase = new IngestDocumentUseCase({
    docStore,
    chunkStore,
    embedder: new MockEmbedder(2),
    gate: new AllowAllPermissionGate({ warn: () => undefined }),
  });
  const progressEvents: IngestDocumentProgressEvent[] = [];
  const result = await useCase.execute(
    { userId: 'demo-user', docId: 'demo-doc', text: 'First sentence. Second sentence.' },
    (event) => progressEvents.push(event),
  );
  const progress = progressEvents.map((event) => event.stage === 'embedding'
    ? 'embedding'
    : `persisted:${event.chunkCount}`);

  const scope = createCleanupScope();
  const emitter = new EventEmitter();
  const cleanupOrder: string[] = [];
  let listenerCalls = 0;
  let lateListenerCalls = 0;
  const listener = () => { listenerCalls += 1; };
  emitter.on('change', listener);
  scope.add(() => {
    emitter.off('change', listener);
    cleanupOrder.push('initial-listener');
  });
  emitter.emit('change');
  scope.add(() => cleanupOrder.push('second-cleanup'));
  scope.close();
  const lateListener = () => { lateListenerCalls += 1; };
  emitter.on('change', lateListener);
  scope.add(() => {
    emitter.off('change', lateListener);
    cleanupOrder.push('late-listener');
  });
  emitter.emit('change');

  const uidReads = await runScopedUidReads();
  return {
    progress,
    ids: uidReads.ids,
    fullReadIds: uidReads.fullReadIds,
    fullReadCalls: uidReads.fullRowsFetched,
    projectionCalls: uidReads.idsProjected,
    closed: scope.closed,
    listenerCalls,
    lateListenerCalls,
    cleanupOrder,
    savedDocumentIds: [...savedDocuments.keys()],
    storedChunkCount: chunkStore.size(),
    resultChunkCount: result.chunkCount,
  };
}
