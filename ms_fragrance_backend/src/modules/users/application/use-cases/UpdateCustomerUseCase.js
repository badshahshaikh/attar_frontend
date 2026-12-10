import AppError from '../../../../core/errors/AppError.js';
import { toCustomer } from '../../user.mapper.js';
import { mapCustomerUniqueViolation } from '../../unique-violation.js';

class UpdateCustomerUseCase {
    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(id, payload) {
        const existingByEmail = payload.email
            ? await this.userRepository.findByEmail(payload.email)
            : null;
        if (existingByEmail && Number(existingByEmail.id) !== Number(id)) {
            throw new AppError('A customer with this email already exists', 409, 'EMAIL_TAKEN');
        }

        const existingByPhone = await this.userRepository.findByPhone(payload.phone);
        if (existingByPhone && Number(existingByPhone.id) !== Number(id)) {
            throw new AppError('A customer with this phone number already exists', 409, 'PHONE_TAKEN');
        }

        try {
            const customer = await this.userRepository.updateCustomer(id, payload);
            if (!customer) throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
            return toCustomer(customer);
        } catch (error) {
            if (error.statusCode === 404 || error.statusCode === 409) throw error;
            const duplicate = mapCustomerUniqueViolation(error);
            if (duplicate) throw duplicate;
            throw error;
        }
    }
}

export default UpdateCustomerUseCase;
