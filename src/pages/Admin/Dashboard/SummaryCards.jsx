import React from 'react';
import { formatCurrency } from './analyticsMappers';
import { CardSkeleton, CardError } from './DashboardCard';

/**
 * SummaryCards — Row 1. KPI cards from /api/analytics/summary.
 * Each card shows the value and, when compare is on, the % change vs the
 * previous equal-length window. The request itself is owned by
 * useDashboardData; this widget only renders the shared summary resource.
 */
export default function SummaryCards({ resource, compare }) {
    const { data, loading, error, retry } = resource || {};

    if (loading) return <CardSkeleton rows={2} />;
    if (error) return <CardError message={error} onRetry={retry} />;
    if (!data?.current) return <div className="dash-state dash-state--empty">No data for this period</div>;

    const current = data.current;
    const change = data.change || {};

    const cards = [
        { label: 'Revenue', value: formatCurrency(current.netRevenue), delta: change.netRevenue },
        { label: 'Orders', value: current.totalOrders, delta: change.totalOrders },
        { label: 'Awaiting payment', value: formatCurrency(current.awaitingPaymentAmount), delta: change.awaitingPaymentAmount },
        { label: 'Pending fulfilment', value: current.pendingOrders, delta: change.pendingOrders },
        { label: 'Completed', value: current.completedOrders, delta: change.completedOrders },
        { label: 'Cancelled', value: current.cancelledOrders, delta: change.cancelledOrders },
        { label: 'Average order value', value: formatCurrency(current.averageOrderValue), delta: change.averageOrderValue },
        { label: 'New customers', value: current.newCustomers, delta: change.newCustomers },
        { label: 'Items sold', value: current.itemsSold, delta: change.itemsSold },
    ];

    return (
        <div className="admin-summary dash-summary">
            {cards.map((card) => (
                <div key={card.label}>
                    <span>{card.label}</span>
                    <strong>{card.value ?? '-'}</strong>
                    {compare && card.delta !== null && card.delta !== undefined ? (
                        <em className={`dash-delta ${card.delta < 0 ? 'dash-delta--down' : 'dash-delta--up'}`}>
                            {card.delta > 0 ? '+' : ''}{card.delta}%
                        </em>
                    ) : null}
                </div>
            ))}
        </div>
    );
}
