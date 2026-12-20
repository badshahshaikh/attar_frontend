/**
 * idbAuth.js — IndexedDB-backed session persistence.
 *
 * Cookie-based sessions (customer_jwt / admin session cookie) can be dropped
 * on iPhone/Safari because of third-party cookie blocking (ITP) or SameSite
 * restrictions when the frontend and API live on different domains. This
 * module mirrors the logged-in user into IndexedDB so the session survives a
 * refresh even when the cookie is unavailable.
 *
 * It is a soft restore: the UI shows the user as signed in, but API calls
 * still need the cookie, so a genuinely blocked cookie will surface 401s
 * from the API. Full cross-domain cookie support additionally requires the
 * backend to set SameSite=None; Secure cookies.
 *
 * Degrades gracefully when IndexedDB is unavailable (e.g. jsdom, private
 * browsing with storage disabled): getUser() returns undefined and
 * setUser()/clearUser() resolve without doing anything.
 */

const DB_NAME = 'attar_auth';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

let dbPromise = null;

function available() {
    return typeof indexedDB !== 'undefined';
}

function openDb() {
    if (!available()) {
        return Promise.reject(new Error('IndexedDB is not available'));
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'key' });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    return dbPromise;
}

function sessionKey(kind) {
    return `session:${kind || 'customer'}`;
}

async function get(kind) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(sessionKey(kind));
        req.onsuccess = () => resolve(req.result ? req.result.value : undefined);
        req.onerror = () => reject(req.error);
    });
}

async function set(kind, user) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const entry = {
            key: sessionKey(kind),
            value: user,
            updatedAt: Date.now(),
        };
        const req = store.put(entry);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
}

async function clear(kind) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(sessionKey(kind));
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
}

export const idbAuth = {
    /**
     * Restore the mirrored user for a session kind ('customer' | 'admin').
     * Resolves to undefined when nothing is stored or IndexedDB is unavailable.
     */
    getUser: (kind) => get(kind).catch(() => undefined),

    /**
     * Persist the logged-in user for a session kind.
     */
    setUser: (kind, user) => set(kind, user).catch(() => undefined),

    /**
     * Clear the mirrored session for a session kind.
     */
    clearUser: (kind) => clear(kind).catch(() => undefined),
};
