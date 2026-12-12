// SPDX-License-Identifier: Apache-2.0
/**
 * @fileoverview
 * `loadOne` / `loadPage` / `loadUids` / `loadCount` — the validated
 * read choke point, Orchestra `entityQueries` parity.
 *
 * Guard always runs before storage. Page/count policy and lifecycle filters
 * are part of the provider query; loadOne checks lifecycle and scope pins
 * after getDoc. Projection runs only after the row passes those checks.
 * Transports (REST actions, WS handlers, queue consumers) all call the
 * same functions, so they cannot drift apart in what they authorize —
 * the divergence Orchestra's `loadEntitiesPage` exists to prevent.
 */
import { liveConstraint, DEFAULT_LIFECYCLE } from './reader';
import type { LifecycleSpec, RowCounter, RowReader, UidReader } from './reader';
import { sanitizeConstraints } from './safe-query';
import type { SafeQueryPolicy } from './safe-query';
import { stripFields, stripRows } from './strip';

/** Generic row carrier — the boundary cast lives inside the loader. */
export type Row = Record<string, unknown>;

/**
 * Authorization hook. Runs BEFORE the query reaches the provider;
 * throw to deny. Receives the collection path, the caller's raw
 * constraints (pins come later and are not the caller's claim), and
 * — for {@link loadOne} — the document id, so per-document rules
 * (Orchestra's `assertAccess` equivalent) can be expressed.
 */
export type ReadGuard = (ctx: {
  readonly path: string;
  readonly constraints: ReadonlyArray<unknown>;
  readonly id?: string;
}) => void | Promise<void>;

interface LoadBase {
  readonly reader: RowReader;
  readonly path: string;
  /** Client query constraints; loadOne permits only omitted or empty input. */
  readonly constraints?: ReadonlyArray<unknown>;
  /** Server-side policy — op/field whitelist, pins, limit cap. */
  readonly policy?: SafeQueryPolicy;
  /** Internal fields to remove after scope and lifecycle enforcement. */
  readonly strip?: ReadonlyArray<string>;
  /** Soft-delete lifecycle; `false` reads tombstones deliberately. */
  readonly lifecycle?: LifecycleSpec | false;
  /** Authorization hook — throw to deny. */
  readonly guard?: ReadGuard;
}

function resolveLifecycle(
  spec: LifecycleSpec | false | undefined,
): LifecycleSpec | false {
  return spec === undefined ? DEFAULT_LIFECYCLE : spec;
}

function buildQuery(
  base: LoadBase,
): ReadonlyArray<unknown> {
  const safe = sanitizeConstraints(base.constraints ?? [], base.policy ?? {});
  const lifecycle = resolveLifecycle(base.lifecycle);
  return lifecycle === false ? safe : [liveConstraint(lifecycle), ...safe];
}

async function runGuard(base: LoadBase, id?: string): Promise<void> {
  if (base.guard === undefined) return;
  await base.guard({
    path: base.path,
    constraints: base.constraints ?? [],
    ...(id === undefined ? {} : { id }),
  });
}

function matchesPinnedFields(
  row: Row,
  pinnedFields: Readonly<Record<string, unknown>> | undefined,
): boolean {
  if (pinnedFields === undefined) return true;
  for (const field of Object.getOwnPropertyNames(pinnedFields)) {
    const expected = pinnedFields[field];
    if (
      expected === undefined ||
      !Object.prototype.hasOwnProperty.call(row, field) ||
      row[field] !== expected
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Load one row by id. Guard runs first; unsupported supplied constraints
 * reject before storage. Lifecycle and own top-level scope pins filter the
 * fetched row; strip applies last. Missing + tombstoned both return `undefined`.
 */
export async function loadOne<T extends Row = Row>(
  base: LoadBase & { readonly id: string },
): Promise<T | undefined> {
  await runGuard(base, base.id);
  const constraints = base.constraints as unknown;
  if (
    constraints !== undefined &&
    (!Array.isArray(constraints) || constraints.length > 0)
  ) {
    throw new TypeError('loadOne does not support query constraints');
  }
  const row = await base.reader.getDoc(base.path, base.id);
  const lifecycle = resolveLifecycle(base.lifecycle);
  if (typeof row !== 'object' || row === null) return undefined;
  const record = row as T;
  if (
    (lifecycle !== false && record[lifecycle.field] === lifecycle.tombstone) ||
    !matchesPinnedFields(record, base.policy?.pinnedFields)
  ) {
    return undefined;
  }
  return stripFields(record, base.strip ?? []) as T | undefined;
}

/**
 * Load a page of rows — the `loadEntitiesPage` equivalent. Lifecycle +
 * sanitized constraints + pins reach the provider as ONE query; scope pins
 * are enforced by the provider query for this path.
 */
export async function loadPage<T extends Row = Row>(
  base: LoadBase,
): Promise<T[]> {
  await runGuard(base);
  const query = buildQuery(base);
  const rows = (await base.reader.getDocs(base.path, query)) as
    | T[]
    | null
    | undefined;
  return stripRows(rows ?? [], base.strip ?? []);
}

/**
 * Load only IDs when the reader supports projection; ordinary readers keep
 * the existing row-fetch + strip behavior. Guard and query policy run once.
 */
export async function loadUids(
  base: LoadBase & {
    readonly reader: RowReader & Partial<UidReader>;
    readonly idField?: string;
  },
): Promise<string[]> {
  await runGuard(base);
  const query = buildQuery(base);
  const field = base.idField ?? 'id';

  // A stripped ID is never observable through the row-based implementation.
  if (base.strip?.includes(field)) return [];

  if (typeof base.reader.getUids === 'function') {
    const projected = await base.reader.getUids(base.path, query, field);
    const out: string[] = [];
    for (const value of projected) {
      if (typeof value === 'string') out.push(value);
    }
    return out;
  }

  const rows = (await base.reader.getDocs(base.path, query)) as
    | Row[]
    | null
    | undefined;
  const out: string[] = [];
  for (const row of rows ?? []) {
    if (row === null || row === undefined) continue;
    const value = row[field];
    if (typeof value === 'string') out.push(value);
  }
  return out;
}

/** Count matching rows. Requires a {@link RowCounter}-capable reader. */
export async function loadCount(
  base: LoadBase & { readonly reader: RowReader & RowCounter },
): Promise<number> {
  await runGuard(base);
  const query = buildQuery(base);
  return base.reader.count(base.path, query);
}
