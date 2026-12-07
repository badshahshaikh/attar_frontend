import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../../services/adminOrderService', () => ({
    createManualOrder: vi.fn(),
    fetchOrders: vi.fn(),
    fetchOrderDetails: vi.fn(),
    fetchCustomerOrderAddresses: vi.fn(),
    updateOrderStatus: vi.fn(),
    downloadInvoice: vi.fn(),
}));
vi.mock('../../../services/adminUserService', () => ({
    createCustomer: vi.fn(),
    fetchCustomers: vi.fn(),
}));
vi.mock('../../../services/productService', () => ({
    fetchProductFacets: vi.fn(),
    fetchProducts: vi.fn(),
}));

import * as orderService from '../../../services/adminOrderService';
import { fetchCustomerOrderAddresses } from '../../../services/adminOrderService';
import { fetchCustomers } from '../../../services/adminUserService';
import { fetchProductFacets, fetchProducts } from '../../../services/productService';
import Orders from '../Orders';

const makeOrder = (overrides = {}) => ({
    id: 1,
    orderNumber: 'ORD-1001',
    customerName: 'Ayesha Khan',
    customerEmail: 'ayesha@example.com',
    customerPhone: '9876543210',
    contactPhone: '',
    orderDate: '2026-10-01T12:00:00.000Z',
    total: 123456.78,
    paymentStatus: 'paid',
    status: 'delivered',
    ...overrides,
});

const orders = [
    makeOrder(),
    makeOrder({
        id: 2,
        orderNumber: 'ORD-1002',
        customerName: 'Bilal Ahmed',
        customerEmail: 'bilal@example.com',
        customerPhone: '',
        contactPhone: '9123456780',
        orderDate: '2026-10-02T12:00:00.000Z',
        total: 999,
        paymentStatus: 'unpaid',
        status: 'shipped',
    }),
];

const listPayload = {
    orders,
    pagination: {
        page: 1,
        limit: 10,
        totalOrders: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
    },
};

const detailOrder = {
    ...orders[0],
    items: [],
    shippingAddress: null,
    subtotal: 123456.78,
    shipping: 0,
    updatedAt: '2026-10-02T12:00:00.000Z',
};

const renderPage = () => render(<Orders />);

describe('Orders admin page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        orderService.fetchOrders.mockResolvedValue(listPayload);
        orderService.fetchOrderDetails.mockResolvedValue({ order: detailOrder });
        fetchCustomerOrderAddresses.mockResolvedValue({ addresses: [] });
        fetchCustomers.mockResolvedValue({ customers: [] });
        fetchProductFacets.mockResolvedValue({ categories: [] });
        fetchProducts.mockResolvedValue({ products: [] });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('renders orders through DataTable with the existing columns', async () => {
        renderPage();

        const table = await screen.findByRole('table', { name: 'Orders' });
        expect(within(table).getByRole('columnheader', { name: 'Order #' })).toBeInTheDocument();
        expect(within(table).getByRole('columnheader', { name: 'Customer' })).toBeInTheDocument();
        expect(within(table).getByRole('columnheader', { name: 'Contact' })).toBeInTheDocument();
        expect(within(table).getByRole('columnheader', { name: 'Date' })).toBeInTheDocument();
        expect(within(table).getByRole('columnheader', { name: 'Total' })).toBeInTheDocument();
        expect(within(table).getByRole('columnheader', { name: 'Payment' })).toBeInTheDocument();
        expect(within(table).getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
        expect(within(table).getByRole('columnheader', { name: 'Action' })).toBeInTheDocument();

        expect(within(table).getByText('#ORD-1001')).toBeInTheDocument();
        expect(within(table).getByText('Ayesha Khan')).toBeInTheDocument();
        expect(within(table).getByText('ayesha@example.com')).toBeInTheDocument();
        expect(within(table).getByText('9876543210')).toBeInTheDocument();
        expect(within(table).getByText('01 Oct 2026')).toBeInTheDocument();
        expect(within(table).getByText('Paid')).toBeInTheDocument();
        expect(within(table).getByText('Delivered')).toBeInTheDocument();
        expect(within(table).getByText('#ORD-1002')).toBeInTheDocument();
        expect(within(table).getByText('Shipped').className).toContain('status-warning');
    });

    it('shows the empty state', async () => {
        orderService.fetchOrders.mockResolvedValue({
            orders: [],
            pagination: { page: 1, totalPages: 0, totalOrders: 0 },
        });

        renderPage();

        expect(await screen.findByText('No orders found')).toBeInTheDocument();
        expect(screen.getByText('Try another search or filter.')).toBeInTheDocument();
    });

    it('shows the error state from the existing load message', async () => {
        const forbidden = new Error('forbidden');
        forbidden.status = 403;
        orderService.fetchOrders.mockRejectedValue(forbidden);

        renderPage();

        expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load data');
        expect(screen.getByText('You do not have permission to view orders.')).toBeInTheDocument();
    });

    it('formats and right-aligns currency with en-IN Intl formatting', async () => {
        renderPage();

        const table = await screen.findByRole('table', { name: 'Orders' });
        const totalHeader = within(table).getByRole('columnheader', { name: 'Total' });
        const totalCell = within(table).getByText('₹1,23,456.78').closest('td');

        expect(totalHeader.className).toContain('text-right');
        expect(totalCell.className).toContain('text-right');
        expect(within(table).getByText('₹1,23,456.78')).toBeInTheDocument();
        expect(within(table).getByText('₹999')).toBeInTheDocument();
        expect(within(table).queryByText(/Rs\./)).not.toBeInTheDocument();
    });

    it('passes search and both filters to fetchOrders with the same params', async () => {
        renderPage();
        await screen.findByText('#ORD-1001');
        orderService.fetchOrders.mockClear();

        fireEvent.change(screen.getByLabelText('Search orders'), {
            target: { value: 'ayesha' },
        });

        await waitFor(() => expect(orderService.fetchOrders).toHaveBeenLastCalledWith({
            page: 1,
            limit: 10,
            search: 'ayesha',
            status: '',
            paymentStatus: '',
        }));

        fireEvent.change(screen.getByLabelText('Order Status'), {
            target: { value: 'shipped' },
        });

        await waitFor(() => expect(orderService.fetchOrders).toHaveBeenLastCalledWith({
            page: 1,
            limit: 10,
            search: 'ayesha',
            status: 'shipped',
            paymentStatus: '',
        }));

        fireEvent.change(screen.getByLabelText('Payment Status'), {
            target: { value: 'paid' },
        });

        await waitFor(() => expect(orderService.fetchOrders).toHaveBeenLastCalledWith({
            page: 1,
            limit: 10,
            search: 'ayesha',
            status: 'shipped',
            paymentStatus: 'paid',
        }));
    });

    it('opens the order detail modal when a row is clicked', async () => {
        renderPage();

        const orderNumber = await screen.findByText('#ORD-1001');
        fireEvent.click(orderNumber.closest('tr'));

        const dialog = await screen.findByRole('dialog', { name: 'Order details' });
        expect(within(dialog).getByText('Ayesha Khan')).toBeInTheDocument();
        expect(orderService.fetchOrderDetails).toHaveBeenCalledWith(1);
    });

    it('opens the detail modal from the View action without double-firing the row click', async () => {
        renderPage();
        await screen.findByText('#ORD-1001');

        fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0]);

        await screen.findByRole('dialog', { name: 'Order details' });
        expect(orderService.fetchOrderDetails).toHaveBeenCalledTimes(1);
    });

    it('opens the manual order workflow from the Orders page', async () => {
        renderPage();
        await screen.findByText('#ORD-1001');

        fireEvent.click(screen.getByRole('button', { name: 'Create order' }));

        expect(await screen.findByRole('dialog', { name: 'Create manual order' })).toBeInTheDocument();
    });
});
