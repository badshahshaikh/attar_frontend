export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

// Multi-tenancy (P0-03): tell the API which storefront host the request came
// from. Public, non-auth information (just window.location.hostname); the
// backend resolves it against store_domains when TENANT_MODE=on and ignores
// it otherwise. Sent by fetchJson (utils/api.js); direct fetch() callers
// using API_URL rely on the Origin header, which the backend checks first.
export const storeHostHeader = () =>
    typeof window !== 'undefined' && window.location?.hostname
        ? { 'X-Store-Host': window.location.hostname }
        : {};