import React from 'react';
import { Link } from 'react-router-dom';
import DashboardCard, { CardSkeleton, CardError, CardEmpty } from '../DashboardCard';
import { useAnalyticsQuery } from '../useAnalyticsQuery';
import { fetchOrders } from '../../../../services/adminOrderService';
import { statusLabel, statusBadgeClass } from '../analyticsMappers';

export default function LatestOrders() {
    // Loads once on mount; no date dependency. fetchOrders does not accept a
    // signal, so the hook's request-id guard handles staleness.
    const { data, loading, error, retry } = useAnalyticsQuery(
        () => fetchOrders({ page: 1, limit: 5 }),
        []
    );

    const orders = data?.orders || [];

    return (
        <DashboardCard title="Latest orders" subtitle="The 5 most recent orders, not date filtered.">
            {loading ? <CardSkeleton /> : null}
            {!loading && error ? <CardError message={error} onRetry={retry} /> : null}
            {!loading && !error && orders.length === 0 ? <CardEmpty label="No orders yet" /> : null}
            {!loading && !error && orders.length > 0 ? (
                <>
                    <div className="dash-table-wrap">
                        <table className="admin-table dash-orders">
                            <thead>
                                <tr>
                                    <th>Order</th>
                                    <th>Customer</th>
                                    <th>Date</th>
                                    <th>Status</th>
                                    <th>Payment</th>
                                    <th>Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                {orders.map((order) => (
                                    <tr key={order.id}>
                                        <td>{order.orderNumber}</td>
                                        <td>{order.customerName || order.contactName || '-'}</td>
                                        <td>{order.orderDate ? new Date(order.orderDate).toLocaleDateString('en-IN') : '-'}</td>
                                        <td><span className={`status ${statusBadgeClass(order.status)}`}>{statusLabel(order.status)}</span></td>
                                        <td><span className={`status ${order.paymentStatus === 'paid' ? 'status-good' : ''}`}>{statusLabel(order.paymentStatus)}</span></td>
                                        <td>Rs. {Number(order.total || 0).toLocaleString('en-IN')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="dash-card__foot">
                        <Link className="btn btn-outline btn-small" to="/admin/orders">View all orders</Link>
                    </div>
                </>
            ) : null}
        </DashboardCard>
    );
}