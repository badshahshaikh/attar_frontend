import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { hasRows, sumField, formatCurrency, formatCurrencyCompact } from '../analyticsMappers';

const CATEGORY_COLORS = [
    'var(--admin-accent)',
    'color-mix(in srgb, var(--admin-accent) 70%, var(--color-white))',
    'color-mix(in srgb, var(--admin-accent) 45%, var(--color-white))',
    'color-mix(in srgb, var(--admin-accent) 25%, var(--color-white))',
];

export default function CategoryRevenue({ resource }) {
    const { data, loading, error, retry } = resource || {};

    const categories = data?.categories || [];
    const total = sumField(categories, 'revenue');

    return (
        <DashboardCard
            title="Revenue by category"
            subtitle="Share of revenue per product category."
            className="dash-card--chart"
        >
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(categories) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(categories) ? (
                <>
                    <div className="dash-donut-layout">
                        <div
                            className="dash-chart dash-chart--donut dash-donut-wrap"
                            role="img"
                            aria-label={`Revenue by category across ${categories.length} categories.`}
                        >
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={categories}
                                        dataKey="revenue"
                                        nameKey="category"
                                        innerRadius={56}
                                        outerRadius={84}
                                        paddingAngle={categories.length > 1 ? 1 : 0}
                                        isAnimationActive={false}
                                    >
                                        {categories.map((entry, index) => (
                                            <Cell key={entry.category} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip formatter={(value) => formatCurrency(value)} contentStyle={{ fontSize: 13, borderRadius: 6, borderColor: 'var(--color-border)' }} />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="dash-donut-center dash-donut-center--money" aria-hidden="true">
                                <strong>{formatCurrencyCompact(total)}</strong>
                                <span>total</span>
                            </div>
                        </div>
                        <ul className="dash-legend dash-legend--compact">
                            {categories.map((entry, index) => {
                                const percent = total > 0 ? Math.round((entry.revenue / total) * 100) : 0;
                                return (
                                    <li key={entry.category}>
                                        <span className="dash-legend__dot" data-tone={index % CATEGORY_COLORS.length} aria-hidden="true" />
                                        <span className="dash-legend__label">{entry.category}</span>
                                        <strong className="dash-legend__count">{formatCurrency(entry.revenue)}</strong>
                                        <span className="dash-legend__pct">{percent}%</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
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
