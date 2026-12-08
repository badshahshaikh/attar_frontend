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
import { formatCurrency, formatCurrencyCompact, hasSeriesData } from '../analyticsMappers';

export default function RevenueTrend({ resource }) {
    const { data, loading, error, retry } = resource || {};

    const points = data?.points || [];
    const comparing = Boolean(data?.comparison);

    return (
        <DashboardCard
            title="Net revenue and orders"
            subtitle={`Paid, non-cancelled order totals less refunds recorded in the period.${comparing ? ' Dashed lines compare the previous period.' : ''}`}
            className="dash-card--chart"
        >
            {loading ? <CardSkeleton rows={5} /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasSeriesData(points, ['netRevenue', 'orders']) ? <CardEmpty /> : null}
            {!loading && !error && hasSeriesData(points, ['netRevenue', 'orders']) ? (
                <>
                    <div
                        className="dash-chart dash-chart--trend"
                        role="img"
                        aria-label={`Net revenue and orders trend across ${points.length} time buckets. Net revenue ranges up to ${formatCurrency(
                            Math.max(...points.map((p) => Number(p.netRevenue) || 0))
                        )}.`}
                    >
                        <ResponsiveContainer width="100%" height={300}>
                            <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                <CartesianGrid stroke="var(--color-border)" strokeDasharray="2 4" vertical={false} />
                                <XAxis dataKey="date" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={{ stroke: 'var(--color-border)' }} minTickGap={16} />
                                <YAxis yAxisId="left" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={false} width={56} tickFormatter={formatCurrencyCompact} />
                                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                                <Tooltip
                                    formatter={(value, name) => (String(name || '').toLowerCase().includes('revenue') ? formatCurrency(value) : value)}
                                    labelFormatter={(label) => `Date: ${label}`}
                                    contentStyle={{ fontSize: 13, borderRadius: 6, borderColor: 'var(--color-border)' }}
                                />
                                <Area yAxisId="left" type="monotone" dataKey="netRevenue" name="Net revenue" stroke="var(--admin-accent)" fill="var(--admin-accent)" fillOpacity={0.12} strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} isAnimationActive={false} />
                                {comparing ? (
                                    <Line yAxisId="left" type="monotone" dataKey="previousNetRevenue" name="Previous net revenue" stroke="var(--admin-warning-text)" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} isAnimationActive={false} />
                                ) : null}
                                <Line yAxisId="right" type="monotone" dataKey="orders" name="Orders" stroke="var(--color-text-secondary)" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
                                {comparing ? (
                                    <Line yAxisId="right" type="monotone" dataKey="previousOrders" name="Previous orders" stroke="var(--admin-info-text)" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} isAnimationActive={false} />
                                ) : null}
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                    <SrTable
                        caption="Revenue and orders by date"
                        columns={[
                            { key: 'date', label: 'Date' },
                            { key: 'grossRevenue', label: 'Gross revenue' },
                            { key: 'refunds', label: 'Refunds recorded' },
                            { key: 'netRevenue', label: 'Net revenue' },
                            { key: 'orders', label: 'Orders' },
                            ...(comparing ? [
                                { key: 'previousNetRevenue', label: 'Previous net revenue' },
                                { key: 'previousOrders', label: 'Previous orders' },
                            ] : []),
                        ]}
                        rows={points.map((p) => ({
                            date: p.date,
                            grossRevenue: formatCurrency(p.grossRevenue),
                            refunds: formatCurrency(p.refunds),
                            netRevenue: formatCurrency(p.netRevenue),
                            orders: p.orders,
                            ...(comparing ? {
                                previousNetRevenue: p.previousNetRevenue == null ? '-' : formatCurrency(p.previousNetRevenue),
                                previousOrders: p.previousOrders ?? '-',
                            } : {}),
                        }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}
