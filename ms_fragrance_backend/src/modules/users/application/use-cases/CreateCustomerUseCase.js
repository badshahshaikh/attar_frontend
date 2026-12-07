import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import AppError from '../../../../core/errors/AppError.js';
import { logger } from '../../../../shared/logging/logger.js';
import { toCustomer } from '../../user.mapper.js';

const BCRYPT_ROUNDS = 12;
const UNIQUE_VIOLATION = '23505';

/**
 * CreateCustomerUseCase - Business logic for admin creating a customer
 *
 * Responsibilities:
 * - Validate input (done by validator)
 * - Hash password using bcrypt (same as auth registration)
 * - Insert customer with role='customer'
 * - Handle duplicate email/phone with 409
 * - Never return password hash
 * - Audit-friendly created_at
 */
class CreateCustomerUseCase {
    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(payload) {
        try {
            // Check for existing email (case-insensitive)
            if (payload.email) {
                const existingByEmail = await this.userRepository.findByEmail(payload.email);
                if (existingByEmail) {
                    throw new AppError('A customer with this email already exists', 409, 'EMAIL_TAKEN');
                }
            }

            // Check for existing phone
            const existingByPhone = await this.userRepository.findByPhone(payload.phone);
            if (existingByPhone) {
                throw new AppError('A customer with this phone number already exists', 409, 'PHONE_TAKEN');
            }

            const passwordHash = payload.password
                ? await bcrypt.hash(payload.password, BCRYPT_ROUNDS)
                : await bcrypt.hash(randomUUID() + Date.now().toString(), BCRYPT_ROUNDS);

            const customer = await this.userRepository.createCustomer({
                passwordHash,
                ...payload,
            });

            return toCustomer(customer);
        } catch (error) {
            if (error.statusCode === 409) throw error;

            if (error.code === UNIQUE_VIOLATION) {
                const detail = error.detail || '';
                if (detail.includes('email')) {
                    throw new AppError('A customer with this email already exists', 409, 'EMAIL_TAKEN');
                }
                if (detail.includes('phone')) {
                    throw new AppError('A customer with this phone number already exists', 409, 'PHONE_TAKEN');
                }
            }

            logger.error('[CREATE_CUSTOMER_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default CreateCustomerUseCase;
