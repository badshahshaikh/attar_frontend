import React, { useEffect, useRef } from 'react';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import { useSeoSettings } from '../../features/seo/hooks/useSeoSettings';
import { PAGE_TYPE_LABELS } from '../../features/seo/constants/defaultSeoSettings';
import { CORE_ROUTES } from '../../features/seo/validators/seoValidator';
import '../../styles/admin/shared/admin-shared.css';

const PAGE_TYPE_OPTIONS = [
    { value: 'homepage', label: PAGE_TYPE_LABELS.homepage },
    { value: 'shop', label: PAGE_TYPE_LABELS.shop },
    { value: 'category', label: PAGE_TYPE_LABELS.category },
    { value: 'product', label: PAGE_TYPE_LABELS.product },
];
const ROBOTS = ['index,follow', 'index,nofollow', 'noindex,follow', 'noindex,nofollow'];
const TWITTER_CARDS = ['summary', 'summary_large_image', 'app', 'player'];

function FieldError({ id, message }) {
    if (!message) return null;
    return <div id={id} className="admin-field-error" role="alert">{message}</div>;
}

export default function SeoSettings() {
    const {
        settings, loading, saving, error, success, editing, form, isCreating,
        showJsonEditor, jsonText, jsonError, fieldErrors = {}, isDirty,
        deleteTarget, deleting, coreMissing = [], addingCore,
        productQuery = '', productOptions = [], productsLoading,
        startCreate, startEdit, cancelEdit, handleFieldChange,
        handleSave, requestDelete, cancelDelete, confirmDelete,
        handleJsonSave, setShowJsonEditor, setJsonText,
        addMissingCorePages, searchProducts, selectProduct, isCoreRoute,
        handleDelete: legacyHandleDelete,
    } = useSeoSettings();

    const cancelBtnRef = useRef(null);
    useEffect(() => {
        if (deleteTarget && cancelBtnRef.current) cancelBtnRef.current.focus();
    }, [deleteTarget]);

    useEffect(() => {
        if (!deleteTarget) return undefined;
        const onKey = (e) => { if (e.key === 'Escape' && !deleting) cancelDelete(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [deleteTarget, deleting, cancelDelete]);

    if (loading && settings.length === 0 && !editing && !isCreating) {
        return <section className="admin-page"><div className="admin-state">Loading SEO settings...</div></section>;
    }

    const inForm = isCreating || !!editing;
    const isCore = typeof isCoreRoute === 'function' ? isCoreRoute : (route) => CORE_ROUTES.includes(route);
    const routeLocked = form.page_type === 'homepage' || (!isCreating && isCore(editing?.route_path));
    const isProduct = form.page_type === 'product';

    const columns = [
        { key: 'route_path', header: 'Route', render: (s) => s.route_path || '-' },
        { key: 'page_type', header: 'Page Type', render: (s) => PAGE_TYPE_LABELS[s.page_type] || s.page_type || '-' },
        { key: 'seo_title', header: 'Title', render: (s) => s.seo_title || '-' },
        { key: 'is_published', header: 'Published', render: (s) => (s.is_published ? 'Yes' : 'No') },
    ];

    const err = (name) => fieldErrors[name];
    const describedBy = (name) => err(name) ? `seo-${name}-error` : undefined;

    const onSubmit = async (e) => {
        e.preventDefault();
        await handleSave();
    };

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Website"
                title="SEO Settings"
                subtitle="Manage per-route metadata, Open Graph, Twitter cards, and structured data."
                actions={(
                    <>
                        {!inForm && <button className="btn btn-primary" onClick={startCreate}>New SEO Setting</button>}
                        {inForm && <button className="btn btn-outline" type="button" onClick={() => setShowJsonEditor(!showJsonEditor)}>{showJsonEditor ? 'Form Editor' : 'JSON Editor'}</button>}
                    </>
                )}
            />

            {error && <div className="admin-alert" role="alert">{error}</div>}
            {success && <div className="admin-alert admin-alert-success" role="status">{success}</div>}

            {!inForm ? (
                <div className="admin-form">
                    {coreMissing.length > 0 && (
                        <div className="admin-notice-card">
                            <div>
                                <h3>Missing core SEO pages</h3>
                                <p>Add default SEO rows for: {coreMissing.map((p) => p.route_path).join(', ')}. Existing pages are not changed.</p>
                            </div>
                            <button className="btn btn-primary" type="button" onClick={addMissingCorePages} disabled={addingCore}>
                                {addingCore ? 'Adding...' : 'Add missing core pages'}
                            </button>
                        </div>
                    )}
                    <DataTable
                        ariaLabel="SEO settings"
                        columns={columns}
                        rows={settings}
                        rowKey="route_path"
                        loading={loading && settings.length === 0}
                        emptyTitle="No SEO settings yet"
                        emptyMessage="Create one to get started."
                        rowActions={(s) => (
                            <>
                                <button className="btn btn-outline" onClick={() => startEdit(s)}>Edit</button>
                                <button className="btn btn-outline" onClick={() => (requestDelete ? requestDelete(s) : legacyHandleDelete?.(s.route_path))}>Delete</button>
                            </>
                        )}
                    />
                </div>
            ) : showJsonEditor ? (
                <div className="admin-form">
                    <div className="admin-field admin-field-wide">
                        <span>JSON Configuration</span>
                        <textarea
                            className="admin-json-textarea"
                            name="seo_structured_json"
                            value={jsonText}
                            onChange={(e) => setJsonText(e.target.value)}
                            rows={20}
                            aria-label="SEO JSON configuration"
                        />
                        {jsonError && <div className="admin-alert" role="alert">{jsonError}</div>}
                        <FieldError id="seo-structured_data-error" message={err('structured_data')} />
                    </div>
                    {isDirty && <p className="admin-field-hint" role="status">You have unsaved changes.</p>}
                    <div className="admin-form-actions">
                        <button type="button" className="btn btn-outline" onClick={cancelEdit}>Cancel</button>
                        <button type="button" className="btn btn-primary" onClick={handleJsonSave} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
                    </div>
                </div>
            ) : (
                <form className="admin-form" onSubmit={onSubmit} noValidate>
                    <div className="admin-section">
                        <h3>Basic</h3>
                        <div className="admin-field">
                            <label htmlFor="seo_page_type">Page type</label>
                            <select id="seo_page_type" name="seo_page_type" value={form.page_type || ''} onChange={(e) => handleFieldChange('page_type', e.target.value)} aria-invalid={!!err('page_type')} aria-describedby={describedBy('page_type')}>
                                {PAGE_TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                            </select>
                            <FieldError id="seo-page_type-error" message={err('page_type')} />
                        </div>

                        {!isProduct && (
                            <div className="admin-field">
                                <label htmlFor="seo_route_path">Route path</label>
                                <input id="seo_route_path" name="seo_route_path" type="text" value={form.route_path || ''} onChange={(e) => handleFieldChange('route_path', e.target.value)} placeholder="/shop" disabled={routeLocked} aria-invalid={!!err('route_path')} aria-describedby={describedBy('route_path')} />
                                <div className="admin-field-hint">{routeLocked ? 'This core route is fixed.' : 'Must start with "/" and use lowercase (no spaces or query string).'}</div>
                                <FieldError id="seo-route_path-error" message={err('route_path')} />
                            </div>
                        )}

                        {isProduct && (
                            <div className="admin-field admin-field-wide admin-product-picker">
                                <label htmlFor="seo_product_search">Product</label>
                                <input id="seo_product_search" name="seo_product_id" type="text" value={productQuery} onChange={(e) => searchProducts(e.target.value)} placeholder="Search product by name" aria-invalid={!!err('product_id')} aria-describedby={describedBy('product_id')} autoComplete="off" />
                                <div className="admin-field-hint">Select a product to set its SEO route automatically.</div>
                                {productsLoading && <div className="admin-field-hint">Searching products...</div>}
                                {!productsLoading && productOptions.length > 0 && (
                                    <div className="admin-product-results" role="listbox" aria-label="Product results">
                                        {productOptions.map((p) => (
                                            <button type="button" key={p.id} className="admin-product-result" onClick={() => selectProduct(p)}>
                                                {p.name || `Product ${p.id}`}
                                                {p.brand ? <span className="admin-product-result-muted">{p.brand}</span> : null}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {form.product_id ? <div className="admin-field-hint">Selected product ID: {form.product_id}{form.route_path ? ` · Route: ${form.route_path}` : ''}</div> : null}
                                <FieldError id="seo-product_id-error" message={err('product_id')} />
                            </div>
                        )}

                        <div className="admin-field">
                            <label htmlFor="seo_is_published">
                                <input id="seo_is_published" name="seo_is_published" type="checkbox" checked={!!form.is_published} onChange={(e) => handleFieldChange('is_published', e.target.checked)} />
                                <span>Published</span>
                            </label>
                        </div>
                    </div>

                    <div className="admin-section">
                        <h3>Meta</h3>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_seo_title">SEO title</label>
                            <input id="seo_seo_title" name="seo_seo_title" type="text" value={form.seo_title || ''} onChange={(e) => handleFieldChange('seo_title', e.target.value)} placeholder="Page title" aria-invalid={!!err('seo_title')} aria-describedby={describedBy('seo_title')} />
                            <FieldError id="seo-seo_title-error" message={err('seo_title')} />
                        </div>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_meta_description">Meta description</label>
                            <textarea id="seo_meta_description" name="seo_meta_description" rows={3} value={form.meta_description || ''} onChange={(e) => handleFieldChange('meta_description', e.target.value)} aria-invalid={!!err('meta_description')} aria-describedby={describedBy('meta_description')} />
                            <FieldError id="seo-meta_description-error" message={err('meta_description')} />
                        </div>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_canonical_url">Canonical URL</label>
                            <input id="seo_canonical_url" name="seo_canonical_url" type="text" value={form.canonical_url || ''} onChange={(e) => handleFieldChange('canonical_url', e.target.value)} placeholder="https://..." aria-invalid={!!err('canonical_url')} aria-describedby={describedBy('canonical_url')} />
                            <div className="admin-field-hint">Use an absolute https URL when set.</div>
                            <FieldError id="seo-canonical_url-error" message={err('canonical_url')} />
                        </div>
                        <div className="admin-field">
                            <label htmlFor="seo_robots">Robots</label>
                            <select id="seo_robots" name="seo_robots" value={form.robots || 'index,follow'} onChange={(e) => handleFieldChange('robots', e.target.value)} aria-invalid={!!err('robots')} aria-describedby={describedBy('robots')}>
                                {ROBOTS.map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                            <FieldError id="seo-robots-error" message={err('robots')} />
                        </div>
                    </div>

                    <div className="admin-section">
                        <h3>Open Graph</h3>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_og_title">OG title</label>
                            <input id="seo_og_title" name="seo_og_title" type="text" value={form.og_title || ''} onChange={(e) => handleFieldChange('og_title', e.target.value)} />
                        </div>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_og_description">OG description</label>
                            <textarea id="seo_og_description" name="seo_og_description" rows={2} value={form.og_description || ''} onChange={(e) => handleFieldChange('og_description', e.target.value)} />
                        </div>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_og_image">OG image URL</label>
                            <input id="seo_og_image" name="seo_og_image" type="text" value={form.og_image || ''} onChange={(e) => handleFieldChange('og_image', e.target.value)} placeholder="https://..." aria-invalid={!!err('og_image')} aria-describedby={describedBy('og_image')} />
                            <div className="admin-field-hint">Use an absolute https image URL when set.</div>
                            <FieldError id="seo-og_image-error" message={err('og_image')} />
                        </div>
                    </div>

                    <div className="admin-section">
                        <h3>Twitter</h3>
                        <div className="admin-field">
                            <label htmlFor="seo_twitter_card">Twitter card</label>
                            <select id="seo_twitter_card" name="seo_twitter_card" value={form.twitter_card || 'summary_large_image'} onChange={(e) => handleFieldChange('twitter_card', e.target.value)} aria-invalid={!!err('twitter_card')} aria-describedby={describedBy('twitter_card')}>
                                {TWITTER_CARDS.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                            <FieldError id="seo-twitter_card-error" message={err('twitter_card')} />
                        </div>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_twitter_title">Twitter title</label>
                            <input id="seo_twitter_title" name="seo_twitter_title" type="text" value={form.twitter_title || ''} onChange={(e) => handleFieldChange('twitter_title', e.target.value)} />
                        </div>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_twitter_description">Twitter description</label>
                            <textarea id="seo_twitter_description" name="seo_twitter_description" rows={2} value={form.twitter_description || ''} onChange={(e) => handleFieldChange('twitter_description', e.target.value)} />
                        </div>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_twitter_image">Twitter image URL</label>
                            <input id="seo_twitter_image" name="seo_twitter_image" type="text" value={form.twitter_image || ''} onChange={(e) => handleFieldChange('twitter_image', e.target.value)} placeholder="https://..." aria-invalid={!!err('twitter_image')} aria-describedby={describedBy('twitter_image')} />
                            <div className="admin-field-hint">Use an absolute https image URL when set.</div>
                            <FieldError id="seo-twitter_image-error" message={err('twitter_image')} />
                        </div>
                    </div>

                    <div className="admin-section">
                        <h3>Structured Data (JSON)</h3>
                        <div className="admin-field admin-field-wide">
                            <label htmlFor="seo_structured_data">JSON-LD object</label>
                            <textarea
                                id="seo_structured_data"
                                name="seo_structured_data"
                                rows={8}
                                className="admin-json-textarea admin-json-textarea--compact"
                                value={typeof form.structured_data === 'string' ? form.structured_data : JSON.stringify(form.structured_data || {}, null, 2)}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    try { handleFieldChange('structured_data', JSON.parse(v)); }
                                    catch { handleFieldChange('structured_data', v); }
                                }}
                                aria-invalid={!!err('structured_data')}
                                aria-describedby={describedBy('structured_data')}
                            />
                            <FieldError id="seo-structured_data-error" message={err('structured_data')} />
                        </div>
                    </div>

                    {isDirty && <p className="admin-field-hint" role="status">You have unsaved changes.</p>}
                    <div className="admin-form-actions">
                        <button type="button" className="btn btn-outline" onClick={cancelEdit}>Cancel</button>
                        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : (isCreating ? 'Create' : 'Save Changes')}</button>
                    </div>
                </form>
            )}

            {deleteTarget && (
                <div className="admin-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !deleting) cancelDelete(); }}>
                    <div className="admin-modal" role="alertdialog" aria-modal="true" aria-labelledby="seo-delete-title" aria-describedby="seo-delete-desc">
                        <div className="admin-modal-header">
                            <h2 id="seo-delete-title">Delete SEO setting?</h2>
                        </div>
                        <p id="seo-delete-desc" className="admin-modal-text">
                            Delete SEO settings for <strong>{deleteTarget.route_path}</strong>.
                            {CORE_ROUTES.includes(deleteTarget.route_path) ? ' This is a core page; it will fall back to default SEO until a new setting is added.' : ' This page will fall back to default SEO behavior.'}
                        </p>
                        <div className="admin-modal-actions">
                            <button ref={cancelBtnRef} type="button" className="btn btn-outline" onClick={cancelDelete} disabled={deleting}>Cancel</button>
                            <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete'}</button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
