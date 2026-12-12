// SPDX-License-Identifier: Apache-2.0
/**
 * A self-contained example of replacing a row query with an ID-only projection.
 * The application function is identical for both readers; only the capable
 * reader's optional `getUids` method avoids materializing complete rows.
 */
import { describe, expect, it } from 'vitest';
import type { RowReader, UidReader } from '@gertsai/entity-queries';
import { loadUids } from '@gertsai/entity-queries';
import { orderBy, whereField } from '@gertsai/query-dsl';
import type { StorageMetadata } from '@gertsai/storage-core';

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

/** This is the application-level query, shared by both reader implementations. */
function visibleCardUids(reader: RowReader & Partial<UidReader>): Promise<string[]> {
  return loadUids({
    reader,
    path: 'cards',
    idField: 'uid',
    constraints: [
      whereField<Meta, string>('board_id', '==', 'board-1'),
      orderBy<Meta, 'created_at'>('created_at', 'asc'),
    ],
    // This scope is server-owned; a caller cannot widen the project boundary.
    // The limit is applied after sorting and before non-string IDs are dropped.
    policy: {
      allowedFields: new Set(['board_id', 'created_at']),
      pinnedFields: { project_id: 'project-7' },
      maxLimit: 3,
    },
  });
}

interface QueryConstraintShape {
  readonly kind?: unknown;
  readonly field?: unknown;
  readonly op?: unknown;
  readonly value?: unknown;
  readonly direction?: unknown;
}

function narrowConstraint(value: unknown): QueryConstraintShape | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value;
}

function isQuery(value: unknown): value is ReadonlyArray<unknown> {
  return Array.isArray(value);
}

function matches(query: ReadonlyArray<unknown>, card: Card): boolean {
  return query.every((value) => {
    const constraint = narrowConstraint(value);
    if (constraint?.kind !== 'where') return true;

    if (constraint.field === 'board_id') {
      return constraint.op === '==' && card.board_id === constraint.value;
    }
    if (constraint.field === 'project_id') {
      return constraint.op === '==' && card.project_id === constraint.value;
    }
    if (constraint.field === 'entity_status') {
      return constraint.op === '!=' && card.entity_status !== constraint.value;
    }
    throw new Error(`Unexpected where field: ${String(constraint.field)}`);
  });
}

function orderedCards(query: ReadonlyArray<unknown>): Card[] {
  const filtered = cards.filter((card) => matches(query, card));
  const sort = query.map(narrowConstraint).find((constraint) => constraint?.kind === 'orderBy');
  if (sort?.field === 'created_at') {
    filtered.sort((left, right) => {
      const delta = left.created_at - right.created_at;
      return sort.direction === 'desc' ? -delta : delta;
    });
  }

  const limitConstraint = query.map(narrowConstraint).find(
    (constraint) => constraint?.kind === 'limit',
  );
  if (limitConstraint === undefined) return filtered;
  if (typeof limitConstraint.value !== 'number') {
    throw new Error('Expected numeric limit constraint');
  }
  return filtered.slice(0, limitConstraint.value);
}

function makeReaders() {
  let fullRowsFetched = 0;
  let idsProjected = 0;
  const fullReader: RowReader = {
    async getDoc() { return undefined; },
    async getDocs(_path, query) {
      fullRowsFetched += 1;
      return orderedCards(isQuery(query) ? query : []);
    },
  };
  const uidReader: RowReader & UidReader = {
    async getDoc() { return undefined; },
    async getDocs() {
      throw new Error('UID projection must not fetch full rows');
    },
    async getUids(_path, query, idField) {
      idsProjected += 1;
      if (!isQuery(query)) throw new Error('Expected an array of query constraints');
      return orderedCards(query)
        .map((card) => (idField === 'uid' ? card.uid : undefined))
        .filter((uid): uid is string => typeof uid === 'string');
    },
  };
  return {
    fullReader,
    uidReader,
    reads: () => ({ fullRowsFetched, idsProjected }),
  };
}

describe('UID projection example', () => {
  it('keeps visible IDs and order while the capable reader projects IDs only', async () => {
    const readers = makeReaders();

    const fullReaderUids = await visibleCardUids(readers.fullReader);
    const projectedUids = await visibleCardUids(readers.uidReader);

    expect(fullReaderUids).toEqual(['first', 'middle']);
    expect(projectedUids).toEqual(fullReaderUids);
    expect(readers.reads()).toEqual({ fullRowsFetched: 1, idsProjected: 1 });
  });
});
