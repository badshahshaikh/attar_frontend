import React from 'react';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { hasRows, formatCurrency } from '../analyticsMappers';

export default function BestSellers({ resource }) {
    const { data, loading, error, retry } = resource || {};

    const best = (data?.best || []).slice(0, 5);

    return (
        <DashboardCard title="Top products" subtitle="Top 5 products by units sold in the period.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(best) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(best) ? (
                <>
                    <div className="dash-scroll-wrap">
                        <div className="dash-list-scroll">
                            <ol className="dash-rank" aria-label="Top products by units sold in the period">
                                {best.map((product, index) => (
                                    <li key={product.productId ?? product.name}>
                                        <span className="dash-rank__pos">{index + 1}</span>
                                        <span className="dash-rank__name">{product.name}</span>
                                        <span className="dash-rank__orders">{formatCurrency(product.revenue)}</span>
                                        <span className="dash-pill dash-pill--accent">{product.quantity} units</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
                    <SrTable
                        caption="Top products"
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
