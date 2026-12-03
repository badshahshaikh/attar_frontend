import React from 'react';
import { Link } from 'react-router-dom';
import DashboardCard, { CardSkeleton, CardError, CardEmpty } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchProducts } from '../../../../services/analyticsService';
import { buildRangeQuery } from '../../../../utils/dateRange';
import { hasRows } from '../analyticsMappers';

export default function StockAlerts({ range }) {
    const params = buildRangeQuery(range);
    const key = JSON.stringify(params);
    const { data, loading, error, retry } = useAnalyticsQuery(
        (signal) => fetchProducts(params, signal),
        [key]
    );

    const lowStock = data?.lowStock || [];
    const outOfStock = data?.outOfStock || [];

    return (
        <DashboardCard title="Stock alerts" subtitle="Current inventory needing attention.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(lowStock) && !hasRows(outOfStock) ? <CardEmpty label="Stock levels look healthy" /> : null}
            {!loading && !error && (hasRows(lowStock) || hasRows(outOfStock)) ? (
                <div className="dash-stock">
                    {hasRows(outOfStock) ? (
                        <div className="dash-stock__group">
                            <h4 className="dash-stock__title dash-stock__title--danger">Out of stock</h4>
                            <ul className="dash-stock__list">
                                {outOfStock.map((product) => (
                                    <li key={product.productId}>
                                        <Link to={`/admin/products/${product.productId}/edit`}>{product.name}</Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ) : null}
                    {hasRows(lowStock) ? (
                        <div className="dash-stock__group">
                            <h4 className="dash-stock__title dash-stock__title--warning">Low stock</h4>
                            <ul className="dash-stock__list">
                                {lowStock.map((product) => (
                                    <li key={product.productId}>
                                        <Link to={`/admin/products/${product.productId}/edit`}>{product.name}</Link>
                                        <span className="dash-stock__qty">{product.stockQuantity} left</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ) : null}
                </div>
            ) : null}
        </DashboardCard>
    );
}