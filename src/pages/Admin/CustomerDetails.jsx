import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import StatusBadge from '../../components/admin/StatusBadge';
import CustomerForm from '../../components/admin/CustomerForm';
import Modal from '../../components/admin/Modal';
import {
    fetchCustomer,
    fetchCustomerOrders,
    updateCustomer
} from '../../services/adminUserService';
import { useToast } from '../../components/admin/ToastContext';
import './Customers.css';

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

export const initials = (name) => {
    if (!name) return '?';
    return name
        .split(/\s+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase())
        .slice(0, 2)
        .join('');
};

export default function CustomerDetails() {
    const toast = useToast();
    const { id } = useParams();
    const navigate = useNavigate();
    const [customer, setCustomer] = useState(null);
    const [orders, setOrders] = useState([]);
    const [orderPagination, setOrderPagination] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notFound, setNotFound] = useState(false);
    const [formCustomer, setFormCustomer] = useState(null);
    const [formError, setFormError] = useState('');
    const [saving, setSaving] = useState(false);
    const [formDirty, setFormDirty] = useState(false);
    const [orderPage, setOrderPage] = useState(1);
    const editFormRef = useRef(null);
    const loadRequestId = useRef(0);

    const load = useCallback(async () => {
        const requestId = ++loadRequestId.current;
        setError('');
        setNotFound(false);
        try {
            const [{ customer: details }, history] = await Promise.all([
                fetchCustomer(id),
                fetchCustomerOrders(id, { page: orderPage, limit: 10 })
            ]);
            if (requestId === loadRequestId.current) {
                setCustomer(details);
                setOrders(history.orders || []);
                setOrderPagination(history.pagination || {});
            }
        } catch (loadError) {
            if (requestId === loadRequestId.current) {
                if (loadError.status === 404) {
                    setNotFound(true);
                } else {
                    setError(loadError.status === 401
                        ? 'Your session has expired.'
                        : loadError.status === 403
                            ? 'You do not have permission to view this customer.'
                            : 'Unable to load customer details.');
                }
            }
        } finally {
            if (requestId === loadRequestId.current) setLoading(false);
        }
    }, [id, orderPage]);

    useEffect(() => { load(); }, [load]);

    const handleSaveCustomer = async (payload) => {
        setSaving(true);
        setError('');
        setFormError('');
        try {
            await updateCustomer(id, payload);
            toast.success('Customer updated successfully.');
            setFormCustomer(null);
            setFormDirty(false);
            await load();
        } catch (saveError) {
            const message = saveError.status === 401
                ? 'Your session has expired. Please sign in again.'
                : saveError.status === 403
                    ? 'You do not have permission to manage this customer.'
                    : [400, 409].includes(saveError.status)
                        ? saveError.message
                        : 'Failed to save customer.';
            setFormError(message);
            setError(message);
            toast.error(message);
        } finally {
            setSaving(false);
        }
    };

    const lastOrder = orders.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];

    if (notFound) {
        return (
            <section className="admin-page customer-not-found">
                <PageHeader eyebrow="Customers" title="Customer details" />
                <div className="admin-state" role="alert" aria-live="assertive">
                    <h2>Customer not found</h2>
                    <p>Customer <strong>{id}</strong> no longer exists.</p>
                    <button type="button" className="btn btn-primary" onClick={() => navigate('/admin/customers')}>
                        Back to customers
                    </button>
                </div>
            </section>
        );
    }

    if (loading || (!customer && !error)) {
        return (
            <section className="admin-page customer-loading">
                <PageHeader eyebrow="Customers" title="Loading customer…" />
                <div className="admin-state" role="status" aria-live="polite">
                    <p role="status">Loading customer details…</p>
                </div>
            </section>
        );
    }

    if (error) {
        return (
            <section className="admin-page customer-error">
                <PageHeader eyebrow="Customers" title="Customer details" />
                <div className="admin-state" role="alert" aria-live="assertive">
                    <h2>Unable to load customer</h2>
                    <p>{error}</p>
                    <button type="button" className="btn btn-primary" onClick={load}>Retry</button>
                </div>
            </section>
        );
    }

    const totalSpent = customer.totalOrderValue ?? 0;
    const columns = [
        { key: 'orderNumber', header: 'Order', sortable: true, sortKey: 'orderNumber', render: (row) => row.orderNumber || '-' },
        { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
        { key: 'createdAt', header: 'Date', sortable: true, sortKey: 'createdAt', render: (row) => formatDate(row.createdAt) },
        { key: 'total', header: 'Total', align: 'right', render: (row) => `₹${Number(row.total || 0).toLocaleString('en-IN')}` }
    ];

    return (
        <section className="admin-page customer-details-page">
            <PageHeader
                eyebrow="Customers"
                title={customer.fullName}
                subtitle={`Customer ${customer.id}`}
                actions={(
                    <div className="admin-page-actions">
                        <Link to="/admin/customers" className="btn btn-outline">Back to list</Link>
                        <button type="button" className="btn btn-primary" onClick={() => {
                            setFormError('');
                            setFormCustomer(customer);
                        }}>
                            Edit customer
                        </button>
                    </div>
                )}
            />

            {formCustomer && (
                <Modal
                    isOpen
                    size="wide"
                    title="Edit Customer"
                    onClose={() => setFormCustomer(null)}
                    submitting={saving}
                    primaryLabel="Save Customer"
                    dirty={formDirty}
                    onDirtyChange={setFormDirty}
                    onPrimary={() => editFormRef.current?.requestSubmit()}
                >
                    <CustomerForm
                        ref={editFormRef}
                        initialValues={formCustomer}
                        submitError={formError}
                        onSubmit={handleSaveCustomer}
                        submitting={saving}
                    />
                </Modal>
            )}

            <div className="customer-avatar">{initials(customer.fullName)}</div>
            <p className="customer-name">{customer.fullName}</p>
            <div className="customer-meta">
                <span className="customer-id">Customer #{customer.id}</span>
                <StatusBadge status={customer.status} />
            </div>

            <div className="customer-stat-cards">
                <div className="customer-stat-card">
                    <span>Orders</span>
                    <strong>{customer.orderCount ?? orders.length}</strong>
                </div>
                <div className="customer-stat-card">
                    <span>Total spent</span>
                    <strong>₹{totalSpent.toLocaleString('en-IN')}</strong>
                </div>
                <div className="customer-stat-card">
                    <span>Last order</span>
                    <strong>{lastOrder ? formatDate(lastOrder.createdAt) : '—'}</strong>
                </div>
            </div>

            <div className="customer-contact">
                <h3>Contact</h3>
                <div className="customer-contact-grid">
                    <p><strong>Email:</strong> {customer.email || 'Not provided'}</p>
                    <p><strong>Phone:</strong> {customer.phone || '-'}</p>
                    <p><strong>Alternate phone:</strong> {customer.alternatePhone || '-'}</p>
                    <p><strong>Status:</strong> {customer.status}</p>
                    <p><strong>Joined:</strong> {formatDate(customer.registeredAt)}</p>
                    <p><strong>Updated:</strong> {formatDate(customer.updatedAt)}</p>
                </div>
            </div>

            <div className="customer-addresses">
                <h3>Addresses</h3>
                <div className="customer-address-grid">
                    <div className="customer-address-card">
                        <p><strong>Billing address</strong></p>
                        <p>{addressText(customer.billingAddress)}</p>
                    </div>
                    <div className="customer-address-card">
                        <p><strong>Shipping address</strong></p>
                        <p>{addressText(customer.shippingAddress)}</p>
                    </div>
                </div>
                <p className="customer-notes"><strong>Notes:</strong> {customer.notes || 'None'}</p>
            </div>

            <h2 className="customer-orders-title">Order history</h2>
            <DataTable
                columns={columns}
                rows={orders}
                rowKey="id"
                loading={false}
                emptyTitle="No orders yet"
                emptyMessage="This customer has not placed any orders."
                paginationState={{
                    currentPage: orderPagination.page || orderPage,
                    pageSize: orderPagination.limit || 10,
                    totalRecords: orderPagination.totalOrders ?? orders.length,
                    totalPages: orderPagination.totalPages
                }}
                onPageChange={(nextPage) => setOrderPage(nextPage)}
                ariaLabel="Customer order history"
            />
        </section>
    );
}
