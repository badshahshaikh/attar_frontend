import { logger } from '../../../../shared/logging/logger.js';
import { toIstParts, pad2, MS_PER_DAY, pickGranularity } from '../../date-range.js';

/**
 * GetRevenueUseCase — Daily qualifying revenue + order counts, aggregated into
 * day/week/month/year buckets with every missing bucket filled with zeros.
 *
 * The repository returns only days that had qualifying orders; this use case
 * walks every IST day in the window so the chart has a continuous x-axis.
 */

function bucketKey(parts, granularity) {
    const { year, month, day } = parts;
    if (granularity === 'year') return `${year}-01-01`;
    if (granularity === 'month') return `${year}-${pad2(month + 1)}-01`;
    if (granularity === 'week') {
        // IST weekday: 0 = Sunday .. 6 = Saturday. Shift to Monday-based.
        const dow = new Date(Date.UTC(year, month, day)).getUTCDay();
        const offsetToMonday = (dow + 6) % 7;
        const monday = new Date(Date.UTC(year, month, day) - offsetToMonday * MS_PER_DAY);
        return `${monday.getUTCFullYear()}-${pad2(monday.getUTCMonth() + 1)}-${pad2(monday.getUTCDate())}`;
    }
    return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

class GetRevenueUseCase {
    constructor(analyticsRepository) {
        this.analyticsRepository = analyticsRepository;
    }

    async buildSeries(from, to, granularity) {
        const dailyRows = await this.analyticsRepository.getRevenueDaily(from, to);
        const byDay = new Map(dailyRows.map((row) => [row.day, row]));
        const buckets = new Map();
        const order = [];

        let cursor = new Date(from.getTime());
        while (cursor.getTime() < to.getTime()) {
            const parts = toIstParts(cursor);
            const key = bucketKey(parts, granularity);
            if (!buckets.has(key)) {
                buckets.set(key, {
                    date: key,
                    revenue: 0,
                    grossRevenue: 0,
                    refunds: 0,
                    netRevenue: 0,
                    orders: 0,
                });
                order.push(key);
            }

            const dayKey = `${parts.year}-${pad2(parts.month + 1)}-${pad2(parts.day)}`;
            const row = byDay.get(dayKey);
            if (row) {
                const bucket = buckets.get(key);
                const gross = Number(row.grossRevenue ?? row.revenue) || 0;
                const refunds = Number(row.refunds) || 0;
                bucket.revenue += gross;
                bucket.grossRevenue += gross;
                bucket.refunds += refunds;
                bucket.netRevenue += Number(row.netRevenue ?? (gross - refunds)) || 0;
                bucket.orders += Number(row.orders) || 0;
            }

            cursor = new Date(cursor.getTime() + MS_PER_DAY);
        }
        return order.map((key) => buckets.get(key));
    }

    async execute({ from, to, previousFrom, previousTo, granularity, compare = false }) {
        try {
            const resolvedGranularity = granularity || pickGranularity(from, to);
            const points = await this.buildSeries(from, to, resolvedGranularity);
            if (!compare) return { granularity: resolvedGranularity, points };

            const previousPoints = await this.buildSeries(previousFrom, previousTo, resolvedGranularity);
            const comparedPoints = points.map((point, index) => ({
                ...point,
                previousNetRevenue: previousPoints[index]?.netRevenue ?? null,
                previousOrders: previousPoints[index]?.orders ?? null,
            }));

            return {
                granularity: resolvedGranularity,
                points: comparedPoints,
                comparison: {
                    from: previousFrom.toISOString(),
                    to: previousTo.toISOString(),
                    points: previousPoints,
                },
            };
        } catch (error) {
            logger.error('[ANALYTICS_REVENUE_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default GetRevenueUseCase;