import { logger } from '../../../../shared/logging/logger.js';

class AiFillProductUseCase {
    constructor(productAiService) {
        this.productAiService = productAiService;
    }

    async execute({ name, requestId } = {}) {
        try {
            return await this.productAiService.generateProductData(name, { requestId });
        } catch (error) {
            logger.error('[AI_FILL_PRODUCT_ERROR]', {
                requestId: requestId || null,
                // The product name is operator-supplied user data; log its
                // length instead of its content.
                nameLength: name ? String(name).length : 0,
                errorMessage: error.message
            });

            throw error;
        }
    }
}

export default AiFillProductUseCase;