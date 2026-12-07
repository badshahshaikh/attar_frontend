/**
 * Run task functions with a small concurrency window and preserve result order.
 * No dependency: used by analytics to replace wide Promise.all fan-outs.
 *
 * @template T
 * @param {Array<() => Promise<T>>} tasks
 * @param {number} [limit=2]
 * @returns {Promise<T[]>}
 */
async function runWithConcurrency(tasks = [], limit = 2) {
    const list = Array.from(tasks);
    if (list.length === 0) return [];

    const width = Math.max(1, Math.min(Math.floor(limit) || 1, list.length));
    const results = new Array(list.length);
    let nextIndex = 0;

    async function worker() {
        while (nextIndex < list.length) {
            const index = nextIndex;
            nextIndex += 1;
            results[index] = await list[index]();
        }
    }

    await Promise.all(Array.from({ length: width }, () => worker()));
    return results;
}

export { runWithConcurrency };
export default runWithConcurrency;
