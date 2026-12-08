import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../../../services/analyticsService', () => ({
    fetchSummary: vi.fn(),
    fetchRevenue: vi.fn(),
    fetchOrderStatus: vi.fn(),
    fetchCustomers: vi.fn(),
    fetchProducts: vi.fn(),
}));

vi.mock('../../../../services/adminOrderService', () => ({
    fetchOrders: vi.fn(),
}));

import * as analyticsService from '../../../../services/analyticsService';
import * as adminOrderService from '../../../../services/adminOrderService';
import { useDashboardData } from '../useDashboardData';

const summaryPayload = { current: { netRevenue: 1000 }, change: {} };
const revenuePayload = { points: [{ date: '2026-01-01', revenue: 1000, orders: 2 }] };
const statusPayload = { breakdown: [{ status: 'delivered', count: 2 }] };
const customersPayload = {
    new: 3,
    firstTimeBuyers: 2,
    repeatBuyers: 1,
    growth: [{ date: '2026-01-01', new: 3 }],
    top: [{ customerId: 1, name: 'Ayesha', orders: 1, revenue: 1000 }],
};
const productsPayload = {
    best: [{ productId: 1, name: 'Oud', quantity: 2, revenue: 1000 }],
    categories: [{ category: 'Oud', quantity: 2, revenue: 1000 }],
    lowStock: [],
    outOfStock: [],
};
const ordersPayload = { orders: [] };

/**
 * Harness mirrors how AdminDashboard consumes the hook: range + compare live
 * in the page, while each widget receives its own resource state.
 */
function Harness() {
    const [range, setRange] = useState({ range: 'last7', from: '', to: '' });
    const [compare, setCompare] = useState(false);
    const data = useDashboardData({ range, compare });
    const busy = Object.values(data).some((item) => item.loading);

    return (
        <div>
            <button type="button" onClick={() => setRange({ range: 'last30', from: '', to: '' })}>
                change range
            </button>
            <button type="button" onClick={() => setCompare((value) => !value)}>
                toggle compare
            </button>
            <button type="button" onClick={data.revenue.retry}>
                retry revenue
            </button>
            <span data-testid="status">{busy ? 'loading' : 'ready'}</span>
            <span data-testid="revenue-error">{data.revenue.error}</span>
        </div>
    );
}

const renderHarness = (strict = false) => {
    const tree = <Harness />;
    return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
};

const waitUntilReady = async () => {
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
};

const expectAllRangeEndpointsCalledTimes = (times) => {
    expect(analyticsService.fetchSummary).toHaveBeenCalledTimes(times);
    expect(analyticsService.fetchRevenue).toHaveBeenCalledTimes(times);
    expect(analyticsService.fetchOrderStatus).toHaveBeenCalledTimes(times);
    expect(analyticsService.fetchCustomers).toHaveBeenCalledTimes(times);
    expect(analyticsService.fetchProducts).toHaveBeenCalledTimes(times);
};

describe('useDashboardData request dedupe', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        analyticsService.fetchSummary.mockResolvedValue(summaryPayload);
        analyticsService.fetchRevenue.mockResolvedValue(revenuePayload);
        analyticsService.fetchOrderStatus.mockResolvedValue(statusPayload);
        analyticsService.fetchCustomers.mockResolvedValue(customersPayload);
        analyticsService.fetchProducts.mockResolvedValue(productsPayload);
        adminOrderService.fetchOrders.mockResolvedValue(ordersPayload);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('requests every analytics endpoint once per range on mount', async () => {
        renderHarness();
        await waitUntilReady();

        expectAllRangeEndpointsCalledTimes(1);
        expect(adminOrderService.fetchOrders).toHaveBeenCalledTimes(1);
        expect(adminOrderService.fetchOrders).toHaveBeenCalledWith({ page: 1, limit: 5 });

        expect(analyticsService.fetchProducts).toHaveBeenCalledWith(
            { range: 'last7' },
            expect.anything()
        );
        expect(analyticsService.fetchSummary).toHaveBeenCalledWith(
            { range: 'last7' },
            expect.anything()
        );
    });

    it('refetches each range endpoint exactly once after a range change, but not latest orders', async () => {
        renderHarness();
        await waitUntilReady();

        fireEvent.click(screen.getByRole('button', { name: 'change range' }));
        await waitFor(() => expect(analyticsService.fetchProducts).toHaveBeenCalledTimes(2));
        await waitUntilReady();

        expectAllRangeEndpointsCalledTimes(2);
        expect(adminOrderService.fetchOrders).toHaveBeenCalledTimes(1);

        expect(analyticsService.fetchSummary).toHaveBeenLastCalledWith(
            { range: 'last30' },
            expect.anything()
        );
        expect(analyticsService.fetchProducts).toHaveBeenLastCalledWith(
            { range: 'last30' },
            expect.anything()
        );
    });

    it('compare toggle refetches summary and trend endpoints with comparison enabled', async () => {
        renderHarness();
        await waitUntilReady();

        vi.clearAllMocks();
        fireEvent.click(screen.getByRole('button', { name: 'toggle compare' }));

        await waitFor(() => expect(analyticsService.fetchSummary).toHaveBeenCalledTimes(1));
        await waitUntilReady();

        expect(analyticsService.fetchSummary).toHaveBeenCalledWith(
            { range: 'last7', compare: 'true' },
            expect.anything()
        );
        expect(analyticsService.fetchRevenue).toHaveBeenCalledWith(
            { range: 'last7', compare: 'true' },
            expect.anything()
        );
        expect(analyticsService.fetchCustomers).toHaveBeenCalledWith(
            { range: 'last7', compare: 'true' },
            expect.anything()
        );
        expect(analyticsService.fetchOrderStatus).not.toHaveBeenCalled();
        expect(analyticsService.fetchProducts).not.toHaveBeenCalled();
        expect(adminOrderService.fetchOrders).not.toHaveBeenCalled();
    });

    it('does not double-fetch under React StrictMode', async () => {
        renderHarness(true);
        await waitUntilReady();

        expectAllRangeEndpointsCalledTimes(1);
        expect(adminOrderService.fetchOrders).toHaveBeenCalledTimes(1);
    });

    it('shows the friendly 503 message and Retry performs a real refetch', async () => {
        const busy = new Error('Service Unavailable');
        busy.status = 503;
        analyticsService.fetchRevenue.mockRejectedValueOnce(busy);

        renderHarness();
        await waitUntilReady();

        expect(screen.getByTestId('revenue-error')).toHaveTextContent(
            'Server is busy, retrying...'
        );
        expect(analyticsService.fetchRevenue).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'retry revenue' }));

        await waitFor(() => expect(analyticsService.fetchRevenue).toHaveBeenCalledTimes(2));
        await waitFor(() =>
            expect(screen.getByTestId('revenue-error').textContent).toBe('')
        );
        expect(screen.getByTestId('revenue-error').textContent).toBe('');
    });
});
