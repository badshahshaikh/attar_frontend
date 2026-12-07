import {
    validateCustomerListQuery,
    validateCustomerOrdersQuery,
    validateCreateCustomer,
    validateUpdateCustomer
} from './users.validator.js';
import { logger } from '../../shared/logging/logger.js';

/**
 * Users controller - Presentation layer for the registered users (customers)
 * admin endpoint. Mirrors the products controller conventions.
 */
function createUsersController({
    getCustomersUseCase,
    createCustomerUseCase,
    getCustomerDetailsUseCase,
    updateCustomerUseCase,
    getCustomerOrdersUseCase
}) {
    const parseCustomerId = (value) => {
        if (!/^\d+$/.test(String(value || ''))) {
            const error = new Error('Invalid customer ID');
            error.statusCode = 400;
            error.isOperational = true;
            throw error;
        }
        return value;
    };

    const handleError = (res, error, fallbackMessage) => {
        const statusCode = error.statusCode || 500;
        const message = error.isOperational ? error.message : fallbackMessage;
        res.status(statusCode).json({ error: message });
    };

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
                handleError(res, error, 'Failed to create customer');
            }
        },

        async get(req, res) {
            try {
                const customer = await getCustomerDetailsUseCase.execute(parseCustomerId(req.params.id));
                res.json({ customer });
            } catch (error) {
                handleError(res, error, 'Failed to fetch customer');
            }
        },

        async update(req, res) {
            let payload;
            try {
                payload = validateUpdateCustomer(req.body);
            } catch (error) {
                return res.status(400).json({ error: error.message });
            }
            try {
                const customer = await updateCustomerUseCase.execute(parseCustomerId(req.params.id), payload);
                res.json({ customer });
            } catch (error) {
                handleError(res, error, 'Failed to update customer');
            }
        },

        async orders(req, res) {
            try {
                const id = parseCustomerId(req.params.id);
                const filters = validateCustomerOrdersQuery(req.query);
                const result = await getCustomerOrdersUseCase.execute(id, filters);
                res.json(result);
            } catch (error) {
                handleError(res, error, 'Failed to fetch customer orders');
            }
        }
    };
}

export { createUsersController };
