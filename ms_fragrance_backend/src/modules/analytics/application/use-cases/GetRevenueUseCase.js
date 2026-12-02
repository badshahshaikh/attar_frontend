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

    async execute({ from, to, granularity }) {
        try {
            const resolvedGranularity = granularity || pickGranularity(from, to);
            const dailyRows = await this.analyticsRepository.getRevenueDaily(from, to);
            const byDay = new Map(dailyRows.map((row) => [row.day, row]));

            const buckets = new Map();
            const order = [];

            let cursor = new Date(from.getTime());
            while (cursor.getTime() < to.getTime()) {
                const parts = toIstParts(cursor);
                const key = bucketKey(parts, resolvedGranularity);
                if (!buckets.has(key)) {
                    buckets.set(key, { date: key, revenue: 0, orders: 0 });
                    order.push(key);
                }

                const dayKey = `${parts.year}-${pad2(parts.month + 1)}-${pad2(parts.day)}`;
                const row = byDay.get(dayKey);
                if (row) {
                    const bucket = buckets.get(key);
                    bucket.revenue += row.revenue;
                    bucket.orders += row.orders;
                }

                cursor = new Date(cursor.getTime() + MS_PER_DAY);
            }

            return {
                granularity: resolvedGranularity,
                points: order.map((key) => buckets.get(key)),
            };
        } catch (error) {
            logger.error('[ANALYTICS_REVENUE_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default GetRevenueUseCase;