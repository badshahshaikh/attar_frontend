import AppError from '../../../../core/errors/AppError.js';
import { toCustomerDetails, toCustomerOrder } from '../../user.mapper.js';

class GetCustomerDetailsUseCase {
    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(id) {
        const result = await this.userRepository.findCustomerDetailsById(id);
        if (!result) throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
        return toCustomerDetails({
            ...result,
            orders: result.orders.map(toCustomerOrder)
        });
    }
}

export default GetCustomerDetailsUseCase;
