import React from 'react';
import { Link } from 'react-router-dom';
import DashboardCard, { CardSkeleton, CardError, CardEmpty } from '../DashboardCard';
import { hasRows } from '../analyticsMappers';

export default function StockAlerts({ resource }) {
    const { data, loading, error, retry } = resource || {};

    const lowStock = (data?.lowStock || []).slice(0, 5);
    const outOfStock = (data?.outOfStock || []).slice(0, 5);

    return (
        <DashboardCard
            title="Low stock"
            subtitle="Products needing attention right now."
            action={<Link className="btn btn-outline btn-small" to="/admin/products">View all</Link>}
        >
            {loading ? <CardSkeleton rows={5} /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && !hasRows(lowStock) && !hasRows(outOfStock) ? <CardEmpty label="Stock levels look healthy" hint="Nothing needs restocking right now." /> : null}
            {!loading && !error && (hasRows(lowStock) || hasRows(outOfStock)) ? (
                <div className="dash-scroll-wrap">
                    <div className="dash-list-scroll">
                        <div className="dash-stock">
                            {hasRows(outOfStock) ? (
                                <div className="dash-stock__group">
                                    <h4 className="dash-stock__title dash-stock__title--danger">
                                        Out of stock
                                        <span className="dash-count">{outOfStock.length}</span>
                                    </h4>
                                    <ul className="dash-stock__list">
                                        {outOfStock.map((product) => (
                                            <li key={product.productId}>
                                                <Link to={`/admin/products/${product.productId}/edit`}>{product.name}</Link>
                                                <span className="dash-pill dash-pill--danger">0 left</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ) : null}
                            {hasRows(lowStock) ? (
                                <div className="dash-stock__group">
                                    <h4 className="dash-stock__title dash-stock__title--warning">
                                        Low stock
                                        <span className="dash-count">{lowStock.length}</span>
                                    </h4>
                                    <ul className="dash-stock__list">
                                        {lowStock.map((product) => (
                                            <li key={product.productId}>
                                                <Link to={`/admin/products/${product.productId}/edit`}>{product.name}</Link>
                                                <span className="dash-pill dash-pill--warning">{product.stockQuantity} left</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ) : null}
                        </div>
                    </div>
                </div>
            ) : null}
        </DashboardCard>
    );
}
