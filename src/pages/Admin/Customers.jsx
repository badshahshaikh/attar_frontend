import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Search, X } from 'lucide-react';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import CustomerForm from '../../components/admin/CustomerForm';
import Modal from '../../components/admin/Modal';
import StatusBadge from '../../components/admin/StatusBadge';
import './Customers.css';
import {
    createCustomer,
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

const initials = (name) => {
    if (!name) return '?';
    return name
        .split(/\s+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase())
        .slice(0, 2)
        .join('');
};

export default function Customers() {
    const navigate = useNavigate();
    const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 640);

    const [data, setData] = useState({ customers: [], pagination: {} });
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [sortBy, setSortBy] = useState('createdAt');
    const [sortDirection, setSortDirection] = useState('desc');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [formCustomer, setFormCustomer] = useState(null);
    const [formError, setFormError] = useState('');
    const [saving, setSaving] = useState(false);
    const [formDirty, setFormDirty] = useState(false);
    const listRequestId = useRef(0);
    const formRef = useRef(null);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 640);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const load = useCallback(async () => {
        const requestId = ++listRequestId.current;
        setError('');
        try {
            const result = await fetchCustomers({
                page,
                limit: pageSize,
                search,
                status,
                sortBy,
                sortDirection
            });
            if (requestId === listRequestId.current) setData(result);
        } catch (loadError) {
            if (requestId === listRequestId.current) {
                setError(
                    loadError.status === 401
                        ? 'Your session has expired.'
                        : loadError.status === 403
                            ? 'You do not have permission to view customers.'
                            : 'Unable to load customers.'
                );
            }
        } finally {
            if (requestId === listRequestId.current) setLoading(false);
        }
    }, [page, pageSize, search, status, sortBy, sortDirection]);

    useEffect(() => { load(); }, [load]);

    const prepareListChange = () => {
        setError('');
        setLoading(true);
    };

    const clearFilters = () => {
        setError('');
        setSearch('');
        setStatus('');
        setPage(1);
    };

    const openDetails = (customer) => {
        navigate(`/admin/customers/${customer.id}`);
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
            } else {
                await createCustomer(payload);
                setNotice('Customer created successfully.');
            }
            setFormCustomer(null);
            setFormDirty(false);
            if (page === 1) await load();
            else setPage(1);
        } catch (saveError) {
            const message = saveError.status === 401
                    ? 'Your session has expired. Please sign in again.'
                    : saveError.status === 403
                        ? 'You do not have permission to manage customers.'
                        : [400, 409].includes(saveError.status)
                            ? saveError.message
                            : 'Failed to save customer.';
            setError(message);
            setFormError(message);
            setLoading(false);
        } finally {
            setSaving(false);
        }
    };

    const pagination = data.pagination || {};
    const filtersActive = Boolean(search || status);
    const customers = data.customers || [];

    const columns = [
        {
            key: 'customer',
            header: 'Customer',
            searchable: true,
            render: (customer) => {
                const name = customer.fullName || '-';
                return (
                    <div className="customer-cell">
                        <span className="customer-avatar-small">{initials(name)}</span>
                        <div>
                            <div className="customer-cell-name">{name}</div>
                            <div className="customer-cell-contact">
                                {customer.email ? <p className="customer-cell-line">{customer.email}</p> : null}
                                {customer.phone ? <p className="customer-cell-line">{customer.phone}</p> : null}
                                {!customer.email && !customer.phone && <p className="customer-cell-line customer-cell-line-muted">No contact details</p>}
                            </div>
                        </div>
                    </div>
                );
            }
        },
        { key: 'orderCount', header: 'Orders', align: 'right', sortable: true, sortKey: 'orderCount', render: (customer) => customer.orderCount ?? 0 },
        { key: 'totalSpent', header: 'Total spent', align: 'right', sortable: true, sortKey: 'totalOrderValue', render: (customer) => `₹${Number(customer.totalOrderValue || 0).toLocaleString('en-IN')}` },
        { key: 'status', header: 'Status', render: (customer) => <StatusBadge status={customer.status} /> },
        { key: 'registeredAt', header: 'Joined', sortable: true, sortKey: 'createdAt', render: (customer) => formatDate(customer.registeredAt) },
        {
            key: 'actions',
            header: 'Actions',
            align: 'center',
            render: (customer) => (
                <div className="admin-row-actions">
                    <button type="button" className="btn btn-outline btn-small" onClick={() => openDetails(customer)}>View</button>
                    <button type="button" className="btn btn-outline btn-small" onClick={() => {
                        setFormError('');
                        setFormCustomer(customer);
                    }}>Edit</button>
                </div>
            )
        }
    ];

    const emptyTitle = filtersActive ? 'No customers match your filters' : 'No customers found';
    const emptyMessage = filtersActive ? 'Clear filters or try another search.' : 'Try another search or filter.';
    const totalCustomers = pagination.totalCustomers ?? customers.length;
    const toolbar = (
        <div className="admin-toolbar">
            <label>
                <span>Status</span>
                <span className="admin-select-wrap">
                    <select value={status} onChange={(event) => { prepareListChange(); setPage(1); setStatus(event.target.value); }}>
                        <option value="">All statuses</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                    </select>
                    <ChevronDown className="admin-select-chevron" size={16} aria-hidden="true" />
                </span>
            </label>
            {filtersActive && (
                <button type="button" className="btn btn-outline" onClick={clearFilters}>
                    Clear filters
                </button>
            )}
        </div>
    );
    const toolbarEnd = (
        <span className="admin-toolbar-count" role="status" aria-live="polite">
            {totalCustomers} {totalCustomers === 1 ? 'customer' : 'customers'}
        </span>
    );

    if (isMobile) {
        return (
            <section className="admin-page">
                <PageHeader
                    eyebrow="Customers"
                    title="Customer Management"
                    subtitle={`${pagination.totalCustomers ?? customers.length} customers.`}
                    actions={
                        <button className="btn btn-primary" type="button" onClick={() => { setFormError(''); setFormCustomer({}); }}>
                            Add Customer
                        </button>
                    }
                />

                {error && <div className="admin-alert" role="alert">{error}</div>}
                {notice && <div className="admin-alert admin-alert-success" role="status">{notice}</div>}

                <div className="customer-mobile-toolbar">
                    <div className="admin-data-table-search">
                        <label htmlFor="customers-mobile-search">Search customers</label>
                        <div>
                            <span className="admin-search-icon" aria-hidden="true"><Search size={16} /></span>
                            <input
                                id="customers-mobile-search"
                                type="search"
                                value={search}
                                placeholder="Search by name, phone or email"
                                onChange={(event) => { prepareListChange(); setPage(1); setSearch(event.target.value); }}
                            />
                            {search && (
                                <button
                                    type="button"
                                    className="admin-search-clear"
                                    aria-label="Clear search"
                                    onClick={() => { prepareListChange(); setPage(1); setSearch(''); }}
                                >
                                    <X size={16} aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="admin-toolbar">
                        <label>
                            <span>Status</span>
                            <span className="admin-select-wrap">
                                <select value={status} onChange={(event) => { prepareListChange(); setPage(1); setStatus(event.target.value); }}>
                                    <option value="">All statuses</option>
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                </select>
                                <ChevronDown className="admin-select-chevron" size={16} aria-hidden="true" />
                            </span>
                        </label>
                        {filtersActive && (
                            <button type="button" className="btn btn-outline" onClick={clearFilters}>
                                Clear filters
                            </button>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div className="admin-table-wrap" aria-busy="true">
                        {Array.from({ length: 5 }).map((_, index) => (
                            <div key={index} className="customer-card customer-card--skeleton">
                                <span className="admin-skeleton" style={{ width: '44px', height: '44px', display: 'block', borderRadius: '50%' }} />
                                <span className="admin-skeleton" style={{ width: '40%' }} />
                                <span className="admin-skeleton" style={{ width: '30%' }} />
                                <span className="admin-skeleton" />
                                <span className="admin-skeleton" />
                            </div>
                        ))}
                    </div>
                ) : customers.length === 0 ? (
                    <div className="admin-state" role="status" aria-live="polite">
                        <h2>{emptyTitle}</h2>
                        <p>{emptyMessage}</p>
                        {filtersActive && <button type="button" className="btn btn-primary" onClick={clearFilters}>Clear filters</button>}
                    </div>
                ) : (
                    <div className="customer-cards">
                        {customers.map((customer) => (
                            <article key={customer.id} className="customer-card">
                                <div className="customer-card-header">
                                    <span className="customer-avatar-small">{initials(customer.fullName)}</span>
                                    <div>
                                        <h3>{customer.fullName || '-'}</h3>
                                        {customer.email && <p>{customer.email}</p>}
                                        {customer.phone && <p>{customer.phone}</p>}
                                        {!customer.email && !customer.phone && <p className="customer-cell-line-muted">No contact details</p>}
                                    </div>
                                    <StatusBadge status={customer.status} />
                                </div>
                                <div className="customer-card-body">
                                    <div>
                                        <span>Orders</span>
                                        <strong>{customer.orderCount ?? 0}</strong>
                                    </div>
                                    <div>
                                        <span>Total spent</span>
                                        <strong>₹{Number(customer.totalOrderValue || 0).toLocaleString('en-IN')}</strong>
                                    </div>
                                    <div>
                                        <span>Joined</span>
                                        <strong>{formatDate(customer.registeredAt)}</strong>
                                    </div>
                                </div>
                                <div className="customer-card-actions">
                                    <button type="button" className="btn btn-outline" onClick={() => openDetails(customer)}>View</button>
                                    <button type="button" className="btn btn-outline" onClick={() => {
                                        setFormError('');
                                        setFormCustomer(customer);
                                    }}>Edit</button>
                                </div>
                            </article>
                        ))}
                    </div>
                )}

                {formCustomer && (
                    <Modal
                        isOpen
                        size="wide"
                        title={formCustomer.id ? 'Edit Customer' : 'Add Customer'}
                        onClose={() => setFormCustomer(null)}
                        submitting={saving}
                        primaryLabel={formCustomer.id ? 'Save Customer' : 'Create Customer'}
                        dirty={formDirty}
                        onDirtyChange={setFormDirty}
                        onPrimary={() => formRef.current?.requestSubmit()}
                    >
                        <CustomerForm
                            ref={formRef}
                            initialValues={formCustomer}
                            submitError={formError}
                            onSubmit={handleSaveCustomer}
                            submitting={saving}
                        />
                    </Modal>
                )}
            </section>
        );
    }

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Customers"
                title="Customer Management"
                subtitle={`${pagination.totalCustomers ?? customers.length} customers.`}
                actions={
                    <button className="btn btn-primary" type="button" onClick={() => { setFormError(''); setFormCustomer({}); }}>
                        Add Customer
                    </button>
                }
            />

            {error && (
                <div className="admin-alert" role="alert">
                    {error}
                    <button type="button" className="btn btn-outline" style={{ marginLeft: 10 }} onClick={load}>Retry</button>
                </div>
            )}
            {notice && <div className="admin-alert admin-alert-success" role="status">{notice}</div>}

                <DataTable
                    ariaLabel="Customers"
                    columns={columns}
                    rows={customers}
                    rowKey="id"
                    loading={loading}
                    emptyTitle={emptyTitle}
                    emptyMessage={emptyMessage}
                searchValue={search}
                searchLabel="Search customers"
                searchPlaceholder="Search by name, phone or email"
                onSearchChange={(nextSearch) => {
                    prepareListChange();
                    setPage(1);
                    setSearch(nextSearch);
                }}
                sorting={{ key: sortBy, direction: sortDirection }}
                onSortChange={({ key, direction }) => {
                    prepareListChange();
                    setPage(1);
                    setSortBy(key);
                    setSortDirection(direction);
                }}
                allowColumnVisibility
                paginationState={{
                    currentPage: pagination.page || page,
                    pageSize: pagination.limit || pageSize,
                    totalRecords: pagination.totalCustomers ?? customers.length,
                    totalPages: pagination.totalPages,
                }}
                pageSizeOptions={[10, 25, 50]}
                paginationItemLabel="customers"
                onPageChange={(nextPage) => {
                    prepareListChange();
                    setPage(nextPage);
                }}
                onPageSizeChange={(nextPageSize) => {
                    prepareListChange();
                    setPage(1);
                    setPageSize(nextPageSize);
                }}
                toolbar={toolbar}
                toolbarEnd={toolbarEnd}
            />

            {formCustomer && (
                <Modal
                    isOpen
                    size="wide"
                    title={formCustomer.id ? 'Edit Customer' : 'Add Customer'}
                    onClose={() => setFormCustomer(null)}
                    submitting={saving}
                    primaryLabel={formCustomer.id ? 'Save Customer' : 'Create Customer'}
                    dirty={formDirty}
                    onDirtyChange={setFormDirty}
                    onPrimary={() => formRef.current?.requestSubmit()}
                >
                    <CustomerForm
                        ref={formRef}
                        initialValues={formCustomer}
                        submitError={formError}
                        onSubmit={handleSaveCustomer}
                        submitting={saving}
                    />
                </Modal>
            )}
        </section>
    );
}
