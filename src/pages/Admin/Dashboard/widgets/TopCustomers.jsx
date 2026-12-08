import React from 'react';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { hasRows, formatCurrency } from '../analyticsMappers';

export default function TopCustomers({ resource }) {
    const { data, loading, error, retry } = resource || {};

    const top = (data?.top || []).slice(0, 10);

    return (
        <DashboardCard title="Top customers" subtitle="Ranked by order count; revenue shown for context.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(top) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(top) ? (
                <>
                    <div className="dash-scroll-wrap">
                        <div className="dash-list-scroll">
                            <ol className="dash-rank" aria-label="Top customers ranked by order count in the period">
                                {top.map((customer, index) => (
                                    <li key={customer.customerId}>
                                        <span className="dash-rank__pos">{index + 1}</span>
                                        <span className="dash-rank__name">{customer.name}</span>
                                        <strong className="dash-rank__revenue">{formatCurrency(customer.revenue)}</strong>
                                        <span className="dash-pill">{customer.orders} orders</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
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
