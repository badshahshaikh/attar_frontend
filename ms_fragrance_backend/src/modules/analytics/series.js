import { toIstParts, pad2, MS_PER_DAY } from './date-range.js';

/**
 * series.js — Shared daily-to-bucket aggregation with zero fill.
 * Used by any analytics endpoint that returns a time series (revenue,
 * customer growth). The repository returns only days that had activity; this
 * walks every IST day in the window so the x-axis is continuous.
 */

function bucketKey(parts, granularity) {
    const { year, month, day } = parts;
    if (granularity === 'year') return `${year}-01-01`;
    if (granularity === 'month') return `${year}-${pad2(month + 1)}-01`;
    if (granularity === 'week') {
        const dow = new Date(Date.UTC(year, month, day)).getUTCDay();
        const offsetToMonday = (dow + 6) % 7;
        const monday = new Date(Date.UTC(year, month, day) - offsetToMonday * MS_PER_DAY);
        return `${monday.getUTCFullYear()}-${pad2(monday.getUTCMonth() + 1)}-${pad2(monday.getUTCDate())}`;
    }
    return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

/**
 * Aggregate per-day rows into buckets, filling missing buckets with zeros.
 * @param {Array<{day:string}>} dailyRows - rows keyed by IST YYYY-MM-DD
 * @param {Date} from - inclusive window start (IST midnight instant)
 * @param {Date} to   - exclusive window end
 * @param {string} granularity - day|week|month|year
 * @param {string} valueKey - numeric field to sum (e.g. 'revenue', 'new')
 * @returns {Array<Object>} bucket objects { date, [valueKey] }
 */
function aggregateDaily(dailyRows, from, to, granularity, valueKey) {
    const byDay = new Map(dailyRows.map((row) => [row.day, row]));
    const buckets = new Map();
    const order = [];

    let cursor = new Date(from.getTime());
    while (cursor.getTime() < to.getTime()) {
        const parts = toIstParts(cursor);
        const key = bucketKey(parts, granularity);
        if (!buckets.has(key)) {
            buckets.set(key, { date: key, [valueKey]: 0 });
            order.push(key);
        }

        const dayKey = `${parts.year}-${pad2(parts.month + 1)}-${pad2(parts.day)}`;
        const row = byDay.get(dayKey);
        if (row) {
            buckets.get(key)[valueKey] += Number(row[valueKey]) || 0;
        }

        cursor = new Date(cursor.getTime() + MS_PER_DAY);
    }

    return order.map((key) => buckets.get(key));
}

export { bucketKey, aggregateDaily };