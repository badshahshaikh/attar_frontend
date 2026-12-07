import AppError from '../../../../core/errors/AppError.js';
import { toCustomerOrder } from '../../user.mapper.js';

class GetCustomerOrdersUseCase {
    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(id, filters) {
        const customer = await this.userRepository.findCustomerById(id);
        if (!customer) throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
        const result = await this.userRepository.findCustomerOrders(id, filters);
        const total = Number(result.total) || 0;
        const totalPages = Math.ceil(total / filters.limit);
        return {
            orders: result.rows.map(toCustomerOrder),
            pagination: {
                page: filters.page,
                limit: filters.limit,
                totalOrders: total,
                totalPages,
                hasNextPage: filters.page < totalPages,
                hasPreviousPage: filters.page > 1
            }
        };
    }
}

export default GetCustomerOrdersUseCase;
