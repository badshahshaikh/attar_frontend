import React, { useEffect, useState } from 'react';
import { ChevronDown, FileText, MessageCircle } from 'lucide-react';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import Pagination from '../../components/admin/Pagination/Pagination';
import SearchField from '../../components/admin/SearchField';
import { fetchOrders, fetchOrderDetails, updateOrderStatus, downloadInvoice } from '../../services/adminOrderService';
import {
    normalizeWhatsAppPhone,
    buildInvoiceShareMessage,
    buildWhatsAppInvoiceUrl,
    saveBlob,
} from '../../features/admin/orders/utils/invoiceShare';
import ManualOrderModal from './components/ManualOrderModal';
import { useToast } from '../../components/admin/ToastContext';
import '../../styles/admin/pages/orders.css';

const STATUS_LABELS = {
    placed: 'Placed',
    confirmed: 'Confirmed',
    packed: 'Packed',
    shipped: 'Shipped',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    paid: 'Paid',
};

const ORDER_STATUS_OPTIONS = ['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'];
const PAYMENT_STATUS_OPTIONS = ['unpaid', 'paid'];

const inrNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const formatMoney = (value) => `₹${inrNumber.format(Number(value || 0))}`;

const formatDate = (iso) => {
    if (!iso) return '-';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatDateTime = (iso) => {
    if (!iso) return '-';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
};

const statusLabel = (status) => STATUS_LABELS[status] || status;

// Badge colour follows the order lifecycle while staying on admin tokens.
const statusBadgeClass = (status) => {
    if (status === 'delivered') return 'status status-good';
    if (status === 'cancelled') return 'status';
    if (status === 'packed' || status === 'shipped') return 'status status-warning';
    return 'status status-neutral';
};

const paymentBadgeClass = (paymentStatus) =>
    paymentStatus === 'paid' ? 'status status-good' : 'status';

const paymentLabel = (paymentStatus) => {
    if (paymentStatus === 'paid') return 'Paid';
    if (paymentStatus === 'unpaid') return 'Unpaid';
    if (!paymentStatus) return 'Unknown';

    return paymentStatus.charAt(0).toUpperCase() + paymentStatus.slice(1);
};

export default function Orders() {
        const toast = useToast();
        const [data, setData] = useState({ orders: [], pagination: {} });
        const [search, setSearch] = useState('');
        const [statusFilter, setStatusFilter] = useState('');
        const [paymentFilter, setPaymentFilter] = useState('');
        const [page, setPage] = useState(1);
        const [loading, setLoading] = useState(true);
        const [error, setError] = useState('');
        const [showCreateOrder, setShowCreateOrder] = useState(false);
        const [notice, setNotice] = useState('');

        // View action state
        const [selectedOrder, setSelectedOrder] = useState(null);
        const [detail, setDetail] = useState(null);
        const [detailLoading, setDetailLoading] = useState(false);
        const [detailError, setDetailError] = useState('');

        // Status update state (independent for order status vs payment status).
        // `savingField` tracks which dropdown is mid-save so only that control
        // shows a disabled/loading state.
        const [savingField, setSavingField] = useState('');
        const [statusError, setStatusError] = useState('');
        const [statusSuccess, setStatusSuccess] = useState('');

        // Invoice actions state. `invoiceBusy` blocks repeated clicks while a PDF
        // is generating; `invoiceMessage` carries success/error feedback.
        const [invoiceBusy, setInvoiceBusy] = useState('');
        const [invoiceMessage, setInvoiceMessage] = useState('');
        const [invoiceError, setInvoiceError] = useState('');

        const load = async () => {
            setLoading(true);
            setError('');

            try {
                const result = await fetchOrders({
                    page,
                    limit: 10,
                    search,
                    status: statusFilter,
                    paymentStatus: paymentFilter,
                });

                setData(result);
            } catch (loadError) {
                setError(
                    loadError.status === 401
                        ? 'Your session has expired.'
                        : loadError.status === 403
                            ? 'You do not have permission to view orders.'
                            : 'Unable to load orders.'
                );
            } finally {
                setLoading(false);
            }
        };
        useEffect(() => { load(); }, [page, search, statusFilter, paymentFilter]);

        const handleView = async (order) => {
            setSelectedOrder(order);
            setDetail(null);
            setDetailError('');
            setDetailLoading(true);

            try {
                const result = await fetchOrderDetails(order.id);
                setDetail(result.order);
            } catch (loadError) {
                setDetailError(
                    loadError.status === 404
                        ? 'Order not found.'
                        : 'Unable to load order details.'
                );
            } finally {
                setDetailLoading(false);
            }
        };

        const handleManualOrderCreated = async (order) => {
            setShowCreateOrder(false);
            const message = `Order #${order.orderNumber} created successfully.`;
            setNotice(message);
            toast.success(message);
            await load();
            await handleView(order);
        };

        const closeView = () => {
            setSelectedOrder(null);
            setDetail(null);
            setDetailError('');
            setSavingField('');
            setStatusError('');
            setStatusSuccess('');
            setInvoiceBusy('');
            setInvoiceMessage('');
            setInvoiceError('');
        };

        // Save one status field (order status OR payment status — never both).
        // The server validates + persists and returns the updated order, which
        // becomes the new source of truth for the modal and the underlying row
        // so the UI never assumes the change succeeded.
        const handleStatusChange = async (field, value) => {
            if (!detail || savingField) return;

            setSavingField(field);
            setStatusError('');
            setStatusSuccess('');

            try {
                const result = await updateOrderStatus(detail.id, { [field]: value });
                const updated = result.order;

                // Reflect the saved order: update the modal and the table row.
                setDetail(updated);
                setData(prev => ({
                    ...prev,
                    orders: prev.orders.map(order =>
                        order.id === updated.id
                            ? { ...order, status: updated.status, paymentStatus: updated.paymentStatus, updatedAt: updated.updatedAt }
                            : order
                    ),
                }));
                if (selectedOrder && selectedOrder.id === updated.id) {
                    setSelectedOrder(prev => ({ ...prev, status: updated.status, paymentStatus: updated.paymentStatus }));
                }

                const successMessage = field === 'status'
                    ? `Order status updated to ${statusLabel(updated.status)}.`
                    : `Payment status updated to ${paymentLabel(updated.paymentStatus)}.`;
                setStatusSuccess(successMessage);
                toast.success(successMessage);
            } catch (saveError) {
                const message = saveError.status === 403
                    ? 'You do not have permission to update orders.'
                    : saveError.message || 'Unable to update status. Please try again.';
                setStatusError(message);
                toast.error(message);
                // Re-open the detail so the dropdown reflects the persisted value
                // (the optimistic UI is reverted by re-reading on next open; here
                // we simply leave the select bound to `detail`, which is unchanged).
            } finally {
                setSavingField('');
            }
        };

        // Invoice actions: download the backend-generated PDF, or download +
            // open the customer's WhatsApp chat. A wa.me link cannot attach a
            // file by itself, so sharing always saves the PDF first and tells
            // the admin to attach it manually.
            const handleDownloadInvoice = async () => {
                if (invoiceBusy) return;

                // The invoice endpoint takes the database order ID (same ID the
                // detail and status endpoints use). `detail` holds the fresh
                // record; fall back to the list row while details load.
                const orderId = detail?.id ?? selectedOrder?.id;

                if (!orderId) {
                    setInvoiceMessage('');
                    const message = 'Order details are not available yet. Please try again.';
                    setInvoiceError(message);
                    toast.error(message);
                    return;
                }

                setInvoiceBusy('download');
                setInvoiceMessage('');
                setInvoiceError('');

                try {
                    const { blob, filename } = await downloadInvoice(orderId);
                    saveBlob(blob, filename);
                    const message = `Invoice ${filename} downloaded.`;
                    setInvoiceMessage(message);
                    toast.success(message);
                } catch (downloadError) {
                    const message = downloadError.status === 403
                        ? 'You do not have permission to download invoices.'
                        : downloadError.status === 404
                            ? 'This order no longer exists.'
                            : downloadError.message || 'Unable to generate the invoice.';
                    setInvoiceError(message);
                    toast.error(message);
                } finally {
                    setInvoiceBusy('');
                }
            };

            const handleShareWhatsApp = async () => {
                if (invoiceBusy) return;

                // Read the ID and phone from the saved backend order — the admin
                // never re-enters them. `detail` has the freshest record; fall
                // back to the list row while details are still loading.
                const source = detail || selectedOrder;
                const orderId = source?.id;

                if (!orderId) {
                    setInvoiceMessage('');
                    const message = 'Order details are not available yet. Please try again.';
                    setInvoiceError(message);
                    toast.error(message);
                    return;
                }

                const phone = source?.customerPhone || source?.contactPhone || detail?.shippingAddress?.phone || '';
                const normalized = normalizeWhatsAppPhone(phone);

                if (!normalized.valid) {
                    setInvoiceMessage('');
                    setInvoiceError(normalized.reason);
                    toast.error(normalized.reason);
                    return;
                }

                setInvoiceBusy('whatsapp');
                setInvoiceMessage('');
                setInvoiceError('');

                try {
                    const { blob, filename } = await downloadInvoice(orderId);
                    saveBlob(blob, filename);

                    const sourceDetail = detail || selectedOrder || {};
                    const message = buildInvoiceShareMessage({
                        customerName: sourceDetail.customerName || sourceDetail.contactName || '',
                        orderNumber: sourceDetail.orderNumber,
                        orderStatus: sourceDetail.status,
                        paymentStatus: sourceDetail.paymentStatus,
                    });

                    window.open(buildWhatsAppInvoiceUrl(normalized.e164, message), '_blank', 'noopener,noreferrer');
                    const successMessage = `Invoice ${filename} downloaded. The customer's WhatsApp chat is open — attach the downloaded PDF and send the message.`;
                    setInvoiceMessage(successMessage);
                    toast.success(successMessage);
                } catch (shareError) {
                    const errorMessage = shareError.status === 403
                        ? 'You do not have permission to download invoices.'
                        : shareError.status === 404
                            ? 'This order no longer exists.'
                            : shareError.message || 'Unable to prepare the invoice for sharing.';
                    setInvoiceError(errorMessage);
                    toast.error(errorMessage);
                } finally {
                    setInvoiceBusy('');
                }
            };

        const pagination = data.pagination || {};

        const columns = [
            {
                key: 'orderNumber',
                header: 'Order #',
                render: order => <strong>#{order.orderNumber}</strong>,
            },
            {
                key: 'customer',
                header: 'Customer',
                render: order => (
                    <div className="order-customer">
                        <strong>{order.customerName || '-'}</strong>
                        {order.customerEmail && <span>{order.customerEmail}</span>}
                    </div>
                ),
            },
            {
                key: 'contact',
                header: 'Contact',
                render: order => order.customerPhone || order.contactPhone || '-',
            },
            {
                key: 'orderDate',
                header: 'Date',
                render: order => formatDate(order.orderDate),
            },
            {
                key: 'total',
                header: 'Total',
                align: 'right',
                render: order => formatMoney(order.total),
            },
            {
                key: 'source',
                header: 'Source',
                render: order => order.source === 'manual' ? 'Manual' : order.source === 'web' ? 'Website' : 'WhatsApp',
            },
            {
                key: 'paymentStatus',
                header: 'Payment',
                render: order => (
                    <span className={paymentBadgeClass(order.paymentStatus)}>
                        {paymentLabel(order.paymentStatus)}
                    </span>
                ),
            },
            {
                key: 'status',
                header: 'Status',
                render: order => (
                    <span className={statusBadgeClass(order.status)}>
                        {statusLabel(order.status)}
                    </span>
                ),
            },
            {
                key: 'actions',
                header: 'Action',
                align: 'right',
                render: order => (
                    <button
                        type="button"
                        className="btn btn-outline btn-small"
                        onClick={event => {
                            event.stopPropagation();
                            handleView(order);
                        }}
                    >
                        View
                    </button>
                ),
            },
        ];

        return (
            <section className="admin-page">
                <PageHeader
                    eyebrow="Sales"
                    title="Orders"
                    subtitle={`${pagination.totalOrders ?? data.orders.length} customer orders.`}
                    actions={<button type="button" className="btn btn-primary" onClick={() => {
                        setNotice('');
                        setShowCreateOrder(true);
                    }}>Create order</button>}
                />
                {notice && <div className="admin-alert admin-alert-success">{notice}</div>}
                <DataTable
                    ariaLabel="Orders"
                    columns={columns}
                    rows={data.orders}
                    rowKey="id"
                    loading={loading}
                    error={error}
                    emptyTitle="No orders found"
                    emptyMessage="Try another search or filter."
                    onRowClick={handleView}
                    toolbar={(
                        <div className="admin-toolbar order-toolbar">
                            <SearchField
                                id="order-search"
                                label="Search orders"
                                value={search}
                                placeholder="Search by order number, name, email or phone..."
                                onChange={(value) => {
                                    setPage(1);
                                    setSearch(value);
                                }}
                            />
                            <div className="order-filter order-filter--status">
                                <label htmlFor="order-status-filter">Order Status</label>
                                <span className="order-select-wrap">
                                    <select
                                        id="order-status-filter"
                                        value={statusFilter}
                                        onChange={event => {
                                            setPage(1);
                                            setStatusFilter(event.target.value);
                                        }}
                                    >
                                        <option value="">All order statuses</option>
                                        {ORDER_STATUS_OPTIONS.map(status => (
                                            <option key={status} value={status}>{statusLabel(status)}</option>
                                        ))}
                                    </select>
                                    <ChevronDown className="order-select-chevron" size={16} aria-hidden="true" />
                                </span>
                            </div>
                            <div className="order-filter order-filter--payment">
                                <label htmlFor="payment-status-filter">Payment Status</label>
                                <span className="order-select-wrap">
                                    <select
                                        id="payment-status-filter"
                                        value={paymentFilter}
                                        onChange={event => {
                                            setPage(1);
                                            setPaymentFilter(event.target.value);
                                        }}
                                    >
                                        <option value="">All payment statuses</option>
                                        {PAYMENT_STATUS_OPTIONS.map(payment => (
                                            <option key={payment} value={payment}>{paymentLabel(payment)}</option>
                                        ))}
                                    </select>
                                    <ChevronDown className="order-select-chevron" size={16} aria-hidden="true" />
                                </span>
                            </div>
                        </div>
                    )}
                    pagination={(
                        <Pagination
                            page={pagination.page || page}
                            pageSize={10}
                            total={pagination.totalOrders ?? data.orders.length}
                            onPageChange={(nextPage) => setPage(nextPage)}
                            loading={loading}
                            itemLabel="orders"
                        />
                    )}
                />
            {selectedOrder && (
                <div
                    className="order-modal-overlay"
                    onClick={event => event.target === event.currentTarget && closeView()}
                >
                    <div className="order-modal" role="dialog" aria-modal="true" aria-label="Order details">
                        <div className="order-modal-header">
                            <div>
                                <p className="order-modal-eyebrow">Order details</p>
                                <h2>#{detail?.orderNumber || selectedOrder.orderNumber}</h2>
                            </div>
                            <button
                                type="button"
                                className="order-modal-close"
                                onClick={closeView}
                                aria-label="Close order details"
                            >
                                ×
                            </button>
                        </div>

                        {detailLoading ? (
                            <div className="admin-state">Loading order details...</div>
                        ) : detailError ? (
                            <div className="admin-alert">{detailError}</div>
                        ) : detail ? (
                            <>
                                <div className="order-status-manage">
                                    <div className="order-status-fields">
                                        <div className="order-status-field">
                                            <label htmlFor="order-detail-status">Order Status</label>
                                            <span className="order-status-select-wrap">
                                                <select
                                                    id="order-detail-status"
                                                    value={detail.status}
                                                    disabled={savingField !== ''}
                                                    onChange={event => handleStatusChange('status', event.target.value)}
                                                >
                                                    {ORDER_STATUS_OPTIONS.map(status => (
                                                        <option key={status} value={status}>{statusLabel(status)}</option>
                                                    ))}
                                                </select>
                                                <ChevronDown className="order-status-chevron" size={16} aria-hidden="true" />
                                            </span>
                                            {savingField === 'status' && <span className="order-status-saving">Saving…</span>}
                                        </div>

                                        <div className="order-status-field">
                                            <label htmlFor="order-detail-payment-status">Payment Status</label>
                                            <span className="order-status-select-wrap">
                                                <select
                                                    id="order-detail-payment-status"
                                                    value={detail.paymentStatus}
                                                    disabled={savingField !== ''}
                                                    onChange={event => handleStatusChange('paymentStatus', event.target.value)}
                                                >
                                                    {PAYMENT_STATUS_OPTIONS.map(payment => (
                                                        <option key={payment} value={payment}>{paymentLabel(payment)}</option>
                                                    ))}
                                                </select>
                                                <ChevronDown className="order-status-chevron" size={16} aria-hidden="true" />
                                            </span>
                                            {savingField === 'paymentStatus' && <span className="order-status-saving">Saving…</span>}
                                        </div>
                                    </div>

                                    {statusError && <div className="admin-alert order-status-feedback">{statusError}</div>}
                                    {statusSuccess && <div className="order-status-success order-status-feedback">{statusSuccess}</div>}

                                    <div className="order-invoice-buttons">
                                        <button
                                            type="button"
                                            className="btn btn-outline order-invoice-btn"
                                            onClick={handleDownloadInvoice}
                                            disabled={Boolean(invoiceBusy)}
                                        >
                                            <FileText size={15} />
                                            {invoiceBusy === 'download' ? 'Generating…' : 'Download Invoice PDF'}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-outline order-invoice-btn order-invoice-btn--whatsapp"
                                            onClick={handleShareWhatsApp}
                                            disabled={Boolean(invoiceBusy)}
                                        >
                                            <MessageCircle size={15} />
                                            {invoiceBusy === 'whatsapp' ? 'Preparing…' : 'Share Invoice on WhatsApp'}
                                        </button>
                                    </div>
                                    {invoiceError && <div className="admin-alert order-status-feedback">{invoiceError}</div>}
                                    {invoiceMessage && <div className="order-status-success order-status-feedback">{invoiceMessage}</div>}
                                </div>

                                <div className="order-modal-grid">
                                    <div className="order-modal-section">
                                        <h3>Customer</h3>
                                        <p><strong>{detail.customerName || '-'}</strong></p>
                                        {detail.customerEmail && <p>{detail.customerEmail}</p>}
                                        {detail.customerPhone && <p>{detail.customerPhone}</p>}
                                        <p className="order-modal-muted">
                                            {detail.customerId
                                                ? `Registered customer #${detail.customerId}`
                                                : 'Guest order (no account)'}
                                        </p>
                                    </div>
                                    <div className="order-modal-section">
                                        <h3>Shipping address</h3>
                                        {detail.shippingAddress ? (
                                            <p>
                                                {detail.shippingAddress.fullName}<br />
                                                {detail.shippingAddress.line1}<br />
                                                {detail.shippingAddress.city}, {detail.shippingAddress.state} {detail.shippingAddress.postalCode}<br />
                                                {detail.shippingAddress.country}
                                                {detail.shippingAddress.phone && <><br />{detail.shippingAddress.phone}</>}
                                            </p>
                                        ) : (
                                            <p className="order-modal-muted">No shipping address on record.</p>
                                        )}
                                    </div>
                                    {detail.billingAddress && (
                                        <div className="order-modal-section">
                                            <h3>Billing address</h3>
                                            <p>
                                                {detail.billingAddress.fullName}<br />
                                                {detail.billingAddress.line1}<br />
                                                {detail.billingAddress.city}, {detail.billingAddress.state} {detail.billingAddress.postalCode}<br />
                                                {detail.billingAddress.country}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                <div className="order-modal-section">
                                    <h3>Items</h3>
                                    {detail.items.length ? (
                                        <div className="admin-table-wrap">
                                            <table className="admin-table order-items-table">
                                                <thead>
                                                    <tr>
                                                        <th>Product</th>
                                                        <th>Size</th>
                                                        <th>Qty</th>
                                                        <th>Unit price</th>
                                                        <th>Total</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {detail.items.map(item => (
                                                        <tr key={item.id}>
                                                            <td>{item.productName}</td>
                                                            <td>{item.size || '-'}</td>
                                                            <td>{item.quantity}</td>
                                                            <td>{formatMoney(item.unitPrice)}</td>
                                                            <td>{formatMoney(item.lineTotal)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <p className="order-modal-muted">No items recorded for this order.</p>
                                    )}
                                </div>

                                <div className="order-modal-totals">
                                    <div><span>Subtotal</span><strong>{formatMoney(detail.subtotal)}</strong></div>
                                    {Number(detail.discount) > 0 && <div><span>Discount</span><strong>−{formatMoney(detail.discount)}</strong></div>}
                                    <div><span>Shipping</span><strong>{formatMoney(detail.shipping)}</strong></div>
                                    {Number(detail.tax) > 0 && <div><span>Tax</span><strong>{formatMoney(detail.tax)}</strong></div>}
                                    <div className="order-modal-total"><span>Total</span><strong>{formatMoney(detail.total)}</strong></div>
                                </div>
                                {(detail.paymentMethod || detail.paymentReference || detail.shippingMethod || detail.customerNote || detail.source) && (
                                    <div className="order-modal-section">
                                        <h3>Order information</h3>
                                        {detail.source && <p>Source: {detail.source === 'manual' ? 'Manual order' : detail.source}</p>}
                                        {detail.paymentMethod && <p>Payment method: {detail.paymentMethod}</p>}
                                        {detail.paymentReference && <p>Payment reference: {detail.paymentReference}</p>}
                                        {detail.shippingMethod && <p>Shipping method: {detail.shippingMethod}</p>}
                                        {detail.customerNote && <p>Customer note: {detail.customerNote}</p>}
                                        {detail.notes && <p>Internal notes: {detail.notes}</p>}
                                    </div>
                                )}

                                <div className="order-modal-dates">
                                    <span>Placed: {formatDateTime(detail.orderDate)}</span>
                                    {detail.updatedAt && detail.updatedAt !== detail.orderDate && (
                                        <span>Updated: {formatDateTime(detail.updatedAt)}</span>
                                    )}
                                </div>
                            </>
                        ) : null}
                    </div>
                </div>
            )}
            {showCreateOrder && (
                <ManualOrderModal
                    onClose={() => setShowCreateOrder(false)}
                    onCreated={handleManualOrderCreated}
                />
            )}
        </section>
        );

    }
