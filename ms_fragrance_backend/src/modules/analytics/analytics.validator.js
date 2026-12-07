import ValidationError from '../../core/errors/ValidationError.js';
import { GRANULARITIES } from './date-range.js';

/**
 * analytics.validator.js — Parse + validate analytics query parameters.
 * Mirrors the orders/returns validator conventions (parseX helpers, 400
 * ValidationError semantics).
 */

function parseBoolean(value) {
    if (value === undefined || value === null || value === '') return false;
    if (value === true || value === 'true' || value === '1') return true;
    if (value === false || value === 'false' || value === '0') return false;
    throw new ValidationError('compare must be a boolean (true/false)');
}

/**
 * Parse the shared analytics query parameters.
 * @param {Object} query - Express req.query
 * @returns {{range:string|undefined,from:string|undefined,to:string|undefined,granularity:string|undefined,compare:boolean,limit:number,lowStockThreshold:number}}
 */
export function parseAnalyticsQuery(query = {}) {
    const range = typeof query.range === 'string' && query.range.trim() ? query.range.trim() : undefined;
    const from = typeof query.from === 'string' && query.from.trim() ? query.from.trim() : undefined;
    const to = typeof query.to === 'string' && query.to.trim() ? query.to.trim() : undefined;
    const rawGranularity =
        typeof query.granularity === 'string' && query.granularity.trim()
            ? query.granularity.trim().toLowerCase()
            : undefined;

    if (rawGranularity && !GRANULARITIES.includes(rawGranularity)) {
        throw new ValidationError(
            `Invalid granularity "${query.granularity}". Allowed values: ${GRANULARITIES.join(', ')}`
        );
    }

    return {
        range,
        from,
        to,
        granularity: rawGranularity,
        compare: parseBoolean(query.compare),
        limit: parseLimit(query.limit),
        lowStockThreshold: parseLowStockThreshold(query.lowStockThreshold),
    };
}

/** Parse a list limit (default 10, max 50). */
function parseLimit(value) {
    if (value === undefined || value === null || value === '') return 10;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) {
        throw new ValidationError('limit must be a positive integer');
    }
    return Math.min(50, n);
}

/** Parse the low-stock threshold (default 5, non-negative integer). */
function parseLowStockThreshold(value) {
    if (value === undefined || value === null || value === '') return 5;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) {
        throw new ValidationError('lowStockThreshold must be a non-negative integer');
    }
    return n;
}