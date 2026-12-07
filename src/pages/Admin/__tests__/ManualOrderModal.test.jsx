import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../services/adminOrderService', () => ({
    createManualOrder: vi.fn(),
    fetchCustomerOrderAddresses: vi.fn(),
}));
vi.mock('../../../services/adminUserService', () => ({
    createCustomer: vi.fn(),
    fetchCustomers: vi.fn(),
}));
vi.mock('../../../services/productService', () => ({
    fetchProductFacets: vi.fn(),
    fetchProducts: vi.fn(),
}));

import { createManualOrder, fetchCustomerOrderAddresses } from '../../../services/adminOrderService';
import { fetchCustomers } from '../../../services/adminUserService';
import { fetchProductFacets, fetchProducts } from '../../../services/productService';
import ManualOrderModal from '../components/ManualOrderModal';

describe('ManualOrderModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        fetchCustomers.mockResolvedValue({
            customers: [{ id: 8, fullName: 'Laila Noor', email: 'laila@example.com', phone: '9876543210' }],
        });
        fetchProductFacets.mockResolvedValue({ categories: ['Attar'] });
        fetchProducts.mockResolvedValue({
            products: [{
                id: 3,
                name: 'Oud Attar',
                price: 500,
                sizePricing: { '6ml': 450 },
                sizes: ['6ml'],
                inStock: true,
                stockQuantity: 4,
            }],
        });
        createManualOrder.mockResolvedValue({ order: { id: 9, orderNumber: 'MSF-ORDER-9' } });
        fetchCustomerOrderAddresses.mockResolvedValue({ addresses: [] });
    });

    it('submits the selected customer, address, variant and quantities for backend pricing', async () => {
        const onCreated = vi.fn();
        render(<ManualOrderModal onClose={vi.fn()} onCreated={onCreated} />);
        const dialog = screen.getByRole('dialog', { name: 'Create manual order' });

        fireEvent.change(within(dialog).getByLabelText('Search by name, phone or email'), {
            target: { value: 'Laila' },
        });
        const customer = await screen.findByText('Laila Noor');
        fireEvent.click(customer.closest('button'));

        const product = await screen.findByText('Oud Attar');
        fireEvent.click(product.closest('button'));
        fireEvent.click(within(dialog).getByRole('button', { name: 'Add product' }));

        for (const [label, value] of [
            ['Address line 1', '12 Carter Road'],
            ['City', 'Mumbai'],
            ['State', 'MH'],
            ['PIN code', '400050'],
        ]) {
            fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
        }

        fireEvent.submit(dialog);

        await waitFor(() => expect(createManualOrder).toHaveBeenCalledWith(expect.objectContaining({
            customerId: 8,
            shippingAddress: expect.objectContaining({
                fullName: 'Laila Noor',
                phone: '9876543210',
                line1: '12 Carter Road',
                postalCode: '400050',
            }),
            items: [{ productId: 3, size: '6ml', quantity: 1 }],
            paymentMethod: 'cod',
            paymentStatus: 'unpaid',
        })));
        expect(onCreated).toHaveBeenCalledWith({ id: 9, orderNumber: 'MSF-ORDER-9' });
    });
});
