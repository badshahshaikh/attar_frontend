import { logger } from '../../../../shared/logging/logger.js';

/**
 * GetOrderStatusUseCase — Order counts per status across ALL orders in the
 * window (operational view, not restricted to paid orders).
 */
class GetOrderStatusUseCase {
    constructor(analyticsRepository) {
        this.analyticsRepository = analyticsRepository;
    }

    async execute({ from, to }) {
        try {
            const breakdown = await this.analyticsRepository.getOrderStatusCounts(from, to);
            return { breakdown };
        } catch (error) {
            logger.error('[ANALYTICS_ORDER_STATUS_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default GetOrderStatusUseCase;