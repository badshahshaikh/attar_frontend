import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { idbAuth } from '../idbAuth';

function installFakeIndexedDB() {
    const databases = new Map(); // dbName -> Map(storeName -> Map(key -> entry))

    // A request whose `onsuccess` handler, once assigned, fires on the next
    // microtask — mirroring how real IDB requests deliver results asynchronously.
    function makeRequest(payload) {
        let handler = null;
        const req = {
            result: payload,
            onerror: null,
            set onsuccess(fn) {
                handler = fn;
                queueMicrotask(() => { if (handler) handler(payload); });
            },
            get onsuccess() {
                return handler;
            },
        };
        return req;
    }

    const dbAPI = {
        open: (name) => {
            if (!databases.has(name)) {
                databases.set(name, new Map());
            }
            const stores = databases.get(name);
            const db = {
                objectStoreNames: {
                    _set: new Set(),
                    contains(name) {
                        return this._set.has(name);
                    },
                },
                transaction: (storeName) => {
                    if (!stores.has(storeName)) {
                        stores.set(storeName, new Map());
                    }
                    const store = stores.get(storeName);
                    const objectStore = {
                        get: (key) => makeRequest(store.get(key)),
                        put: (entry) => {
                            store.set(entry.key, entry);
                            return makeRequest();
                        },
                        delete: (key) => {
                            store.delete(key);
                            return makeRequest();
                        },
                    };
                    const tx = {
                        objectStore: () => objectStore,
                        oncomplete: null,
                        onerror: null,
                        onabort: null,
                    };
                    return tx;
                },
                createObjectStore: (storeName) => {
                    stores.set(storeName, new Map());
                    db.objectStoreNames._set.add(storeName);
                },
            };
            const request = makeRequest(db);
            request.onupgradeneeded = null;
            const openRequest = request;
            queueMicrotask(() => {
                if (openRequest.onupgradeneeded) {
                    openRequest.onupgradeneeded({ result: db });
                }
            });
            return openRequest;
        },
    };

    globalThis.indexedDB = dbAPI;

    return {
        clearAll: () => {
            for (const stores of databases.values()) {
                for (const store of stores.values()) {
                    store.clear();
                }
            }
        },
    };
}

describe('idbAuth', () => {
    describe('when IndexedDB is unavailable', () => {
        beforeEach(() => {
            delete globalThis.indexedDB;
        });

        afterEach(() => {
            delete globalThis.indexedDB;
        });

        it('getUser resolves to undefined without throwing', async () => {
            await expect(idbAuth.getUser('customer')).resolves.toBeUndefined();
        });

        it('setUser resolves without throwing', async () => {
            await expect(idbAuth.setUser('customer', { id: 1 })).resolves.toBeUndefined();
        });

        it('clearUser resolves without throwing', async () => {
            await expect(idbAuth.clearUser('customer')).resolves.toBeUndefined();
        });
    });

    describe('when IndexedDB is available', () => {
        let fake;

        beforeAll(() => {
            fake = installFakeIndexedDB();
        });

        beforeEach(() => {
            fake.clearAll();
        });

        afterAll(() => {
            delete globalThis.indexedDB;
        });

        it('persists and restores a user session', async () => {
            const user = { id: 42, email: 'a@example.com', fullName: 'Abu' };
            await idbAuth.setUser('customer', user);
            const restored = await idbAuth.getUser('customer');
            expect(restored).toEqual(user);
        });

        it('returns undefined when no session is stored', async () => {
            await expect(idbAuth.getUser('customer')).resolves.toBeUndefined();
        });

        it('clears a stored session', async () => {
            await idbAuth.setUser('customer', { id: 1 });
            await idbAuth.clearUser('customer');
            await expect(idbAuth.getUser('customer')).resolves.toBeUndefined();
        });

        it('keeps sessions isolated by kind', async () => {
            await idbAuth.setUser('customer', { id: 1, kind: 'customer' });
            await idbAuth.setUser('admin', { id: 2, kind: 'admin' });
            expect(await idbAuth.getUser('customer')).toEqual({ id: 1, kind: 'customer' });
            expect(await idbAuth.getUser('admin')).toEqual({ id: 2, kind: 'admin' });
        });

        it('overwrites an existing session for the same kind', async () => {
            await idbAuth.setUser('customer', { id: 1 });
            await idbAuth.setUser('customer', { id: 2 });
            const restored = await idbAuth.getUser('customer');
            expect(restored).toEqual({ id: 2 });
        });
    });
});
