import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * useAnalyticsQuery — Run one analytics request with its own lifecycle.
 *
 * - Cancels in-flight requests on dependency change / unmount (AbortController).
 * - Ignores stale responses (request-id guard) so a slow earlier request can
 *   never overwrite a newer one.
 * - Exposes { data, loading, error, retry } so every widget can render its own
 *   skeleton, error+Retry, and empty state independently.
 *
 * @param {(signal: AbortSignal) => Promise<any>} fetcher
 * @param {any[]} deps - values that, when changed, refetch
 */
export function useAnalyticsQuery(fetcher, deps) {
    const [state, setState] = useState({ data: null, loading: true, error: '' });
    const [nonce, setNonce] = useState(0);
    const requestId = useRef(0);
    const fetcherRef = useRef(fetcher);
    fetcherRef.current = fetcher;

    useEffect(() => {
        const id = ++requestId.current;
        const controller = new AbortController();
        setState({ data: null, loading: true, error: '' });

        fetcherRef.current(controller.signal)
            .then((data) => {
                if (id === requestId.current) setState({ data, loading: false, error: '' });
            })
            .catch((error) => {
                if (error?.name === 'AbortError') return;
                if (id === requestId.current) {
                    setState({ data: null, loading: false, error: error?.message || 'Unable to load data.' });
                }
            });

        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [...deps, nonce]);

    const retry = useCallback(() => setNonce((n) => n + 1), []);

    return { ...state, retry };
}