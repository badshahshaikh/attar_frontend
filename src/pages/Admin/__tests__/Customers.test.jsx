import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Customers from '../Customers';
import { fetchCustomer, fetchCustomerOrders, fetchCustomers } from '../../../services/adminUserService';

vi.mock('../../../services/adminUserService', () => ({
    createCustomer: vi.fn(),
    fetchCustomer: vi.fn(),
    fetchCustomerOrders: vi.fn(),
    fetchCustomers: vi.fn(),
    updateCustomer: vi.fn()
}));

const customer = {
    id: 12,
    fullName: 'Aisha Khan',
    email: '',
    phone: '9876543210',
    alternatePhone: '',
    status: 'active',
    notes: '',
    registeredAt: '2026-01-01T00:00:00Z'
};

describe('admin customer management', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        fetchCustomers.mockResolvedValue({
            customers: [customer],
            pagination: { totalCustomers: 1, page: 1, totalPages: 1 }
        });
        fetchCustomer.mockResolvedValue({
            customer: {
                ...customer,
                billingAddress: null,
                shippingAddress: null,
                orderCount: 0,
                totalOrderValue: 0,
                orders: []
            }
        });
        fetchCustomerOrders.mockResolvedValue({
            orders: [],
            pagination: { totalOrders: 0, page: 1, totalPages: 0 }
        });
    });

    it('opens customer details with order summary and history', async () => {
        render(<Customers />);
        fireEvent.click(await screen.findByRole('button', { name: 'Aisha Khan' }));

        expect(await screen.findByRole('dialog', { name: 'Aisha Khan' })).toBeInTheDocument();
        expect(screen.getByText('Orders:')).toBeInTheDocument();
        expect(screen.getByText('No orders yet.')).toBeInTheDocument();
        expect(fetchCustomerOrders).toHaveBeenCalledWith(12, { page: 1, limit: 10 });
    });

    it('opens the complete customer creation form', async () => {
        render(<Customers />);
        fireEvent.click(screen.getByRole('button', { name: 'Add Customer' }));

        expect(await screen.findByRole('dialog', { name: 'Add Customer' })).toBeInTheDocument();
        expect(screen.getByLabelText('Email (optional)')).toBeInTheDocument();
        expect(screen.getByLabelText('Billing street address')).toBeInTheDocument();
    });
});
