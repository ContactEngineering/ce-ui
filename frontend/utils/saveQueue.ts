/* Requests that change a measurement, one after the other per measurement.
   Each response carries the whole measurement, so one arriving out of order
   would undo a later change. The queues are kept here rather than in a
   component, so that they outlive it: switching the dataset page from the
   list to the grid and back creates a new table while the old one's saves
   may still be under way. */

const _queues = new Map<unknown, Promise<unknown>>();

/**
 * Run `task` once all tasks queued before it under the same key have settled.
 *
 * @returns The result of `task`.
 */
export function enqueue<T>(key: unknown, task: () => Promise<T>): Promise<T> {
    const previous = _queues.get(key) ?? Promise.resolve();
    const result = previous.catch(() => {}).then(task);
    const settled = result.catch(() => {});
    _queues.set(key, settled);
    settled.then(() => {
        if (_queues.get(key) === settled) {
            _queues.delete(key);
        }
    });
    return result;
}

/** Whether tasks are queued or running under `key`. */
export function isQueued(key: unknown): boolean {
    return _queues.has(key);
}
