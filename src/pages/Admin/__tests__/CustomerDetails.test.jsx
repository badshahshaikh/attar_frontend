import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CustomerDetails from '../CustomerDetails';
import {
    fetchCustomer,
    fetchCustomerOrders,
    updateCustomer
} from '../../../services/adminUserService';

vi.mock('../../../services/adminUserService', () => ({
    fetchCustomer: vi.fn(),
    fetchCustomerOrders: vi.fn(),
    updateCustomer: vi.fn()
}));

const baseCustomer = {
    id: 17,
    fullName: 'ZZ Test Customer',
    email: 'zztest@example.com',
    phone: '9876543210',
    alternatePhone: '',
    status: 'active',
    notes: '',
    registeredAt: '2026-01-10T00:00:00Z',
    updatedAt: '2026-01-11T00:00:00Z',
    orderCount: 3,
    totalOrderValue: 12500,
    billingAddress: null,
    shippingAddress: null
};

const renderPage = (entries = ['/admin/customers/17']) => {
    vi.clearAllMocks();
    fetchCustomer.mockResolvedValue({ customer: baseCustomer });
    fetchCustomerOrders.mockResolvedValue({ orders: [], pagination: { totalOrders: 0, page: 1, totalPages: 0 } });

    return render(
        <MemoryRouter initialEntries={entries}>
            <Routes>
                <Route path="/admin/customers/:id" element={<CustomerDetails />} />
            </Routes>
        </MemoryRouter>
    );
};

describe('customer details page', () => {
    it('shows loading state while fetching', async () => {
        let resolveCustomer;
        fetchCustomer.mockImplementation(() => new Promise(resolve => { resolveCustomer = resolve; }));

        renderPage();

        await waitFor(() => expect(screen.getByText(/Loading customer/)).toBeInTheDocument());

        act(() => resolveCustomer({ customer: baseCustomer }));
        await waitFor(() => expect(screen.getByRole('heading', { name: 'ZZ Test Customer' })).toBeInTheDocument());
        fetchCustomer.mockResolvedValue({ customer: baseCustomer });
    });

    it('renders name, status badge, stat cards, contacts and addresses', async () => {
        renderPage();

        expect(screen.getByRole('heading', { name: 'ZZ Test Customer' })).toBeInTheDocument();
        expect(screen.getByText('Customer #17')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Edit customer' })).toBeInTheDocument();

        expect(screen.getByText('Active')).toBeInTheDocument();
        expect(screen.querySelector('.status-badge--active')).toBeInTheDocument();

        expect(screen.getByText('Orders')).toBeInTheDocument();
        expect(screen.getByText('3')).toBeInTheDocument();
        expect(screen.getByText('Total spent')).toBeInTheDocument();
        expect(screen.getByText('₹12,500')).toBeInTheDocument();
        expect(screen.getByText('Last order')).toBeInTheDocument();
        expect(screen.getByText('—')).toBeInTheDocument();

        expect(screen.getByText('zztest@example.com')).toBeInTheDocument();
        expect(screen.getByText('9876543210')).toBeInTheDocument();
        expect(screen.getByText('Not provided')).toBeInTheDocument();
        expect(screen.getByText('None')).toBeInTheDocument();
        expect(screen.getByText('No orders yet.')).toBeInTheDocument();
    });

    it('renders order history with pagination', async () => {
        fetchCustomerOrders.mockResolvedValueOnce({
            orders: [{ id: 91, orderNumber: 'MSF-001', status: 'delivered', createdAt: '2026-02-01T00:00:00Z', total: 850 }],
            pagination: { totalOrders: 1, page: 1, totalPages: 1 }
        });

        renderPage();

        await waitFor(() => expect(screen.getByText('MSF-001')).toBeInTheDocument());
        expect(screen.getByText('₹850')).toBeInTheDocument();
        expect(screen.getByText(/Page 1 of 1/)).toBeInTheDocument();
    });

    it('opens the edit form from the Edit button and saves', async () => {
        updateCustomer.mockResolvedValue({});

        renderPage();

        fireEvent.click(screen.getByRole('button', { name: 'Edit customer' }));
        await waitFor(() => expect(screen.getByRole('dialog', { name: 'Edit Customer' })).toBeInTheDocument());
        expect(screen.getByLabelText('Full Name *')).toHaveValue('ZZ Test Customer');

        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'ZZ Test Customer Edited' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save Customer' }));

        await waitFor(() =>
            expect(updateCustomer).toHaveBeenCalledWith(17, expect.objectContaining({ fullName: 'ZZ Test Customer Edited' }))
        );
    });

    it('shows not-found state for a missing customer', async () => {
        fetchCustomer.mockRejectedValueOnce({ status: 404, message: 'Not found' });

        renderPage();

        await waitFor(() => expect(screen.getByRole('heading', { name: 'Customer not found' })).toBeInTheDocument());
        expect(screen.getByText(/Customer #17 no longer exists/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Back to customers' })).toBeInTheDocument();
    });

    it('shows an error state with Retry when loading fails', async () => {
        fetchCustomer.mockRejectedValueOnce({ status: 500, message: 'Unable to load customer details.' });

        renderPage();

        await waitFor(() => expect(screen.getByText('Unable to load customer details.')).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(fetchCustomer).toHaveBeenCalledTimes(2));
    });
});
