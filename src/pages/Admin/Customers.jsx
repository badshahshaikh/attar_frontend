import React, { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import CustomerForm from '../../components/admin/CustomerForm';
import './Customers.css';
import {
    createCustomer,
    fetchCustomer,
    fetchCustomerOrders,
    fetchCustomers,
    updateCustomer
} from '../../services/adminUserService';

const formatDate = (value) => (
    value
        ? new Date(value).toLocaleDateString('en-IN', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        })
        : '-'
);

const addressText = (address) => {
    if (!address) return 'Not provided';
    return [
        address.line1,
        address.line2,
        address.city,
        address.state,
        address.postalCode,
        address.country
    ].filter(Boolean).join(', ');
};

export default function Customers() {
    const [data, setData] = useState({ customers: [], pagination: {} });
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [sortBy, setSortBy] = useState('createdAt');
    const [sortDirection, setSortDirection] = useState('desc');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [formCustomer, setFormCustomer] = useState(null);
    const [formError, setFormError] = useState('');
    const [saving, setSaving] = useState(false);
    const [customerDetails, setCustomerDetails] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [orderData, setOrderData] = useState({ orders: [], pagination: {} });
    const [orderPage, setOrderPage] = useState(1);

    const load = useCallback(async () => {
        try {
            const result = await fetchCustomers({
                page,
                limit: 10,
                search,
                status,
                sortBy,
                sortDirection
            });
            setData(result);
        } catch (loadError) {
            setError(
                loadError.status === 401
                    ? 'Your session has expired.'
                    : loadError.status === 403
                        ? 'You do not have permission to view customers.'
                        : 'Unable to load customers.'
            );
        } finally {
            setLoading(false);
        }
    }, [page, search, status, sortBy, sortDirection]);

    useEffect(() => { load(); }, [load]);

    const prepareListChange = () => {
        setError('');
        setLoading(true);
    };

    const openDetails = async (customer) => {
        setCustomerDetails(null);
        setDetailLoading(true);
        setOrderPage(1);
        setOrderData({ orders: [], pagination: {} });
        setError('');
        try {
            const [{ customer: details }, history] = await Promise.all([
                fetchCustomer(customer.id),
                fetchCustomerOrders(customer.id, { page: 1, limit: 10 })
            ]);
            setCustomerDetails(details);
            setOrderData(history);
        } catch (loadError) {
            setError(loadError.status === 404 ? 'Customer no longer exists.' : 'Unable to load customer details.');
        } finally {
            setDetailLoading(false);
        }
    };

    const handleSaveCustomer = async (payload) => {
        setSaving(true);
        setLoading(true);
        setError('');
        setFormError('');
        setNotice('');

        try {
            if (formCustomer?.id) {
                await updateCustomer(formCustomer.id, payload);
                setNotice('Customer updated successfully.');
                setFormCustomer(null);
                await load();
                await openDetails({ id: formCustomer.id });
            } else {
                await createCustomer(payload);
                setNotice('Customer created successfully.');
                setFormCustomer(null);
                if (page === 1) await load();
                else setPage(1);
            }
        } catch (saveError) {
            const message = saveError.status === 401
                    ? 'Your session has expired. Please sign in again.'
                    : saveError.status === 403
                        ? 'You do not have permission to manage customers.'
                        : [400, 409].includes(saveError.status)
                            ? saveError.message
                            : 'Failed to save customer.'
            setError(message);
            setFormError(message);
            setLoading(false);
        } finally {
            setSaving(false);
        }
    };

    const loadOrderPage = async (nextPage) => {
        if (!customerDetails) return;
        try {
            const history = await fetchCustomerOrders(customerDetails.id, { page: nextPage, limit: 10 });
            setOrderPage(nextPage);
            setOrderData(history);
        } catch {
            setError('Unable to load customer order history.');
        }
    };

    const pagination = data.pagination || {};
    const orderPagination = orderData.pagination || {};
    const columns = [
        {
            key: 'fullName',
            header: 'Name',
            render: (customer) => (
                <button className="customer-name-link" type="button" onClick={() => openDetails(customer)}>
                    {customer.fullName || '-'}
                </button>
            )
        },
        { key: 'email', header: 'Email', render: (customer) => customer.email || '-' },
        { key: 'phone', header: 'Phone', render: (customer) => customer.phone || '-' },
        { key: 'registeredAt', header: 'Created Date', render: (customer) => formatDate(customer.registeredAt) },
        {
            key: 'status',
            header: 'Status',
            render: (customer) => (
                <span className={customer.status === 'active' ? 'status status-good' : 'status'}>
                    {customer.status === 'active' ? 'Active' : 'Inactive'}
                </span>
            )
        }
    ];

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Customers"
                title="Customer Management"
                subtitle={`${pagination.totalCustomers ?? data.customers.length} customers.`}
                actions={
                    <button className="btn btn-primary" type="button" onClick={() => { setFormError(''); setFormCustomer({}); }}>
                        Add Customer
                    </button>
                }
            />

            {error && <div className="admin-alert" role="alert">{error}</div>}
            {notice && <div className="admin-alert admin-alert-success" role="status">{notice}</div>}

            <DataTable
                ariaLabel="Customers"
                columns={columns}
                rows={data.customers}
                rowKey="id"
                loading={loading}
                error=""
                emptyTitle="No customers found"
                emptyMessage="Try another search or filter."
                toolbar={(
                    <div className="admin-toolbar">
                        <div className="admin-search">
                            <label htmlFor="customer-search">Search customers</label>
                            <input
                                id="customer-search"
                                type="search"
                                value={search}
                                onChange={(event) => {
                                    prepareListChange();
                                    setPage(1);
                                    setSearch(event.target.value);
                                }}
                                placeholder="Search by name, email or phone..."
                            />
                        </div>
                        <label className="admin-field">
                            <span>Status</span>
                            <select value={status} onChange={(event) => { prepareListChange(); setPage(1); setStatus(event.target.value); }}>
                                <option value="">All statuses</option>
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                            </select>
                        </label>
                        <label className="admin-field">
                            <span>Sort by</span>
                            <select value={sortBy} onChange={(event) => { prepareListChange(); setSortBy(event.target.value); }}>
                                <option value="createdAt">Creation date</option>
                                <option value="name">Name</option>
                            </select>
                        </label>
                        <label className="admin-field">
                            <span>Direction</span>
                            <select value={sortDirection} onChange={(event) => { prepareListChange(); setSortDirection(event.target.value); }}>
                                <option value="desc">Descending</option>
                                <option value="asc">Ascending</option>
                            </select>
                        </label>
                    </div>
                )}
                pagination={(
                    <div className="admin-pagination">
                        <button className="btn btn-outline btn-small" disabled={!pagination.hasPreviousPage || loading} onClick={() => { prepareListChange(); setPage((value) => value - 1); }}>
                            Previous
                        </button>
                        <span>Page {pagination.page || page} of {pagination.totalPages || 1}</span>
                        <button className="btn btn-outline btn-small" disabled={!pagination.hasNextPage || loading} onClick={() => { prepareListChange(); setPage((value) => value + 1); }}>
                            Next
                        </button>
                    </div>
                )}
            />

            {formCustomer && (
                <CustomerForm
                    key={formCustomer.id || 'new'}
                    isOpen
                    initialValues={formCustomer}
                    submitError={formError}
                    onClose={() => setFormCustomer(null)}
                    onSubmit={handleSaveCustomer}
                    submitting={saving}
                />
            )}

            {(detailLoading || customerDetails) && (
                <div className="admin-modal-overlay" onClick={(event) => {
                    if (event.target === event.currentTarget) setCustomerDetails(null);
                }}>
                    <section className="admin-modal customer-details-modal" role="dialog" aria-modal="true" aria-labelledby="customer-details-title">
                        <div className="admin-modal-header">
                            <h2 id="customer-details-title">{detailLoading ? 'Loading customer…' : customerDetails.fullName}</h2>
                            <button type="button" className="admin-modal-close" onClick={() => setCustomerDetails(null)} aria-label="Close customer details">×</button>
                        </div>
                        {detailLoading ? <p role="status">Loading customer details…</p> : (
                            <>
                                <div className="customer-detail-grid">
                                    <p><strong>Customer ID:</strong> {customerDetails.id}</p>
                                    <p><strong>Email:</strong> {customerDetails.email || 'Not provided'}</p>
                                    <p><strong>Phone:</strong> {customerDetails.phone || '-'}</p>
                                    <p><strong>Alternate phone:</strong> {customerDetails.alternatePhone || '-'}</p>
                                    <p><strong>Status:</strong> {customerDetails.status}</p>
                                    <p><strong>Created:</strong> {formatDate(customerDetails.registeredAt)}</p>
                                    <p><strong>Updated:</strong> {formatDate(customerDetails.updatedAt)}</p>
                                    <p><strong>Orders:</strong> {customerDetails.orderCount} · Total value: ₹{customerDetails.totalOrderValue.toLocaleString('en-IN')}</p>
                                    <p><strong>Billing address:</strong> {addressText(customerDetails.billingAddress)}</p>
                                    <p><strong>Shipping address:</strong> {addressText(customerDetails.shippingAddress)}</p>
                                    <p><strong>Notes:</strong> {customerDetails.notes || 'None'}</p>
                                </div>
                                <div className="admin-modal-actions">
                                    <button type="button" className="btn btn-outline" onClick={() => {
                                        setFormCustomer(customerDetails);
                                        setCustomerDetails(null);
                                    }}>
                                        Edit customer
                                    </button>
                                </div>
                                <h3>Order history</h3>
                                {orderData.orders.length ? (
                                    <>
                                        <div className="admin-table-wrap">
                                            <table className="admin-table admin-table--compact" aria-label="Customer order history">
                                                <thead><tr><th>Order</th><th>Status</th><th>Date</th><th className="text-right">Total</th></tr></thead>
                                                <tbody>
                                                    {orderData.orders.map((order) => (
                                                        <tr key={order.id}>
                                                            <td>{order.orderNumber}</td>
                                                            <td>{order.status}</td>
                                                            <td>{formatDate(order.createdAt)}</td>
                                                            <td className="text-right">₹{order.total.toLocaleString('en-IN')}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        <div className="admin-pagination">
                                            <button className="btn btn-outline btn-small" disabled={!orderPagination.hasPreviousPage} onClick={() => loadOrderPage(orderPage - 1)}>Previous</button>
                                            <span>Page {orderPagination.page || 1} of {orderPagination.totalPages || 1}</span>
                                            <button className="btn btn-outline btn-small" disabled={!orderPagination.hasNextPage} onClick={() => loadOrderPage(orderPage + 1)}>Next</button>
                                        </div>
                                    </>
                                ) : <p>No orders yet.</p>}
                            </>
                        )}
                    </section>
                </div>
            )}
        </section>
    );
}
