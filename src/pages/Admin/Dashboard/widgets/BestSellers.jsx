import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchProducts } from '../../../../services/analyticsService';
import { buildRangeQuery } from '../../../../utils/dateRange';
import { hasRows, formatCurrency } from '../analyticsMappers';

export default function BestSellers({ range }) {
    const params = buildRangeQuery(range);
    const key = JSON.stringify(params);
    const { data, loading, error, retry } = useAnalyticsQuery(
        (signal) => fetchProducts(params, signal),
        [key]
    );

    const best = (data?.best || []).slice(0, 5);

    return (
        <DashboardCard title="Best-selling products" subtitle="Top products by units sold in the period.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(best) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(best) ? (
                <>
                    <div className="dash-chart" role="img" aria-label={`Top ${best.length} products by quantity sold.`}>
                        <ResponsiveContainer width="100%" height={Math.max(160, best.length * 34)}>
                            <BarChart data={best} layout="vertical" margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
                                <CartesianGrid stroke="var(--color-border)" strokeDasharray="2 4" horizontal={false} />
                                <XAxis type="number" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={false} allowDecimals={false} />
                                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={false} />
                                <Tooltip
                                    formatter={(value, name) => (name === 'Revenue' ? formatCurrency(value) : value)}
                                    contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: 'var(--color-border)' }}
                                />
                                <Bar dataKey="quantity" name="Units" fill="var(--admin-accent)" radius={[0, 3, 3, 0]} maxBarSize={22} isAnimationActive={false} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <SrTable
                        caption="Best-selling products"
                        columns={[
                            { key: 'name', label: 'Product' },
                            { key: 'quantity', label: 'Units' },
                            { key: 'revenue', label: 'Revenue' },
                        ]}
                        rows={best.map((p) => ({ name: p.name, quantity: p.quantity, revenue: formatCurrency(p.revenue) }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}