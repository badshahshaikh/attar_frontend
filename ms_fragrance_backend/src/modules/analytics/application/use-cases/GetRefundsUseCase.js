import { logger } from '../../../../shared/logging/logger.js';

/**
 * GetRefundsUseCase — Refund total + count by refunded_at within the window.
 */
class GetRefundsUseCase {
    constructor(analyticsRepository) {
        this.analyticsRepository = analyticsRepository;
    }

    async execute({ from, to }) {
        try {
            return await this.analyticsRepository.getRefunds(from, to);
        } catch (error) {
            logger.error('[ANALYTICS_REFUNDS_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default GetRefundsUseCase;