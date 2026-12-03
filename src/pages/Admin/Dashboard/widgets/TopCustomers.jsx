import React from 'react';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchCustomers } from '../../../../services/analyticsService';
import { buildRangeQuery } from '../../../../utils/dateRange';
import { hasRows, formatCurrency } from '../analyticsMappers';

export default function TopCustomers({ range }) {
    const params = buildRangeQuery(range);
    const key = JSON.stringify(params);
    const { data, loading, error, retry } = useAnalyticsQuery(
        (signal) => fetchCustomers(params, signal),
        [key]
    );

    const top = (data?.top || []).slice(0, 10);

    return (
        <DashboardCard title="Top customers" subtitle="Ranked by revenue in the period.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(top) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(top) ? (
                <>
                    <ol className="dash-rank">
                        {top.map((customer, index) => (
                            <li key={customer.customerId}>
                                <span className="dash-rank__pos">{index + 1}</span>
                                <span className="dash-rank__name">{customer.name}</span>
                                <span className="dash-rank__orders">{customer.orders} orders</span>
                                <strong className="dash-rank__revenue">{formatCurrency(customer.revenue)}</strong>
                            </li>
                        ))}
                    </ol>
                    <SrTable
                        caption="Top customers"
                        columns={[
                            { key: 'name', label: 'Customer' },
                            { key: 'orders', label: 'Orders' },
                            { key: 'revenue', label: 'Revenue' },
                        ]}
                        rows={top.map((c) => ({ name: c.name, orders: c.orders, revenue: formatCurrency(c.revenue) }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}