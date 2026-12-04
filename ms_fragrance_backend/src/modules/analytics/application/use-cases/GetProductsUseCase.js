import { logger } from '../../../../shared/logging/logger.js';
import { runWithConcurrency } from '../../../../shared/concurrency/run-with-concurrency.js';

/**
 * GetProductsUseCase — Product / inventory analytics for a window.
 *
 * - best / worst: by quantity sold in qualifying orders (worst only includes
 *   products that sold at least once, which is every grouped row).
 * - categories: units + revenue by products.category; deleted products
 *   (product_id NULL) fall under "Uncategorized". Never uses fragrance fields.
 * - lowStock / outOfStock: current stock, not windowed.
 */
class GetProductsUseCase {
    constructor(analyticsRepository) {
        this.analyticsRepository = analyticsRepository;
    }

    async execute({ from, to, limit, lowStockThreshold }) {
        try {
            const [best, worst, categories, lowStock, outOfStock] = await runWithConcurrency([
                () => this.analyticsRepository.getProductSales(from, to, { limit, order: 'desc' }),
                () => this.analyticsRepository.getProductSales(from, to, { limit, order: 'asc' }),
                () => this.analyticsRepository.getCategorySales(from, to),
                () => this.analyticsRepository.getLowStock(lowStockThreshold),
                () => this.analyticsRepository.getOutOfStock(),
            ], 2);

            return { best, worst, categories, lowStock, outOfStock };
        } catch (error) {
            logger.error('[ANALYTICS_PRODUCTS_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default GetProductsUseCase;