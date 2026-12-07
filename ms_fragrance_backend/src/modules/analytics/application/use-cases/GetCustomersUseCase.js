import { logger } from '../../../../shared/logging/logger.js';
import { runWithConcurrency } from '../../../../shared/concurrency/run-with-concurrency.js';
import { aggregateDaily } from '../../series.js';
import { pickGranularity } from '../../date-range.js';

/**
 * GetCustomersUseCase — Customer analytics for a window.
 *
 * - new: registrations in the window (users.created_at, role='customer').
 * - firstTimeBuyers / repeatBuyers: among customers with a qualifying order in
 *   the window; repeat = a qualifying order before the window OR 2+ in it.
 *   Guest orders (user_id NULL) are excluded by the repository.
 * - growth: new registrations per bucket (zero-filled).
 * - top: top customers by qualifying revenue.
 */
class GetCustomersUseCase {
    constructor(analyticsRepository) {
        this.analyticsRepository = analyticsRepository;
    }

    async execute({ from, to, granularity, limit }) {
        try {
            const resolvedGranularity = granularity || pickGranularity(from, to);
            const [newCustomers, buyerStats, daily, top] = await runWithConcurrency([
                () => this.analyticsRepository.getNewCustomers(from, to),
                () => this.analyticsRepository.getCustomerBuyerStats(from, to),
                () => this.analyticsRepository.getNewCustomersDaily(from, to),
                () => this.analyticsRepository.getTopCustomers(from, to, limit),
            ], 2);

            return {
                new: newCustomers,
                firstTimeBuyers: buyerStats.firstTimeBuyers,
                repeatBuyers: buyerStats.repeatBuyers,
                growth: aggregateDaily(daily, from, to, resolvedGranularity, 'new'),
                top,
            };
        } catch (error) {
            logger.error('[ANALYTICS_CUSTOMERS_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default GetCustomersUseCase;