import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    fetchSummary,
    fetchRevenue,
    fetchOrderStatus,
    fetchCustomers,
    fetchProducts,
} from '../../../services/analyticsService';
import { fetchOrders } from '../../../services/adminOrderService';
import { buildRangeQuery } from '../../../utils/dateRange';
import { friendlyAnalyticsError } from './analyticsMappers';

/**
 * useDashboardData — One owner for every dashboard request.
 *
 * Before this hook each widget fetched its own slice:
 *   BestSellers + CategoryRevenue + StockAlerts -> /analytics/products
 *   CustomerGrowth + TopCustomers               -> /analytics/customers
 * which produced duplicate requests and could flood the backend.
 *
 * Design:
 * - A module-level registry dedupes identical resource+params requests across
 *   React StrictMode's mount -> cleanup -> mount cycle (the dev double effect
 *   reuses the in-flight promise instead of firing a second request).
 * - A module-level scheduler caps the whole dashboard at MAX_CONCURRENT
 *   requests. Summary has priority and runs alone first; the remaining
 *   resources then load in small batches.
 * - Releasing a registry entry (range change / unmount) aborts its request on
 *   the next tick, so a StrictMode remount can re-subscribe first.
 * - Each resource keeps its own data/loading/error/retry state so widgets can
 *   render independent skeletons, error + Retry and empty states.
 * - `latest orders` has no range dependency and is fetched exactly once.
 */

const MAX_CONCURRENT = 3;

const FETCHERS = {
    summary: (params, signal) => fetchSummary(params, signal),
    revenue: (params, signal) => fetchRevenue(params, signal),
    orderStatus: (params, signal) => fetchOrderStatus(params, signal),
    customers: (params, signal) => fetchCustomers(params, signal),
    products: (params, signal) => fetchProducts(params, signal),
    orders: () => fetchOrders({ page: 1, limit: 5 }),
};

const PRIORITY = {
    summary: 0,
    revenue: 1,
    orderStatus: 1,
    customers: 1,
    products: 1,
    orders: 1,
};

function createAbortError() {
    const error = new Error('Aborted');
    error.name = 'AbortError';
    return error;
}

/* ------------------------------------------------------------------------- */
/* Concurrency scheduler                                                     */
/* ------------------------------------------------------------------------- */

let activeCount = 0;
let activeSummaryCount = 0;
const queue = [];

function schedule(task, signal, priority) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(createAbortError());
            return;
        }

        const item = { task, signal, priority, resolve, reject, onAbort: null };
        item.onAbort = () => {
            const index = queue.indexOf(item);
            if (index !== -1) queue.splice(index, 1);
            reject(createAbortError());
        };
        signal?.addEventListener('abort', item.onAbort);

        queue.push(item);
        drain();
    });
}

function drain() {
    while (activeCount < MAX_CONCURRENT && queue.length > 0) {
        // Summary first; other resources wait until the summary request settles.
        queue.sort((a, b) => a.priority - b.priority);
        const next = queue[0];
        if (next.priority > 0 && activeSummaryCount > 0) break;

        queue.shift();
        next.signal?.removeEventListener('abort', next.onAbort);
        activeCount += 1;
        if (next.priority === 0) activeSummaryCount += 1;

        Promise.resolve()
            .then(next.task)
            .then(next.resolve, next.reject)
            .finally(() => {
                activeCount -= 1;
                if (next.priority === 0) activeSummaryCount -= 1;
                drain();
            });
    }
}

/* ------------------------------------------------------------------------- */
/* In-flight registry (StrictMode-safe dedupe)                               */
/* ------------------------------------------------------------------------- */

const registry = new Map();

function acquire(resource, params) {
    const key = `${resource}:${JSON.stringify(params)}`;
    const existing = registry.get(key);
    if (existing) {
        existing.refs += 1;
        if (existing.abortTimer) {
            clearTimeout(existing.abortTimer);
            existing.abortTimer = null;
        }
        return existing;
    }

    const controller = new AbortController();
    const entry = {
        key,
        refs: 1,
        controller,
        abortTimer: null,
        promise: null,
    };
    registry.set(key, entry);

    entry.promise = schedule(
        () => FETCHERS[resource](params, controller.signal),
        controller.signal,
        PRIORITY[resource] ?? 1
    ).finally(() => {
        if (registry.get(key) === entry) registry.delete(key);
    });

    return entry;
}

function release(entry) {
    if (!entry) return;
    // A settled request is already gone from the registry; nothing to abort.
    if (registry.get(entry.key) !== entry) return;

    entry.refs -= 1;
    if (entry.refs > 0 || entry.abortTimer) return;

    // Defer the abort by a tick so StrictMode's cleanup -> remount can
    // re-subscribe to the same in-flight request instead of refetching.
    entry.abortTimer = setTimeout(() => {
        entry.abortTimer = null;
        if (entry.refs > 0) return;
        if (registry.get(entry.key) === entry) registry.delete(entry.key);
        entry.controller.abort();
    }, 0);
}

/* ------------------------------------------------------------------------- */
/* Per-resource query state                                                  */
/* ------------------------------------------------------------------------- */

function useSharedQuery(resource, params) {
    const key = `${resource}:${JSON.stringify(params)}`;
    const [state, setState] = useState({ data: null, loading: true, error: '' });
    const [nonce, setNonce] = useState(0);
    const requestId = useRef(0);
    const paramsRef = useRef(params);
    paramsRef.current = params;

    useEffect(() => {
        const id = ++requestId.current;
        let active = true;
        setState({ data: null, loading: true, error: '' });

        const entry = acquire(resource, paramsRef.current);

        entry.promise
            .then((data) => {
                if (!active || id !== requestId.current) return;
                setState({ data, loading: false, error: '' });
            })
            .catch((error) => {
                if (!active || id !== requestId.current) return;
                if (error?.name === 'AbortError') return;
                setState({
                    data: null,
                    loading: false,
                    error: friendlyAnalyticsError(error),
                });
            });

        return () => {
            active = false;
            release(entry);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, nonce]);

    const retry = useCallback(() => setNonce((n) => n + 1), []);

    return { ...state, retry };
}

/* ------------------------------------------------------------------------- */
/* Public hook                                                               */
/* ------------------------------------------------------------------------- */

const LATEST_ORDERS_PARAMS = { page: 1, limit: 5 };

export function useDashboardData({ range, compare = false } = {}) {
    const rangeKey = JSON.stringify(buildRangeQuery(range));

    const rangeQuery = useMemo(() => JSON.parse(rangeKey), [rangeKey]);
    const summaryParams = useMemo(
        () => ({ ...rangeQuery, ...(compare ? { compare: 'true' } : {}) }),
        [rangeQuery, compare]
    );
    const trendParams = useMemo(
        () => ({ ...rangeQuery, ...(compare ? { compare: 'true' } : {}) }),
        [rangeQuery, compare]
    );

    const summary = useSharedQuery('summary', summaryParams);
    const revenue = useSharedQuery('revenue', trendParams);
    const orderStatus = useSharedQuery('orderStatus', rangeQuery);
    const customers = useSharedQuery('customers', trendParams);
    const products = useSharedQuery('products', rangeQuery);
    const orders = useSharedQuery('orders', LATEST_ORDERS_PARAMS);

    return { summary, revenue, orderStatus, customers, products, orders };
}
