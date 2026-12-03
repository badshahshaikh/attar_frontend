import React from 'react';
import {
    ResponsiveContainer,
    ComposedChart,
    Area,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
} from 'recharts';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchRevenue } from '../../../../services/analyticsService';
import { buildRangeQuery } from '../../../../utils/dateRange';
import { formatCurrency, formatCurrencyCompact, hasSeriesData } from '../analyticsMappers';

export default function RevenueTrend({ range }) {
    const params = buildRangeQuery(range);
    const key = JSON.stringify(params);
    const { data, loading, error, retry } = useAnalyticsQuery(
        (signal) => fetchRevenue(params, signal),
        [key]
    );

    const points = data?.points || [];

    return (
        <DashboardCard title="Revenue and orders" subtitle="Revenue (₹) and order count over the selected period.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasSeriesData(points) ? <CardEmpty /> : null}
            {!loading && !error && hasSeriesData(points) ? (
                <>
                    <div
                        className="dash-chart"
                        role="img"
                        aria-label={`Revenue and orders trend across ${points.length} time buckets. Revenue ranges up to ${formatCurrency(
                            Math.max(...points.map((p) => Number(p.revenue) || 0))
                        )}.`}
                    >
                        <ResponsiveContainer width="100%" height={260}>
                            <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                <CartesianGrid stroke="var(--color-border)" strokeDasharray="2 4" vertical={false} />
                                <XAxis dataKey="date" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={{ stroke: 'var(--color-border)' }} minTickGap={16} />
                                <YAxis yAxisId="left" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={false} width={56} tickFormatter={formatCurrencyCompact} />
                                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                                <Tooltip
                                    formatter={(value, name) => (name === 'Revenue' ? formatCurrency(value) : value)}
                                    labelFormatter={(label) => `Date: ${label}`}
                                    contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: 'var(--color-border)' }}
                                />
                                <Area yAxisId="left" type="monotone" dataKey="revenue" name="Revenue" stroke="var(--admin-accent)" fill="var(--admin-accent)" fillOpacity={0.12} strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} isAnimationActive={false} />
                                <Line yAxisId="right" type="monotone" dataKey="orders" name="Orders" stroke="var(--color-text-secondary)" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                    <SrTable
                        caption="Revenue and orders by date"
                        columns={[
                            { key: 'date', label: 'Date' },
                            { key: 'revenue', label: 'Revenue' },
                            { key: 'orders', label: 'Orders' },
                        ]}
                        rows={points.map((p) => ({ date: p.date, revenue: formatCurrency(p.revenue), orders: p.orders }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}