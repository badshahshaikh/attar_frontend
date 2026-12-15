import React, { createContext, useContext, useMemo } from 'react';

// Minimal tenant context (P0-03): exposes the current storefront host so
// later steps can read store branding/settings per tenant. The store slug
// itself is resolved by the backend (store_domains), not derived client-side
// from the hostname. Not mounted in App yet — no consumer until the theme/
// settings steps (P1); created now so the host source of truth exists.
const StoreContext = createContext(null);

export function StoreProvider({ children }) {
    const value = useMemo(() => {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        return { host, storeHost: host, slug: null };
    }, []);

    return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
    return useContext(StoreContext);
}

export default StoreContext;
