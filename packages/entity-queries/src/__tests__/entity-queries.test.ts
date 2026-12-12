// SPDX-License-Identifier: Apache-2.0
/**
 * Coverage for the validated read-path: lifecycle filtering, safe-query
 * policy, strip projection, guard denial, and the load* choke points.
 */
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { InMemoryStorageProvider } from '@gertsai/entity-storage';
import { whereField, orderBy, limit } from '@gertsai/query-dsl';
import type { StorageMetadata } from '@gertsai/storage-core';
import type { RowReader, UidReader } from '../index';

import {
  DEFAULT_SERVER_FIELDS,
  SCALAR_WHERE_OPS,
  getLive,
  isLive,
  listLive,
  liveConstraint,
  loadCount,
  loadOne,
  loadPage,
  loadUids,
  sanitizeConstraints,
  stripFields,
  stripRows,
} from '../index';
type Meta = StorageMetadata;

function makeReader(rows: Record<string, unknown>[]) {
  const getDocsCalls: unknown[] = [];
  return {
    getDocsCalls,
    getDoc: async (_path: string, id: string) =>
      rows.find((r) => r['id'] === id) ?? null,
    getDocs: async (_path: string, query?: unknown) => {
      getDocsCalls.push(query);
      return rows;
    },
  };
}

describe('lifecycle', () => {
  it('isLive rejects tombstoned rows and non-records', () => {
    expect(isLive({ entity_status: 'live' })).toBe(true);
    expect(isLive({ entity_status: 'deleted' })).toBe(false);
    expect(isLive({})).toBe(true);
    expect(isLive(null)).toBe(false);
    expect(isLive('x')).toBe(false);
  });

  it('liveConstraint emits the tombstone predicate', () => {
    expect(liveConstraint()).toEqual({
      kind: 'where',
      field: 'entity_status',
      op: '!=',
      value: 'deleted',
    });
  });

  it('getLive returns undefined for tombstones, the row for live docs', async () => {
    const reader = makeReader([
      { id: 'a', entity_status: 'deleted' },
      { id: 'b', entity_status: 'live' },
    ]);
    expect(await getLive(reader, 't', 'a')).toBeUndefined();
    expect(await getLive(reader, 't', 'b')).toEqual({
      id: 'b',
      entity_status: 'live',
    });
    expect(await getLive(reader, 't', 'a', false)).toEqual({
      id: 'a',
      entity_status: 'deleted',
    });
  });

  it('listLive prepends the lifecycle predicate unless disabled', async () => {
    const reader = makeReader([]);
    await listLive(reader, 't', []);
    await listLive(reader, 't', [], false);
    const [liveQuery, rawQuery] = reader.getDocsCalls as ReadonlyArray<
      ReadonlyArray<unknown>
    >;
    expect(liveQuery![0]).toEqual(liveConstraint());
    expect(rawQuery!).toHaveLength(0);
  });
});

describe('sanitizeConstraints', () => {
  it('validates raw shape via query-dsl (garbage throws)', () => {
    expect(() => sanitizeConstraints('nope')).toThrow(TypeError);
    expect(() => sanitizeConstraints([{ kind: 'where' }])).toThrow(TypeError);
  });

  it('rejects ops outside allowedOps', () => {
    const q = [whereField<Meta, string>('f', 'in', [1, 2])];
    expect(() =>
      sanitizeConstraints(q, { allowedOps: SCALAR_WHERE_OPS }),
    ).toThrow(/not allowed by policy/);
    expect(sanitizeConstraints(q)).toHaveLength(2); // + injected limit
  });

  it('rejects fields outside allowedFields (where + orderBy)', () => {
    expect(() =>
      sanitizeConstraints([whereField<Meta, string>('secret', '==', 1)], {
        allowedFields: new Set(['board_id']),
      }),
    ).toThrow(/not allowed by policy/);
    expect(() =>
      sanitizeConstraints([orderBy<Meta, string>('password')], {
        allowedFields: new Set(['position']),
      }),
    ).toThrow(/not allowed by policy/);
  });

  it('clamps and injects limit', () => {
    const clamped = sanitizeConstraints([limit<Meta>(99999)], {
      maxLimit: 100,
    });
    expect(clamped.find((c) => c.kind === 'limit')).toEqual({
      kind: 'limit',
      value: 100,
    });
    const injected = sanitizeConstraints([]);
    expect(injected.find((c) => c.kind === 'limit')).toEqual({
      kind: 'limit',
      value: 1000,
    });
  });

});

describe('strip', () => {
  it('stripFields copies — the store row is not mutated', () => {
    const row = { id: 'a', update_action: { type: 'x' } };
    const out = stripFields(row, DEFAULT_SERVER_FIELDS);
    expect(out).toEqual({ id: 'a' });
    expect(row.update_action).toBeDefined();
  });

  it('stripRows maps + passes through empty field list', () => {
    const rows = [{ id: 'a', update_action: {} }, { id: 'b' }];
    expect(stripRows(rows, DEFAULT_SERVER_FIELDS)).toEqual([
      { id: 'a' },
      { id: 'b' },
    ]);
    expect(stripRows(rows, [])).toEqual(rows);
  });
});

describe('load*', () => {
  const rows = [
    { id: 'a', board_id: 'b1', update_action: { type: 't' }, entity_status: 'live' },
    { id: 'b', board_id: 'b2', update_action: null, entity_status: 'live' },
    { id: 'c', board_id: 'b1', entity_status: 'deleted' },
  ];

  it('loadOne applies lifecycle + strip + guard id', async () => {
    const reader = makeReader(rows);
    const guard = vi.fn();
    const out = await loadOne({ reader, path: 'cards', id: 'a', strip: DEFAULT_SERVER_FIELDS, guard });
    expect(guard).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'cards', id: 'a' }),
    );
    expect(out).toEqual({ id: 'a', board_id: 'b1', entity_status: 'live' });
    expect(
      await loadOne({ reader, path: 'cards', id: 'c' }),
    ).toBeUndefined();
  });

  it('loadOne preserves an async guard rejection identity before storage', async () => {
    const reader = makeReader(rows);
    const getDocSpy = vi.spyOn(reader, 'getDoc');
    const denial = new Error('async denial');

    await expect(loadOne({
      reader,
      path: 'cards',
      id: 'a',
      guard: async () => {
        await Promise.resolve();
        throw denial;
      },
    })).rejects.toBe(denial);
    expect(getDocSpy).not.toHaveBeenCalled();
  });

  it('loadOne permits omitted and empty constraints but rejects unsupported constraints after guard, before storage', async () => {
    const reader = makeReader(rows);
    const getDoc = vi.spyOn(reader, 'getDoc');
    await loadOne({ reader, path: 'cards', id: 'a' });
    await loadOne({ reader, path: 'cards', id: 'a', constraints: [] });
    expect(getDoc).toHaveBeenCalledTimes(2);

    const guard = vi.fn();
    await expect(loadOne({
      reader,
      path: 'cards',
      id: 'a',
      constraints: [whereField<Meta, string>('board_id', '==', 'b1')],
      guard,
    })).rejects.toThrow('loadOne does not support query constraints');
    expect(guard).toHaveBeenCalledTimes(1);
    expect(getDoc).toHaveBeenCalledTimes(2);

    await expect(loadOne({
      reader,
      path: 'cards',
      id: 'a',
      constraints: 'unsupported' as unknown as ReadonlyArray<unknown>,
    })).rejects.toThrow('loadOne does not support query constraints');
    expect(getDoc).toHaveBeenCalledTimes(2);
  });

  it('loadOne applies every own pin before stripping fields', async () => {
    const reader = makeReader([
      { id: 'a', board_id: 'b1', update_action: 'internal' },
    ]);
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { board_id: 'b1', update_action: 'internal' } },
      strip: ['board_id', 'update_action'],
    })).toEqual({ id: 'a' });
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { board_id: 'b2', update_action: 'internal' } },
    })).toBeUndefined();
  });

  it('loadOne pins use own literal keys and strict values including null', async () => {
    const row = Object.assign(Object.create({ inherited: 'yes' }), {
      id: 'a',
      'scope.id': 'literal',
      nullable: null,
    }) as Record<string, unknown>;
    const reader = makeReader([row]);
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { 'scope.id': 'literal', nullable: null } },
    })).toMatchObject({ id: 'a' });
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { inherited: 'yes' } },
    })).toBeUndefined();
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { missing: undefined } },
    })).toBeUndefined();
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { absent: null } },
    })).toBeUndefined();
    expect(await loadOne({
      reader: makeReader([{ id: 'a', present: undefined }]),
      path: 'cards',
      id: 'a',
      policy: { pinnedFields: { present: undefined } },
    })).toBeUndefined();
  });

  it('loadOne rejects when a later own pin mismatches after the first matches', async () => {
    const reader = makeReader([{ id: 'a', board_id: 'b1', project_id: 'p2' }]);
    expect(await loadOne({
      reader,
      path: 'cards',
      id: 'a',
      policy: { pinnedFields: { board_id: 'b1', project_id: 'p1' } },
    })).toBeUndefined();
  });

  it('loadOne checks non-enumerable own string pins', async () => {
    const reader = makeReader([{ id: 'a', board_id: 'b1' }]);
    const pinnedFields = { board_id: 'b1' };
    Object.defineProperty(pinnedFields, 'project_id', {
      value: 'p1',
      enumerable: false,
    });

    expect(await loadOne({
      reader,
      path: 'cards',
      id: 'a',
      policy: { pinnedFields },
    })).toBeUndefined();
  });


  it('loadOne object-valued pins compare by identity', async () => {
    const scope = { id: 'x' };
    const reader = makeReader([{ id: 'a', scope }]);
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { scope } },
    })).toMatchObject({ id: 'a' });
    expect(await loadOne({
      reader, path: 'cards', id: 'a',
      policy: { pinnedFields: { scope: { id: 'x' } } },
    })).toBeUndefined();
  });


  it('loadPage preserves provider-side query behavior with the real in-memory provider', async () => {
    const reader = new InMemoryStorageProvider<StorageMetadata>();
    await reader.set('cards', 'a', {
      id: 'a', board_id: 'b1', project_id: 'p1', entity_status: 'live',
      update_action: 'internal',
    } as StorageMetadata['write']);
    await reader.set('cards', 'b', {
      id: 'b', board_id: 'b1', project_id: 'p2', entity_status: 'live',
    } as StorageMetadata['write']);
    const out = await loadPage({
      reader,
      path: 'cards',
      constraints: [whereField<Meta, string>('board_id', '==', 'b1')],
      policy: { pinnedFields: { project_id: 'p1' } },
      strip: DEFAULT_SERVER_FIELDS,
    });
    expect(out).toEqual([{
      id: 'a', board_id: 'b1', project_id: 'p1', entity_status: 'live',
    }]);
  });
  it('loadPage excludes other boards, tombstones, and rows outside pinned scope', async () => {
    const reader = new InMemoryStorageProvider<StorageMetadata>();
    await reader.set('cards', 'other-board', {
      id: 'other-board', board_id: 'b2', project_id: 'p1', entity_status: 'live',
    } as StorageMetadata['write']);
    await reader.set('cards', 'deleted', {
      id: 'deleted', board_id: 'b1', project_id: 'p1', entity_status: 'deleted',
    } as StorageMetadata['write']);
    await reader.set('cards', 'other-project', {
      id: 'other-project', board_id: 'b1', project_id: 'p2', entity_status: 'live',
    } as StorageMetadata['write']);
    await reader.set('cards', 'a', {
      id: 'a', board_id: 'b1', project_id: 'p1', entity_status: 'live',
    } as StorageMetadata['write']);
    await reader.set('cards', 'b', {
      id: 'b', board_id: 'b1', project_id: 'p1', entity_status: 'live',
    } as StorageMetadata['write']);

    const out = await loadPage({
      reader,
      path: 'cards',
      constraints: [whereField<Meta, string>('board_id', '==', 'b1')],
      policy: { pinnedFields: { project_id: 'p1' } },
    });

    expect(out.map((row) => row.id)).toEqual(['a', 'b']);
  });

  it('loadPage applies a small limit without letting it hide missing scope filtering', async () => {
    const reader = new InMemoryStorageProvider<StorageMetadata>();
    await reader.set('cards', 'wrong-project', {
      id: 'wrong-project', board_id: 'b1', project_id: 'p2', entity_status: 'live',
    } as StorageMetadata['write']);
    await reader.set('cards', 'in-scope', {
      id: 'in-scope', board_id: 'b1', project_id: 'p1', entity_status: 'live',
    } as StorageMetadata['write']);
    await reader.set('cards', 'another-in-scope', {
      id: 'another-in-scope', board_id: 'b1', project_id: 'p1', entity_status: 'live',
    } as StorageMetadata['write']);

    const out = await loadPage({
      reader,
      path: 'cards',
      constraints: [whereField<Meta, string>('board_id', '==', 'b1')],
      policy: { pinnedFields: { project_id: 'p1' }, maxLimit: 1 },
    });

    expect(out).toHaveLength(1);
    expect(['in-scope', 'another-in-scope']).toContain(out[0]?.id);
  });


  it('loadPage throws when the guard denies — before touching storage', async () => {
    const reader = makeReader(rows);
    const getDocsSpy = vi.spyOn(reader, 'getDocs');
    await expect(
      loadPage({
        reader,
        path: 'cards',
        guard: () => {
          throw new Error('denied');
        },
      }),
    ).rejects.toThrow('denied');
    expect(getDocsSpy).not.toHaveBeenCalled();
  });
  it('loadPage preserves an async guard rejection identity before storage', async () => {
    const reader = makeReader(rows);
    const getDocsSpy = vi.spyOn(reader, 'getDocs');
    const denial = new Error('async denial');

    await expect(loadPage({
      reader,
      path: 'cards',
      guard: async () => {
        await Promise.resolve();
        throw denial;
      },
    })).rejects.toBe(denial);
    expect(getDocsSpy).not.toHaveBeenCalled();
  });


  it('loadPage strips fields off every row', async () => {
    const reader = makeReader(rows);
    const out = await loadPage({ reader, path: 'cards', strip: DEFAULT_SERVER_FIELDS });
    expect(out.every((r) => !('update_action' in r))).toBe(true);
  });

  it('loadUids projects to string ids only', async () => {
    const reader = makeReader([{ id: 'a' }, { id: 7 }, { no_id: true }]);
    expect(await loadUids({ reader, path: 't' })).toEqual(['a']);
  });

  it('loadUids uses ID-only projection with the same guarded, sanitized query', async () => {
    const reader = {
      ...makeReader(rows),
      getUids: vi.fn(async (_path: string, _query: unknown, _idField: string) =>
        ['a', 'b'] as const,
      ),
    };
    const guard = vi.fn();
    const constraints = [
      whereField<Meta, string>('board_id', '==', 'b1'),
      orderBy<Meta, string>('board_id'),
      limit<Meta>(50),
    ];

    await expect(loadUids({
      reader,
      path: 'cards',
      constraints,
      policy: {
        allowedFields: new Set(['board_id', 'project_id']),
        pinnedFields: { project_id: 'p1' },
        maxLimit: 10,
      },
      strip: ['update_action'],
      idField: 'uid',
      guard,
    })).resolves.toEqual(['a', 'b']);

    expect(guard).toHaveBeenCalledTimes(1);
    expect(reader.getUids).toHaveBeenCalledTimes(1);
    expect(reader.getDocsCalls).toHaveLength(0);
    expect(reader.getUids).toHaveBeenCalledWith(
      'cards',
      expect.arrayContaining([
        liveConstraint(),
        { kind: 'where', field: 'board_id', op: '==', value: 'b1' },
        { kind: 'where', field: 'project_id', op: '==', value: 'p1' },
        { kind: 'orderBy', field: 'board_id', direction: 'asc' },
        { kind: 'limit', value: 10 },
      ]),
      'uid',
    );
  });

  it('loadUids remains structurally typed for plain and projection readers', () => {
    const plainReader: RowReader = makeReader([]);
    const projectedReader: RowReader & UidReader = {
      ...makeReader([]),
      getUids: async (_path, _query, _idField) => [],
    };
    const unusualReader = {
      ...makeReader([]),
      getUids: async () => [1],
    };

    expectTypeOf(loadUids({ reader: plainReader, path: 'cards' }))
      .toEqualTypeOf<Promise<string[]>>();
    expectTypeOf(loadUids({ reader: projectedReader, path: 'cards' }))
      .toEqualTypeOf<Promise<string[]>>();
    expectTypeOf(loadPage({ reader: unusualReader, path: 'cards' }))
      .toEqualTypeOf<Promise<Record<string, unknown>[]>>();
  });

  it('loadUids does not project an ID that strip hides', async () => {
    const reader = {
      ...makeReader([{ id: 'a' }]),
      getUids: vi.fn(async () => ['a'] as const),
    };

    await expect(loadUids({
      reader,
      path: 'cards',
      strip: ['id'],
    })).resolves.toEqual([]);
    expect(reader.getUids).not.toHaveBeenCalled();
    expect(reader.getDocsCalls).toHaveLength(0);
  });

  it('loadUids projection denial runs before either reader method', async () => {
    const reader = {
      ...makeReader(rows),
      getUids: vi.fn(async () => ['a'] as const),
    };
    const denial = new Error('denied');

    await expect(loadUids({
      reader,
      path: 'cards',
      guard: () => {
        throw denial;
      },
    })).rejects.toBe(denial);
    expect(reader.getUids).not.toHaveBeenCalled();
    expect(reader.getDocsCalls).toHaveLength(0);
  });

  it('loadUids projection failure propagates without fetching full rows', async () => {
    const reader = {
      ...makeReader(rows),
      getUids: vi.fn(async () => {
        throw new Error('projection failed');
      }),
    };

    await expect(loadUids({ reader, path: 'cards' })).rejects.toThrow(
      'projection failed',
    );
    expect(reader.getUids).toHaveBeenCalledTimes(1);
    expect(reader.getDocsCalls).toHaveLength(0);
  });

  it('loadUids projection and ordinary reader paths return the same visible IDs', async () => {
    const sourceRows = [
      { uid: 'a', update_action: 'hidden', entity_status: 'live' },
      { uid: 'b', entity_status: 'live' },
      { uid: 3, entity_status: 'live' },
    ];
    const ordinaryReader = makeReader(sourceRows);
    const projectedReader = {
      ...makeReader(sourceRows),
      getUids: vi.fn(async () => ['a', 'b'] as const),
    };
    const options = {
      path: 'cards',
      idField: 'uid',
      strip: ['update_action'],
    } as const;

    const ordinary = await loadUids({ reader: ordinaryReader, ...options });
    const projected = await loadUids({ reader: projectedReader, ...options });

    expect(projected).toEqual(ordinary);
    expect(projectedReader.getDocsCalls).toHaveLength(0);
    expect(ordinaryReader.getDocsCalls).toHaveLength(1);
  });

  it('loadCount delegates the filtered query and returns the provider count', async () => {
    const reader = {
      ...makeReader(rows),
      count: vi.fn(async (_path: string, _query?: unknown) => 7),
    };

    await expect(loadCount({
      reader,
      path: 'cards',
      constraints: [whereField<Meta, string>('board_id', '==', 'b1')],
      policy: { pinnedFields: { project_id: 'p1' } },
    })).resolves.toBe(7);

    expect(reader.count).toHaveBeenCalledTimes(1);
    const [path, query] = reader.count.mock.calls[0]!;
    expect(path).toBe('cards');
    expect(query).toEqual(expect.arrayContaining([
      liveConstraint(),
      { kind: 'where', field: 'board_id', op: '==', value: 'b1' },
      { kind: 'where', field: 'project_id', op: '==', value: 'p1' },
    ]));
  });
});
