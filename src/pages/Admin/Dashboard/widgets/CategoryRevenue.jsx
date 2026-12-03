import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchProducts } from '../../../../services/analyticsService';
import { buildRangeQuery } from '../../../../utils/dateRange';
import { hasRows, sumField, formatCurrency } from '../analyticsMappers';

const CATEGORY_COLORS = [
    'var(--admin-accent)',
    'color-mix(in srgb, var(--admin-accent) 70%, white)',
    'color-mix(in srgb, var(--admin-accent) 45%, white)',
    'color-mix(in srgb, var(--admin-accent) 25%, white)',
];

export default function CategoryRevenue({ range }) {
    const params = buildRangeQuery(range);
    const key = JSON.stringify(params);
    const { data, loading, error, retry } = useAnalyticsQuery(
        (signal) => fetchProducts(params, signal),
        [key]
    );

    const categories = data?.categories || [];
    const total = sumField(categories, 'revenue');

    return (
        <DashboardCard title="Revenue by category" subtitle="Share of revenue per product category.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(categories) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(categories) ? (
                <>
                    <div className="dash-chart dash-chart--donut" role="img" aria-label={`Revenue by category across ${categories.length} categories.`}>
                        <ResponsiveContainer width="100%" height={200}>
                            <PieChart>
                                <Pie data={categories} dataKey="revenue" nameKey="category" innerRadius={48} outerRadius={74} paddingAngle={1} isAnimationActive={false}>
                                    {categories.map((entry, index) => (
                                        <Cell key={entry.category} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip formatter={(value) => formatCurrency(value)} contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: 'var(--color-border)' }} />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="dash-donut-center" aria-hidden="true">
                            <strong>{formatCurrency(total)}</strong>
                            <span>total</span>
                        </div>
                    </div>
                    <ul className="dash-legend">
                        {categories.map((entry, index) => (
                            <li key={entry.category}>
                                <span className="dash-legend__dot" data-tone={index % CATEGORY_COLORS.length} aria-hidden="true" />
                                <span>{entry.category}</span>
                                <strong>{formatCurrency(entry.revenue)}</strong>
                            </li>
                        ))}
                    </ul>
                    <SrTable
                        caption="Revenue by category"
                        columns={[
                            { key: 'category', label: 'Category' },
                            { key: 'quantity', label: 'Units' },
                            { key: 'revenue', label: 'Revenue' },
                        ]}
                        rows={categories.map((c) => ({ category: c.category, quantity: c.quantity, revenue: formatCurrency(c.revenue) }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}