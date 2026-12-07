/**
 * Tiny per-process analytics response cache.
 *
 * Scope is intentionally one Node process / serverless instance. A cold start
 * starts empty, and two Vercel instances do not share entries. Only successful
 * results are stored; errors are never cached. TTL 0 disables caching.
 */
function createAnalyticsCache({ ttlSeconds = 60, now = Date.now } = {}) {
    const parsedTtl = Number(ttlSeconds);
    const ttlMs = Number.isFinite(parsedTtl) && parsedTtl > 0 ? parsedTtl * 1000 : 0;
    const entries = new Map();

    return {
        enabled: ttlMs > 0,

        get(key) {
            if (ttlMs === 0) return undefined;

            const entry = entries.get(key);
            if (!entry) return undefined;

            if (entry.expiresAt <= now()) {
                entries.delete(key);
                return undefined;
            }

            return entry.value;
        },

        set(key, value) {
            if (ttlMs === 0) return;
            entries.set(key, { value, expiresAt: now() + ttlMs });
        },

        clear() {
            entries.clear();
        },

        get size() {
            return entries.size;
        },
    };
}

export { createAnalyticsCache };
export default createAnalyticsCache;
