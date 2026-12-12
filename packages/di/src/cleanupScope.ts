/**
 * A small synchronous cleanup scope whose callbacks run in LIFO order.
 *
 * Closing the scope runs every registered callback, even when some throw. Any
 * failures are reported together in an `AggregateError` after draining.
 */
export function createCleanupScope() {
  const cleanups: (() => void)[] = [];
  let closed = false;

  return {
    get closed() {
      return closed;
    },

    add<T extends () => void>(
      cleanup: T & (ReturnType<T> extends PromiseLike<unknown> ? never : unknown),
    ): void {
      if (closed) {
        cleanup();
        return;
      }

      cleanups.push(cleanup);
    },

    close(): void {
      if (closed) return;

      // Mark closed first so callbacks registered while draining run immediately.
      closed = true;
      const errors: unknown[] = [];

      while (cleanups.length > 0) {
        const cleanup = cleanups.pop();
        if (cleanup === undefined) continue;

        try {
          cleanup();
        } catch (error) {
          errors.push(error);
        }
      }

      if (errors.length > 0) {
        throw new AggregateError(errors, 'One or more cleanup callbacks failed');
      }
    },
  };
}
