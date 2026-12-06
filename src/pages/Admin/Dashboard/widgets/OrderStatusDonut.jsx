import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { mapStatusBreakdown, hasRows, sumField, statusClass } from '../analyticsMappers';

export default function OrderStatusDonut({ resource }) {
    const { data, loading, error, retry } = resource || {};

    const slices = mapStatusBreakdown(data?.breakdown);
    const total = sumField(slices, 'value');

    return (
        <DashboardCard
            title="Order status"
            subtitle="All orders in the period by status."
            className="dash-card--chart"
        >
            {loading ? <CardSkeleton rows={4} /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(slices) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(slices) ? (
                <>
                    <div className="dash-donut-layout">
                        <div
                            className="dash-chart dash-chart--donut dash-donut-wrap"
                            role="img"
                            aria-label={`Order status breakdown: ${slices.map((s) => `${s.name} ${s.value}`).join(', ')}.`}
                        >
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={slices}
                                        dataKey="value"
                                        nameKey="name"
                                        innerRadius={56}
                                        outerRadius={84}
                                        paddingAngle={slices.length > 1 ? 2 : 0}
                                        isAnimationActive={false}
                                    >
                                        {slices.map((slice) => (
                                            <Cell key={slice.status} fill={slice.color} />
                                        ))}
                                    </Pie>
                                    <Tooltip formatter={(value) => value} contentStyle={{ fontSize: 13, borderRadius: 6, borderColor: 'var(--color-border)' }} />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="dash-donut-center" aria-hidden="true">
                                <strong>{total}</strong>
                                <span>orders</span>
                            </div>
                        </div>
                        <ul className="dash-legend">
                            {slices.map((slice) => {
                                const percent = total > 0 ? Math.round((slice.value / total) * 100) : 0;
                                return (
                                    <li key={slice.status}>
                                        <span className={`dash-legend__dot ${statusClass(slice.status)}`} aria-hidden="true" />
                                        <span className="dash-legend__label">{slice.name}</span>
                                        <strong className="dash-legend__count">{slice.value}</strong>
                                        <span className="dash-legend__pct">{percent}%</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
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
