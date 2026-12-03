import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchCustomers } from '../../../../services/analyticsService';
import { buildRangeQuery } from '../../../../utils/dateRange';
import { hasSeriesData } from '../analyticsMappers';

export default function CustomerGrowth({ range }) {
    const params = buildRangeQuery(range);
    const key = JSON.stringify(params);
    const { data, loading, error, retry } = useAnalyticsQuery(
        (signal) => fetchCustomers(params, signal),
        [key]
    );

    const growth = data?.growth || [];

    return (
        <DashboardCard title="New customers (registrations)" subtitle="Customer accounts created in the period.">
            <div className="dash-mini-stats">
                <div><span>New</span><strong>{data?.new ?? '-'}</strong></div>
                <div><span>First-time buyers</span><strong>{data?.firstTimeBuyers ?? '-'}</strong></div>
                <div><span>Repeat buyers</span><strong>{data?.repeatBuyers ?? '-'}</strong></div>
            </div>
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasSeriesData(growth, ['new']) ? <CardEmpty /> : null}
            {!loading && !error && hasSeriesData(growth, ['new']) ? (
                <>
                    <div className="dash-chart" role="img" aria-label={`New customer registrations across ${growth.length} time buckets.`}>
                        <ResponsiveContainer width="100%" height={220}>
                            <BarChart data={growth} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                <CartesianGrid stroke="var(--color-border)" strokeDasharray="2 4" vertical={false} />
                                <XAxis dataKey="date" tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={{ stroke: 'var(--color-border)' }} minTickGap={16} />
                                <YAxis tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: 'var(--color-border)' }} />
                                <Bar dataKey="new" name="New customers" fill="var(--admin-accent)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <SrTable
                        caption="New customers by date"
                        columns={[
                            { key: 'date', label: 'Date' },
                            { key: 'new', label: 'New customers' },
                        ]}
                        rows={growth.map((p) => ({ date: p.date, new: p.new }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}