import { toAdminOrderDetail } from '../../order.mapper.js';

class CreateManualOrderUseCase {
    constructor({ customerService, orderRepository }) {
        this.customerService = customerService;
        this.orderRepository = orderRepository;
    }

    async execute(payload) {
        const created = await this.customerService.createManualOrder(payload.customerId, payload);
        const row = await this.orderRepository.findByIdAdmin(created.id);
        return toAdminOrderDetail(row);
    }

    async getCustomerAddresses(customerId) {
        const customer = await this.orderRepository.findCustomerForManualOrder({ id: customerId });
        if (!customer) return null;
        return this.customerService.listAddresses(customerId);
    }
}

export default CreateManualOrderUseCase;
