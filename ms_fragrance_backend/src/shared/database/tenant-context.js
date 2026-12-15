import { AsyncLocalStorage } from 'node:async_hooks';

// Request-scoped tenant context (P0-03). The resolve-tenant middleware runs
// each request inside runWithStore(store, ...), so downstream code can read
// the current store with getCurrentStore()/getCurrentStoreId() without
// threading a parameter through every use-case/repository signature
// (repositories are retrofitted in P0-04...08). Outside a request (scripts,
// tests) both accessors return null.
const tenantStorage = new AsyncLocalStorage();

function runWithStore(store, fn) {
    return tenantStorage.run({ store }, fn);
}

function getCurrentStore() {
    return tenantStorage.getStore()?.store ?? null;
}

function getCurrentStoreId() {
    const store = getCurrentStore();
    return store ? Number(store.id) : null;
}

export { tenantStorage, runWithStore, getCurrentStore, getCurrentStoreId };
export default { runWithStore, getCurrentStore, getCurrentStoreId };
