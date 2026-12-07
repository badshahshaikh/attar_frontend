import React, { useState } from 'react';
import DashboardCard, { CardSkeleton, CardError, CardEmpty, SrTable } from '../DashboardCard';
import { hasRows, formatCurrency } from '../analyticsMappers';

export default function BestSellers({ resource }) {
    const { data, loading, error, retry } = resource || {};
    const [ranking, setRanking] = useState('best');
    const products = (data?.[ranking] || []).slice(0, 5);
    const title = ranking === 'best' ? 'Top products' : 'Lowest-selling products';

    return (
        <DashboardCard
            title={title}
            subtitle={ranking === 'best' ? 'Top 5 products by units sold in the period.' : 'Products with the fewest units sold, including zero sales.'}
            action={(
                <label className="dash-filter__field">
                    <span className="dash-sr">Product sales ranking</span>
                    <select className="dash-filter__select" value={ranking} onChange={(event) => setRanking(event.target.value)}>
                        <option value="best">Best sellers</option>
                        <option value="worst">Lowest sellers</option>
                    </select>
                </label>
            )}
        >
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(products) ? <CardEmpty /> : null}
            {!loading && !error && hasRows(products) ? (
                <>
                    <div className="dash-scroll-wrap">
                        <div className="dash-list-scroll">
                            <ol className="dash-rank" aria-label={`${title} by units sold in the period`}>
                                {products.map((product, index) => (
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
                        caption={title}
                        columns={[
                            { key: 'name', label: 'Product' },
                            { key: 'quantity', label: 'Units' },
                            { key: 'revenue', label: 'Revenue' },
                        ]}
                        rows={products.map((p) => ({ name: p.name, quantity: p.quantity, revenue: formatCurrency(p.revenue) }))}
                    />
                </>
            ) : null}
        </DashboardCard>
    );
}
