import { validateCustomerListQuery, validateCreateCustomer } from './users.validator.js';
import { logger } from '../../shared/logging/logger.js';

/**
 * Users controller - Presentation layer for the registered users (customers)
 * admin endpoint. Mirrors the products controller conventions.
 */
function createUsersController({ getCustomersUseCase, createCustomerUseCase }) {
    return {
        async list(req, res) {
            try {
                const filters = validateCustomerListQuery(req.query);
                const result = await getCustomersUseCase.execute(filters);
                res.json(result);
            } catch (error) {
                logger.error('[CUSTOMER_LIST_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to fetch customers';
                res.status(statusCode).json({ error: message });
            }
        },

        async create(req, res) {
            let payload;
            try {
                payload = validateCreateCustomer(req.body);
            } catch (error) {
                return res.status(400).json({ error: error.message });
            }

            try {
                const customer = await createCustomerUseCase.execute(payload);
                res.status(201).json({ customer });
            } catch (error) {
                logger.error('[CREATE_CUSTOMER_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to create customer';
                res.status(statusCode).json({ error: message });
            }
        }
    };
}

export { createUsersController };
