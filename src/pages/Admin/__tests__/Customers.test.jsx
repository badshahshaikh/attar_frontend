import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Customers from '../Customers';
import CustomerDetails from '../CustomerDetails';
import {
    createCustomer,
    fetchCustomer,
    fetchCustomerOrders,
    fetchCustomers,
    updateCustomer
} from '../../../services/adminUserService';

vi.mock('../../../services/adminUserService', () => ({
    createCustomer: vi.fn(),
    fetchCustomer: vi.fn(),
    fetchCustomerOrders: vi.fn(),
    fetchCustomers: vi.fn(),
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
    updatedAt: '2026-01-10T00:00:00Z',
    orderCount: 3,
    totalOrderValue: 12500,
    billingAddress: null,
    shippingAddress: null
};

const defaultList = {
    customers: [baseCustomer],
    pagination: { totalCustomers: 1, page: 1, totalPages: 1 }
};

const renderRoutes = (entries) => render(
    <MemoryRouter initialEntries={entries}>
        <Routes>
            <Route path="/admin/customers" element={<Customers />} />
            <Route path="/admin/customers/:id" element={<CustomerDetails />} />
        </Routes>
    </MemoryRouter>
);

const renderApp = async (entries = ['/admin/customers'], firstList = defaultList, waitForData = true) => {
    vi.clearAllMocks();
    fetchCustomers.mockResolvedValue(firstList);
    fetchCustomer.mockResolvedValue({ customer: baseCustomer });
    fetchCustomerOrders.mockResolvedValue({ orders: [], pagination: { totalOrders: 0, page: 1, totalPages: 0 } });
    renderRoutes(entries);
    if (waitForData) {
        await waitFor(() => expect(screen.getByText('ZZ Test Customer')).toBeInTheDocument());
    }
};

describe('admin customer management', () => {
    beforeEach(() => {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1440 });
    });

    afterEach(() => {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1440 });
    });

    it('renders the customers list header and Add Customer button', async () => {
        await renderApp();

        expect(screen.getByRole('heading', { name: 'Customer Management' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Add Customer' })).toBeInTheDocument();
    });

    it('opens the add customer form in the shared pop-up', async () => {
        await renderApp();

        fireEvent.click(screen.getByRole('button', { name: 'Add Customer' }));
        const dialog = await screen.findByRole('dialog', { name: 'Add Customer' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(screen.getByLabelText('Full Name *')).toBeInTheDocument();
        expect(screen.getByLabelText('Phone *')).toBeInTheDocument();
        expect(screen.getByLabelText('Email (optional)')).toBeInTheDocument();
    });

    it('creates a customer through the mocked service', async () => {
        await renderApp();
        createCustomer.mockResolvedValue({});

        fireEvent.click(screen.getByRole('button', { name: 'Add Customer' }));
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'ZZ Test New Customer' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.click(screen.getByRole('checkbox', { name: /Customer will set a password later/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() =>
            expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'ZZ Test New Customer',
                phone: '9876543210',
                email: '',
                password: undefined
            }))
        );
    });

    it('navigates to the customer details page from the list', async () => {
        await renderApp();

        fireEvent.click(screen.getByRole('button', { name: 'View' }));
        await waitFor(() => expect(screen.getByRole('heading', { name: 'ZZ Test Customer' })).toBeInTheDocument());
        expect(screen.getByText('Customer #17')).toBeInTheDocument();
    });

    it('edits a customer from the list row', async () => {
        await renderApp();
        updateCustomer.mockResolvedValue({});

        fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
        await waitFor(() => expect(screen.getByRole('dialog', { name: 'Edit Customer' })).toBeInTheDocument());
        expect(screen.getByLabelText('Full Name *')).toHaveValue('ZZ Test Customer');
    });

    it('shows the empty state when there are no customers', async () => {
        await renderApp(['/admin/customers'], { customers: [], pagination: { totalCustomers: 0, page: 1, totalPages: 0 } }, false);

        await waitFor(() => expect(screen.getByRole('heading', { name: 'No customers found' })).toBeInTheDocument());
        expect(screen.getByText('Try another search or filter.')).toBeInTheDocument();
    });

    it('shows a no-results state with Clear filters when filters are active', async () => {
        await renderApp(['/admin/customers'], defaultList, false);

        fetchCustomers.mockResolvedValueOnce({ customers: [], pagination: { totalCustomers: 0, page: 1, totalPages: 0 } });
        fireEvent.change(screen.getByRole('searchbox', { name: /Search customers/ }), { target: { value: 'zzz' } });
        await waitFor(() => expect(fetchCustomers).toHaveBeenCalledWith(expect.objectContaining({ search: 'zzz' })));
        await waitFor(() => expect(screen.getByRole('heading', { name: 'No customers match your filters' })).toBeInTheDocument());

        fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
        await waitFor(() => expect(fetchCustomers).toHaveBeenCalledWith(expect.objectContaining({ search: '' })));
    });

    it('shows skeleton rows while loading', async () => {
        let resolveCustomers;
        fetchCustomers.mockImplementation(() => new Promise(resolve => { resolveCustomers = resolve; }));
        renderRoutes(['/admin/customers']);

        expect(screen.getByRole('table', { name: 'Customers' })).toHaveAttribute('aria-busy', 'true');
        await waitFor(() => expect(fetchCustomers).toHaveBeenCalledTimes(1));

        act(() => resolveCustomers({ customers: [baseCustomer], pagination: { totalCustomers: 1, page: 1, totalPages: 1 } }));
        fetchCustomers.mockResolvedValue({ customers: [baseCustomer], pagination: { totalCustomers: 1, page: 1, totalPages: 1 } });
        await waitFor(() => expect(screen.getByText('ZZ Test Customer')).toBeInTheDocument());
    });

    it('shows an error state with Retry when loading fails', async () => {
        await renderApp();

        fetchCustomers.mockRejectedValueOnce({ status: 500, message: 'Unable to load customers.' });
        fireEvent.change(screen.getByRole('searchbox', { name: /Search customers/ }), { target: { value: 'x' } });
        await waitFor(() => expect(screen.getAllByText('Unable to load customers.').length).toBeGreaterThanOrEqual(1));
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(fetchCustomers).toHaveBeenCalledTimes(3));
        await waitFor(() => expect(screen.queryByText('Unable to load customers.')).not.toBeInTheDocument());
    });

    it('renders customer cards on mobile', async () => {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
        await renderApp();

        expect(screen.queryByRole('table', { name: 'Customers' })).not.toBeInTheDocument();
        expect(screen.getByText('ZZ Test Customer')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    });
});
