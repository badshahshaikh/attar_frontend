/**
 * dateRange.js — Reporting range options + query builder for the admin
 * analytics dashboard. The backend resolves the actual IST window; the client
 * only forwards a preset key or a custom from/to pair.
 */

export const RANGE_OPTIONS = [
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'last7', label: 'Last 7 days' },
    { value: 'last30', label: 'Last 30 days' },
    { value: 'this_month', label: 'This month' },
    { value: 'last_month', label: 'Last month' },
    { value: 'this_year', label: 'This year' },
    { value: 'last_year', label: 'Last year' },
    { value: 'custom', label: 'Custom range' },
];

export const DEFAULT_RANGE = 'last30';

/**
 * Build the query params for an analytics request.
 * @param {{range?:string, from?:string, to?:string}} selection
 * @returns {Record<string,string>} params for URLSearchParams
 */
export function buildRangeQuery({ range, from, to } = {}) {
    if (range && range !== 'custom') return { range };
    if (from && to) return { from, to };
    return { range: DEFAULT_RANGE };
}