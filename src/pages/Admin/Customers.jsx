import React, { useEffect, useState } from 'react';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import CustomerForm from '../../components/admin/CustomerForm';
import { fetchCustomers, createCustomer } from '../../services/adminUserService';

const formatDate = (value) => (
    value
        ? new Date(value).toLocaleDateString('en-IN', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        })
        : '-'
);

export default function Customers() {
    const [data, setData] = useState({ customers: [], pagination: {} });
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [creating, setCreating] = useState(false);

    const load = async () => {
        setLoading(true);
        setError('');

        try {
            const result = await fetchCustomers({
                page,
                limit: 10,
                search
            });

            setData(result);
        } catch (loadError) {
            setError(
                loadError.status === 401
                    ? 'Your session has expired.'
                    : loadError.status === 403
                        ? 'You do not have permission to view registered users.'
                        : 'Unable to load customers.'
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, [page, search]);

    const handleCreateCustomer = async (payload) => {
        setCreating(true);
        setError('');
        setNotice('');

        try {
            await createCustomer(payload);
            setNotice('Customer created successfully.');
            setShowCreateModal(false);
            await load();
        } catch (createError) {
            setError(
                createError.status === 401
                    ? 'Your session has expired. Please sign in again.'
                    : createError.status === 403
                        ? 'You do not have permission to create customers.'
                        : createError.status === 409
                            ? createError.message
                            : createError.status === 400
                                ? createError.message
                                : 'Failed to create customer.'
            );
        } finally {
            setCreating(false);
        }
    };

    const handleCloseModal = () => {
        if (!creating) setShowCreateModal(false);
    };

    const pagination = data.pagination || {};

    const columns = [
        { key: 'fullName', header: 'Name', render: (customer) => customer.fullName || '-' },
        { key: 'email', header: 'Email', render: (customer) => customer.email || '-' },
        { key: 'phone', header: 'Phone', render: (customer) => customer.phone || '-' },
        { key: 'registeredAt', header: 'Registered Date', render: (customer) => formatDate(customer.registeredAt) },
        {
            key: 'status',
            header: 'Status',
            render: (customer) => (
                <span className={customer.status === 'active' ? 'status status-good' : 'status'}>
                    {customer.status === 'active' ? 'Active' : 'New'}
                </span>
            )
        }
    ];

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Customers"
                title="Registered Users"
                subtitle={`${pagination.totalCustomers ?? data.customers.length} registered customers.`}
                actions={
                    <button
                        className="btn btn-primary"
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                    >
                        Add Customer
                    </button>
                }
            />

            {error && <div className="admin-alert">{error}</div>}
            {notice && <div className="admin-alert admin-alert-success">{notice}</div>}

            <DataTable
                ariaLabel="Registered customers"
                columns={columns}
                rows={data.customers}
                rowKey="id"
                loading={loading}
                error=""
                emptyTitle="No customers found"
                emptyMessage="Try another search."
                toolbar={(
                    <div className="admin-toolbar">
                        <div className="admin-search">
                            <label htmlFor="customer-search">Search users</label>
                            <input
                                id="customer-search"
                                type="search"
                                value={search}
                                onChange={(event) => {
                                    setPage(1);
                                    setSearch(event.target.value);
                                }}
                                placeholder="Search by name, email or phone..."
                            />
                        </div>
                    </div>
                )}
                pagination={(
                    <div className="admin-pagination">
                        <button
                            className="btn btn-outline btn-small"
                            disabled={!pagination.hasPreviousPage || loading}
                            onClick={() => setPage((value) => value - 1)}
                        >
                            Previous
                        </button>
                        <span>Page {pagination.page || page} of {pagination.totalPages || 1}</span>
                        <button
                            className="btn btn-outline btn-small"
                            disabled={!pagination.hasNextPage || loading}
                            onClick={() => setPage((value) => value + 1)}
                        >
                            Next
                        </button>
                    </div>
                )}
            />

            <CustomerForm
                isOpen={showCreateModal}
                onClose={handleCloseModal}
                onSubmit={handleCreateCustomer}
                submitting={creating}
            />
        </section>
    );
}
