import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchOrderStatus } from '../../../../services/analyticsService';
import { buildRangeQuery } from '../../../../utils/dateRange';
import { mapStatusBreakdown, hasRows, sumField, statusClass } from '../analyticsMappers';

export default function OrderStatusDonut({ range }) {
    const params = buildRangeQuery(range);
    const key = JSON.stringify(params);
    const { data, loading, error, retry } = useAnalyticsQuery(
        (signal) => fetchOrderStatus(params, signal),
        [key]
    );

    const slices = mapStatusBreakdown(data?.breakdown);
    const total = sumField(slices, 'value');

    return (
        <DashboardCard title="Order status" subtitle="All orders in the period by status.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(slices) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(slices) ? (
                <>
                    <div
                        className="dash-chart dash-chart--donut"
                        role="img"
                        aria-label={`Order status breakdown: ${slices.map((s) => `${s.name} ${s.value}`).join(', ')}.`}
                    >
                        <ResponsiveContainer width="100%" height={220}>
                            <PieChart>
                                <Pie data={slices} dataKey="value" nameKey="name" innerRadius={54} outerRadius={82} paddingAngle={1} isAnimationActive={false}>
                                    {slices.map((slice) => (
                                        <Cell key={slice.status} fill={slice.color} />
                                    ))}
                                </Pie>
                                <Tooltip formatter={(value) => value} contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: 'var(--color-border)' }} />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="dash-donut-center" aria-hidden="true">
                            <strong>{total}</strong>
                            <span>orders</span>
                        </div>
                    </div>
                    <ul className="dash-legend">
                        {slices.map((slice) => (
                            <li key={slice.status}>
                                <span className={`dash-legend__dot ${statusClass(slice.status)}`} aria-hidden="true" />
                                <span>{slice.name}</span>
                                <strong>{slice.value}</strong>
                            </li>
                        ))}
                    </ul>
                    <SrTable
                        caption="Orders by status"
                        columns={[
                            { key: 'name', label: 'Status' },
                            { key: 'value', label: 'Orders' },
                        ]}
                        rows={slices.map((s) => ({ name: s.name, value: s.value }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}