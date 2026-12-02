import { createAnalyticsRepository } from './analytics.repository.js';
import { createAnalyticsController } from './analytics.controller.js';
import { createAnalyticsRouter } from './analytics.routes.js';
import GetSummaryUseCase from './application/use-cases/GetSummaryUseCase.js';
import GetRevenueUseCase from './application/use-cases/GetRevenueUseCase.js';
import GetOrderStatusUseCase from './application/use-cases/GetOrderStatusUseCase.js';
import GetCustomersUseCase from './application/use-cases/GetCustomersUseCase.js';
import GetProductsUseCase from './application/use-cases/GetProductsUseCase.js';
import GetRefundsUseCase from './application/use-cases/GetRefundsUseCase.js';

import databaseModule from '../../infrastructure/database/postgres-database.js';

/**
 * AnalyticsContainer — Dependency injection container for the admin analytics
 * module. Mirrors the returns container: repository built on the shared query
 * plumbing, read-only use cases on top, then controller and router.
 */
function createAnalyticsContainer(dependencies = {}) {
    const database = dependencies.database || databaseModule;
    const query = dependencies.query || database.query;

    const analyticsRepository = createAnalyticsRepository({ query });

    const getSummaryUseCase = new GetSummaryUseCase(analyticsRepository);
    const getRevenueUseCase = new GetRevenueUseCase(analyticsRepository);
    const getOrderStatusUseCase = new GetOrderStatusUseCase(analyticsRepository);
    const getCustomersUseCase = new GetCustomersUseCase(analyticsRepository);
    const getProductsUseCase = new GetProductsUseCase(analyticsRepository);
    const getRefundsUseCase = new GetRefundsUseCase(analyticsRepository);

    const analyticsController = createAnalyticsController({
        getSummaryUseCase,
        getRevenueUseCase,
        getOrderStatusUseCase,
        getCustomersUseCase,
        getProductsUseCase,
        getRefundsUseCase,
    });

    const analyticsRouter = createAnalyticsRouter(analyticsController);

    return Object.freeze({
        analyticsRouter,
        analyticsRepository,
        getSummaryUseCase,
        getRevenueUseCase,
        getOrderStatusUseCase,
        getCustomersUseCase,
        getProductsUseCase,
        getRefundsUseCase,
    });
}

export { createAnalyticsContainer };