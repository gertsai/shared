// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';

import { createCleanupScope } from '../cleanupScope';

describe('createCleanupScope', () => {
  it('rejects async cleanup callbacks at the TypeScript boundary', () => {
    const scope = createCleanupScope();

    if (false) {
      // @ts-expect-error Cleanup callbacks must be synchronous.
      scope.add(async () => {});
    }
  });

  it('runs registered callbacks in last-in, first-out order', () => {
    const scope = createCleanupScope();
    const calls: string[] = [];

    scope.add(() => calls.push('first'));
    scope.add(() => calls.push('second'));
    scope.add(() => calls.push('third'));

    scope.close();

    expect(calls).toEqual(['third', 'second', 'first']);
    expect(scope.closed).toBe(true);
  });

  it('runs callbacks added after close immediately', () => {
    const scope = createCleanupScope();
    const callback = vi.fn();

    scope.close();
    scope.add(callback);

    expect(callback).toHaveBeenCalledOnce();
  });

  it('drains callbacks added while closing immediately', () => {
    const scope = createCleanupScope();
    const calls: string[] = [];

    scope.add(() => calls.push('registered'));
    scope.add(() => {
      calls.push('adding');
      scope.add(() => calls.push('late'));
    });

    scope.close();

    expect(calls).toEqual(['adding', 'late', 'registered']);
  });

  it('closes nested scopes in LIFO order', () => {
    const parent = createCleanupScope();
    const child = createCleanupScope();
    const calls: string[] = [];

    child.add(() => calls.push('child-first'));
    child.add(() => calls.push('child-last'));
    parent.add(() => calls.push('parent-first'));
    parent.add(() => child.close());

    parent.close();

    expect(calls).toEqual(['child-last', 'child-first', 'parent-first']);
    expect(child.closed).toBe(true);
  });

  it('makes repeated close calls no-ops', () => {
    const scope = createCleanupScope();
    const callback = vi.fn();

    scope.add(callback);
    scope.close();
    scope.close();

    expect(callback).toHaveBeenCalledOnce();
  });

  it('runs all callbacks and aggregates their errors', () => {
    const scope = createCleanupScope();
    const calls: string[] = [];
    const firstError = new Error('first failed');
    const secondError = new Error('second failed');

    scope.add(() => {
      calls.push('first');
      throw firstError;
    });
    scope.add(() => {
      calls.push('second');
      throw secondError;
    });
    scope.add(() => calls.push('third'));

    let thrown: unknown;
    try {
      scope.close();
    } catch (error) {
      thrown = error;
    }

    expect(calls).toEqual(['third', 'second', 'first']);
    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors).toEqual([secondError, firstError]);
  });

  it('keeps state and callbacks isolated between scopes', () => {
    const first = createCleanupScope();
    const second = createCleanupScope();
    const firstCallback = vi.fn();
    const secondCallback = vi.fn();

    first.add(firstCallback);
    second.add(secondCallback);
    first.close();

    expect(first.closed).toBe(true);
    expect(second.closed).toBe(false);
    expect(firstCallback).toHaveBeenCalledOnce();
    expect(secondCallback).not.toHaveBeenCalled();

    second.close();
    expect(secondCallback).toHaveBeenCalledOnce();
  });
});
