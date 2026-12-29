import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import Pagination from '../../components/admin/Pagination/Pagination';
import SearchField from '../../components/admin/SearchField';
import { deleteProduct, deleteProducts, fetchProducts } from '../../services/productService';
import { isProductAvailable } from '../../utils/stock';
import { useToast } from '../../components/admin/ToastContext';

const inrNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const formatMoney = (value) => `₹${inrNumber.format(Number(value || 0))}`;

/**
 * Header checkbox for the selection column. DataTable's built-in selection
 * emits generic "row N" labels; products keep the descriptive
 * "Select all products on this page" / "Select <name>" labels and the
 * indeterminate state used before the migration.
 */
function SelectAllProductsCheckbox({ checked, indeterminate, disabled, onChange }) {
    const selectAllRef = useRef(null);

    useEffect(() => {
        if (selectAllRef.current) {
            selectAllRef.current.indeterminate = indeterminate;
        }
    }, [indeterminate]);

    return (
        <input
            ref={selectAllRef}
            type="checkbox"
            className="admin-checkbox"
            aria-label="Select all products on this page"
            checked={checked}
            disabled={disabled}
            onChange={event => onChange(event.target.checked)}
        />
    );
}

export default function Products() {
    const toast = useToast();
    const [data, setData] = useState({ products: [], pagination: {} });
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [deletingId, setDeletingId] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [selectedIds, setSelectedIds] = useState(() => new Set());
    const [bulkDeleting, setBulkDeleting] = useState(false);
    const [showBulkConfirm, setShowBulkConfirm] = useState(false);

    const load = async () => {
        setLoading(true);
        setLoadError('');

        try {
            const result = await fetchProducts({
                page,
                limit: 10,
                search,
                admin: true,
            });

            setData(result);
        } catch (loadError) {
            setLoadError(
                loadError.status === 401
                    ? 'Your session has expired.'
                    : 'Unable to load products.'
            );
        } finally {
            setLoading(false);
        }
    };
    useEffect(() => { load(); }, [page, search]);

    const handleDelete = async product => {
        if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
        setDeletingId(product.id); setError(''); setNotice('');
        try {
            await deleteProduct(product.id);
            // A product deleted individually may still sit in the selection.
            setSelectedIds(previous => {
                const next = new Set(previous);
                next.delete(product.id);
                return next;
            });
            toast.success(`Deleted "${product.name}".`);
            await load();
        } catch (deleteError) {
            const message = deleteError.status === 401 ? 'Your session has expired. Please sign in again.' : deleteError.message;
            setError(message);
            toast.error(message);
        } finally { setDeletingId(null); }
    };

    const handleToggleSelect = (id, checked) => {
        setSelectedIds(previous => {
            const next = new Set(previous);
            if (checked) next.add(id); else next.delete(id);
            return next;
        });
    };

    const handleToggleSelectAll = checked => {
        setSelectedIds(previous => {
            const next = new Set(previous);
            data.products.forEach(product => {
                if (checked) next.add(product.id); else next.delete(product.id);
            });
            return next;
        });
    };

    const clearSelection = () => setSelectedIds(new Set());

    const handleBulkDelete = async () => {
        if (bulkDeleting || selectedIds.size === 0) return;
        const ids = [...selectedIds];
        setBulkDeleting(true);
        setError('');
        setNotice('');
        try {
            const result = await deleteProducts(ids);
            const deletedIds = new Set(result.deletedIds || []);
            const notFoundIds = new Set(result.notFoundIds || []);

            // Drop every id the server confirmed as gone (deleted now, or
            // already missing) so stale rows can never be re-submitted.
            setSelectedIds(previous => {
                const next = new Set(previous);
                deletedIds.forEach(id => next.delete(id));
                notFoundIds.forEach(id => next.delete(id));
                return next;
            });
            setShowBulkConfirm(false);

            const deletedCount = result.deletedCount ?? deletedIds.size;
            const missingCount = notFoundIds.size;
            const noticeMessage = missingCount > 0
                ? `Deleted ${deletedCount} product${deletedCount === 1 ? '' : 's'}. ${missingCount} selected product${missingCount === 1 ? ' was' : 's were'} no longer found.`
                : `Deleted ${deletedCount} product${deletedCount === 1 ? '' : 's'}.`;
            setNotice(noticeMessage);
            toast.success(noticeMessage);
            await load();
        } catch (bulkError) {
            const message = bulkError.status === 401
                ? 'Your session has expired. Please sign in again.'
                : bulkError.message || 'Failed to delete selected products.';
            setError(message);
            toast.error(message);
        } finally {
            setBulkDeleting(false);
        }
    };

    const pagination = data.pagination || {};
    const selectableIds = data.products.map(product => product.id);
    const selectedOnPage = selectableIds.filter(id => selectedIds.has(id)).length;
    const allSelectedOnPage = selectableIds.length > 0 && selectedOnPage === selectableIds.length;
    const someSelectedOnPage = selectedOnPage > 0 && !allSelectedOnPage;

    const columns = [
        {
            key: 'select',
            header: (
                <SelectAllProductsCheckbox
                    checked={allSelectedOnPage}
                    indeterminate={someSelectedOnPage}
                    disabled={loading || bulkDeleting || selectableIds.length === 0}
                    onChange={handleToggleSelectAll}
                />
            ),
            className: 'admin-table-checkbox',
            render: product => (
                <input
                    type="checkbox"
                    className="admin-checkbox"
                    aria-label={`Select ${product.name}`}
                    checked={selectedIds.has(product.id)}
                    disabled={bulkDeleting}
                    onChange={event => handleToggleSelect(product.id, event.target.checked)}
                />
            ),
        },
        {
            key: 'product',
            header: 'Product',
            render: product => (
                <div className="admin-product-cell">
                    <img src={product.imageUrl || '/placeholder-product.jpg'} alt="" loading="lazy" decoding="async" width={48} height={56} />
                    <span>{product.name}</span>
                </div>
            ),
        },
        {
            key: 'brand',
            header: 'Brand',
            render: product => product.brand || '-',
        },
        {
            key: 'category',
            header: 'Category',
            render: product => product.fragranceType || product.category || '-',
        },
        {
            key: 'price',
            header: 'Price',
            align: 'right',
            render: product => formatMoney(product.price),
        },
        {
            key: 'status',
            header: 'Status',
            render: product => (
                <span className={isProductAvailable(product) ? 'status status-good' : 'status'}>
                    {isProductAvailable(product) ? 'In stock' : 'Out of stock'}
                </span>
            ),
        },
    ];

    const renderActions = product => (
        <>
            <Link className="btn btn-outline btn-small" to={`/admin/products/${product.id}/edit`}>Edit</Link>
            <button
                className="btn btn-danger btn-small"
                type="button"
                disabled={deletingId === product.id || bulkDeleting}
                onClick={() => handleDelete(product)}
            >
                {deletingId === product.id ? 'Deleting...' : 'Delete'}
            </button>
        </>
    );

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Catalog"
                title="Products"
                subtitle={`${pagination.totalProducts ?? data.products.length} products in your catalog.`}
                actions={(
                    <>
                        <Link className="btn btn-outline" to="/admin/products/bulk">
                            Bulk Manage
                        </Link>

                        <Link className="btn btn-primary" to="/admin/products/new">
                            Create product
                        </Link>
                    </>
                )}
            />

            <DataTable
                ariaLabel="Products"
                columns={columns}
                rows={data.products}
                rowKey="id"
                loading={loading}
                error={loadError}
                emptyTitle="No products found"
                emptyMessage="Try another search or add your first product."
                rowActions={renderActions}
                toolbar={(
                    <>
                        <div className="admin-toolbar products-toolbar">
                            <SearchField
                                id="product-search"
                                label="Search products"
                                value={search}
                                placeholder="Search by name, brand or fragrance family..."
                                onChange={(value) => {
                                    setPage(1);
                                    setSearch(value);
                                }}
                            />
                        </div>
                        {error && <div className="admin-alert">{error}</div>}
                        {notice && <div className="admin-alert admin-alert-success">{notice}</div>}

                        {selectedIds.size > 0 && (
                            <div className="admin-bulk-bar" role="toolbar" aria-label="Bulk product actions">
                                <span className="admin-bulk-count">
                                    {selectedIds.size} product{selectedIds.size === 1 ? '' : 's'} selected
                                </span>
                                <div className="admin-bulk-actions">
                                    <button
                                        className="btn btn-danger"
                                        type="button"
                                        disabled={bulkDeleting}
                                        onClick={() => setShowBulkConfirm(true)}
                                    >
                                        Delete Selected
                                    </button>
                                    <button
                                        className="btn btn-outline"
                                        type="button"
                                        disabled={bulkDeleting}
                                        onClick={clearSelection}
                                    >
                                        Clear Selection
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
                pagination={(
                    <Pagination
                        page={pagination.page || page}
                        pageSize={10}
                        total={pagination.totalProducts ?? data.products.length}
                        onPageChange={(nextPage) => setPage(nextPage)}
                        loading={loading}
                        itemLabel="products"
                    />
                )}
            />

            {showBulkConfirm && (
                <div
                    className="admin-modal-overlay"
                    onClick={event => {
                        if (event.target === event.currentTarget && !bulkDeleting) setShowBulkConfirm(false);
                    }}
                >
                    <div
                        className="admin-modal"
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="bulk-delete-title"
                        aria-describedby="bulk-delete-desc"
                    >
                        <div className="admin-modal-header">
                            <h2 id="bulk-delete-title">
                                Delete {selectedIds.size} product{selectedIds.size === 1 ? '' : 's'}?
                            </h2>
                        </div>
                        <p id="bulk-delete-desc" className="admin-modal-text">
                            You are about to permanently delete {selectedIds.size} selected product{selectedIds.size === 1 ? '' : 's'} from your catalog.
                            This action cannot be undone.
                        </p>
                        <div className="admin-modal-actions">
                            <button
                                className="btn btn-outline"
                                type="button"
                                disabled={bulkDeleting}
                                onClick={() => setShowBulkConfirm(false)}
                            >
                                Cancel
                            </button>
                            <button
                                className="btn btn-danger"
                                type="button"
                                disabled={bulkDeleting}
                                onClick={handleBulkDelete}
                            >
                                {bulkDeleting ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
