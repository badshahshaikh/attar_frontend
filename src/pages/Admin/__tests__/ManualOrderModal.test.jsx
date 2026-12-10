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
import { createCustomer, fetchCustomers } from '../../../services/adminUserService';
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

        fireEvent.submit(screen.getByRole('form'));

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

    it('switches between the existing and new customer segmented control', async () => {
        render(<ManualOrderModal onClose={vi.fn()} onCreated={vi.fn()} />);

        fireEvent.click(screen.getByRole('tab', { name: 'New customer' }));
        expect(screen.getByLabelText('Full name', { selector: '#field-new-fullName' })).toBeInTheDocument();
        expect(screen.queryByLabelText('Search by name, phone or email')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: 'Existing customer' }));
        expect(screen.getByLabelText('Search by name, phone or email')).toBeInTheDocument();
        expect(screen.queryByLabelText('Full name', { selector: '#field-new-fullName' })).not.toBeInTheDocument();
    });

    it('shows duplicate customer errors under the matching field with a recovery action', async () => {
        createCustomer.mockRejectedValue(new Error('A customer with this phone number already exists'));
        render(<ManualOrderModal onClose={vi.fn()} onCreated={vi.fn()} />);

        fireEvent.click(screen.getByRole('tab', { name: 'New customer' }));
        fireEvent.change(screen.getByLabelText('Full name', { selector: '#field-new-fullName' }), { target: { value: 'ZZ Test Duplicate' } });
        fireEvent.change(screen.getByLabelText('Phone', { selector: '#field-new-phone' }), { target: { value: '9876543210' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save customer' }));

        const error = await screen.findByText('A customer with this phone number already exists');
        expect(error.closest('label')).toHaveTextContent('Phone');
        expect(screen.getByRole('button', { name: 'Use existing customer' })).toBeInTheDocument();
    });

    it('caps the quantity stepper at the available stock', async () => {
        render(<ManualOrderModal onClose={vi.fn()} onCreated={vi.fn()} />);

        const product = await screen.findByText('Oud Attar');
        fireEvent.click(product.closest('button'));

        const increase = screen.getByRole('button', { name: 'Increase quantity' });
        fireEvent.click(increase);
        fireEvent.click(increase);
        fireEvent.click(increase);
        expect(screen.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue(4);
        expect(increase).toBeDisabled();
        expect(screen.getByText(/Low stock/)).toBeInTheDocument();
    });

    it('shows summary values that match the existing calculation', async () => {
        render(<ManualOrderModal onClose={vi.fn()} onCreated={vi.fn()} />);

        const product = await screen.findByText('Oud Attar');
        fireEvent.click(product.closest('button'));
        fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

        fireEvent.change(screen.getByLabelText(/Discount/, { selector: '#field-discount' }), { target: { value: '100' } });
        fireEvent.change(screen.getByLabelText(/Tax/, { selector: '#field-tax' }), { target: { value: '20' } });
        fireEvent.change(screen.getByLabelText(/Shipping/, { selector: '#field-shipping' }), { target: { value: '30' } });

        const summary = screen.getByRole('complementary', { name: 'Order summary' });
        expect(within(summary).getByText('₹900.00')).toBeInTheDocument();
        expect(within(summary).getByText('₹850.00')).toBeInTheDocument();
        expect(within(summary).getByText('2')).toBeInTheDocument();
    });
});
