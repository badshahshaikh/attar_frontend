import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Trash2, Loader2 } from 'lucide-react';
import PageHeader from '../../components/admin/PageHeader';
import { useSeoSettings } from '../../features/seo/hooks/useSeoSettings';
import { PAGE_TYPE_LABELS } from '../../features/seo/constants/defaultSeoSettings';
import { CORE_ROUTES, validateSeoSettings } from '../../features/seo/validators/seoValidator';
import '../../styles/admin/shared/admin-shared.css';
import '../../features/seo/seo-settings.css';

const PAGE_TYPE_OPTIONS = [
    { value: 'homepage', label: PAGE_TYPE_LABELS.homepage },
    { value: 'shop', label: PAGE_TYPE_LABELS.shop },
    { value: 'category', label: PAGE_TYPE_LABELS.category },
    { value: 'product', label: PAGE_TYPE_LABELS.product },
];
const ROBOTS = ['index,follow', 'index,nofollow', 'noindex,follow', 'noindex,nofollow'];
const TWITTER_CARDS = ['summary', 'summary_large_image', 'app', 'player'];
const TABS = [
    { id: 'basic', label: 'Basic' },
    { id: 'search', label: 'Search' },
    { id: 'social', label: 'Social' },
    { id: 'advanced', label: 'Advanced' },
];
const TAB_FIELDS = {
    basic: ['page_type', 'route_path', 'product_id', 'is_published'],
    search: ['seo_title', 'meta_description', 'canonical_url', 'robots'],
    social: ['og_title', 'og_description', 'og_image', 'twitter_card', 'twitter_title', 'twitter_description', 'twitter_image'],
    advanced: ['structured_data'],
};

function tabForField(field) {
    const found = TABS.find((t) => (TAB_FIELDS[t.id] || []).includes(field));
    return found ? found.id : 'basic';
}

function FieldError({ id, message }) {
    if (!message) return null;
    return <div id={id} className="admin-field-error" role="alert">{message}</div>;
}

function Counter({ value = '', min, max }) {
    const len = (value || '').length;
    const inRange = len >= min && len <= max;
    const over = len > max;
    const cls = over ? 'seo-counter is-warn' : inRange ? 'seo-counter is-good' : 'seo-counter';
    return <div className={cls} aria-live="polite">{len} / {max}</div>;
}

function StatusBadge({ published }) {
    return <span className={`seo-badge ${published ? 'seo-badge--published' : 'seo-badge--draft'}`}>{published ? 'Published' : 'Draft'}</span>;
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

    const [activeTab, setActiveTab] = useState('basic');
    const [listQuery, setListQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');
    const [copyToast, setCopyToast] = useState('');
    const cancelBtnRef = useRef(null);
    const tabRefs = useRef({});

    useEffect(() => {
        if (deleteTarget && cancelBtnRef.current) cancelBtnRef.current.focus();
    }, [deleteTarget]);
    useEffect(() => {
        if (!deleteTarget) return undefined;
        const onKey = (e) => { if (e.key === 'Escape' && !deleting) cancelDelete(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [deleteTarget, deleting, cancelDelete]);
    useEffect(() => { if (isCreating || editing) setActiveTab('basic'); }, [isCreating, editing]);
    useEffect(() => { if (!copyToast) return undefined; const t = setTimeout(() => setCopyToast(''), 2200); return () => clearTimeout(t); }, [copyToast]);

    const inForm = isCreating || !!editing;
    const isCore = typeof isCoreRoute === 'function' ? isCoreRoute : (route) => CORE_ROUTES.includes(route);
    const routeLocked = form.page_type === 'homepage' || (!isCreating && isCore(editing?.route_path));
    const isProduct = form.page_type === 'product';

    const filteredSettings = useMemo(() => {
        const q = listQuery.trim().toLowerCase();
        return settings.filter((s) => {
            if (typeFilter !== 'all' && s.page_type !== typeFilter) return false;
            if (!q) return true;
            return String(s.route_path || '').toLowerCase().includes(q) || String(s.seo_title || '').toLowerCase().includes(q);
        });
    }, [settings, listQuery, typeFilter]);

    const err = (name) => fieldErrors[name];
    const describedBy = (name) => err(name) ? `seo-${name}-error` : undefined;
    const tabHasError = (tabId) => (TAB_FIELDS[tabId] || []).some((f) => !!fieldErrors[f]);

    const onTabKeyDown = (e, index) => {
        let next = index;
        if (e.key === 'ArrowRight') next = (index + 1) % TABS.length;
        else if (e.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = TABS.length - 1;
        else return;
        e.preventDefault();
        const tab = TABS[next];
        setActiveTab(tab.id);
        tabRefs.current[tab.id]?.focus();
    };

    const focusFirstInvalid = (fe) => {
        const first = Object.keys(fe || {}).find((k) => k !== '_form');
        if (!first) return;
        setActiveTab(tabForField(first));
        setTimeout(() => {
            const el = document.querySelector(`[name="seo_${first}"]`);
            if (el && typeof el.focus === 'function') el.focus();
        }, 0);
    };

    const onSubmit = async (e) => {
        e.preventDefault();
        const validation = validateSeoSettings(form, { isUpdate: !isCreating });
        const fe = validation.fieldErrors || {};
        if (Object.keys(fe).length > 0) {
            focusFirstInvalid(fe);
        }
        const ok = await handleSave();
        if (!ok && Object.keys(fe).length > 0) focusFirstInvalid(fe);
    };

    const copySearchToSocial = () => {
        const updates = [];
        if (!form.og_title && form.seo_title) updates.push(['og_title', form.seo_title]);
        if (!form.og_description && form.meta_description) updates.push(['og_description', form.meta_description]);
        if (!form.twitter_title && form.seo_title) updates.push(['twitter_title', form.seo_title]);
        if (!form.twitter_description && form.meta_description) updates.push(['twitter_description', form.meta_description]);
        updates.forEach(([k, v]) => handleFieldChange(k, v));
        setCopyToast(updates.length ? `Filled ${updates.length} empty social field${updates.length === 1 ? '' : 's'}.` : 'Social fields already have values.');
    };

    const openJson = () => { setShowJsonEditor(!showJsonEditor); setActiveTab('advanced'); };

    if (loading && settings.length === 0 && !editing && !isCreating) {
        return <section className="admin-page seo-page"><div className="admin-state">Loading SEO settings...</div></section>;
    }

    const editorTitle = isCreating ? 'New SEO Setting' : `Edit SEO: ${editing?.route_path || form.route_path || ''}`;

    return (
        <section className="admin-page seo-page">
            <PageHeader
                eyebrow="Website"
                title="SEO Settings"
                subtitle="Manage per-route metadata, Open Graph, Twitter cards, and structured data."
                actions={!inForm ? <button className="btn btn-primary" onClick={startCreate}>New SEO setting</button> : null}
            />

            {error && <div className="admin-alert" role="alert">{error}</div>}
            {success && <div className="admin-alert admin-alert-success" role="status">{success}</div>}

            {!inForm ? (
                <div className="seo-list-card">
                    {coreMissing.length > 0 && (
                        <div className="seo-core-banner">
                            <p><strong>Missing core SEO pages.</strong> Add defaults for {coreMissing.map((p) => p.route_path).join(', ')}. Existing pages are not changed.</p>
                            <button className="btn btn-primary btn-small" type="button" onClick={addMissingCorePages} disabled={addingCore}>
                                {addingCore ? 'Adding...' : 'Add missing core pages'}
                            </button>
                        </div>
                    )}
                    <div className="seo-toolbar">
                        <div className="seo-toolbar-left">
                            <div className="admin-field seo-field admin-field-grow">
                                <label htmlFor="seo-list-search">Search</label>
                                <input id="seo-list-search" className="seo-input" type="search" value={listQuery} onChange={(e) => setListQuery(e.target.value)} placeholder="Search route or title" />
                            </div>
                            <div className="admin-field seo-field">
                                <label htmlFor="seo-list-type">Page type</label>
                                <select id="seo-list-type" className="seo-select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                                    <option value="all">All page types</option>
                                    {PAGE_TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                                </select>
                            </div>
                        </div>
                    </div>
                    {filteredSettings.length === 0 ? (
                        <div className="seo-empty">
                            <div className="seo-empty-icon" aria-hidden="true"><Search size={20} /></div>
                            <h3>{settings.length === 0 ? 'No SEO settings yet' : 'No matching SEO settings'}</h3>
                            <p>{settings.length === 0 ? 'Create a setting to control how a page appears in search and social previews.' : 'Try a different search or page type filter.'}</p>
                        </div>
                    ) : (
                        <div className="seo-table-wrap">
                            <table className="seo-table" aria-label="SEO settings">
                                <thead>
                                    <tr>
                                        <th>Route</th>
                                        <th>Page type</th>
                                        <th>Title</th>
                                        <th>Status</th>
                                        <th style={{ textAlign: 'right' }}>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredSettings.map((s) => (
                                        <tr key={s.route_path}>
                                            <td><span className="seo-route">{s.route_path || '-'}</span></td>
                                            <td><span className="seo-badge seo-badge--type">{PAGE_TYPE_LABELS[s.page_type] || s.page_type || '-'}</span></td>
                                            <td><div className="seo-title-cell" title={s.seo_title || ''}>{s.seo_title || '-'}</div></td>
                                            <td><StatusBadge published={!!s.is_published} /></td>
                                            <td>
                                                <div className="seo-actions">
                                                    <button className="btn btn-outline btn-small" type="button" onClick={() => startEdit(s)}>Edit</button>
                                                    <button className="seo-icon-btn" type="button" aria-label={`Delete SEO setting for ${s.route_path}`} title="Delete" onClick={() => (requestDelete ? requestDelete(s) : legacyHandleDelete?.(s.route_path))}>
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            ) : (
                <div className="seo-editor-layout">
                    <div className="seo-editor">
                    <div className="seo-editor-header">
                        <button type="button" className="seo-back" onClick={cancelEdit}>← SEO settings</button>
                        <div className="seo-editor-title-row">
                            <div>
                                <h1>{editorTitle}</h1>
                                <div className="seo-editor-meta">
                                    <StatusBadge published={!!form.is_published} />
                                    {isDirty && <span className="seo-subtle">Unsaved changes</span>}
                                </div>
                            </div>
                            <button className="btn btn-outline" type="button" onClick={openJson}>{showJsonEditor ? 'Form editor' : 'Advanced JSON'}</button>
                        </div>
                    </div>

                    {showJsonEditor ? (
                        <div className="seo-card">
                            <h2 className="seo-card-title">Advanced JSON</h2>
                            <div className="seo-field">
                                <label htmlFor="seo_json_config">JSON configuration</label>
                                <p className="seo-help">Edit the full SEO settings object as JSON. Use this for advanced changes; the form editor is safer for everyday edits.</p>
                                <textarea id="seo_json_config" className="seo-textarea seo-textarea--json" name="seo_structured_json" value={jsonText} onChange={(e) => setJsonText(e.target.value)} rows={20} aria-label="SEO JSON configuration" />
                                {jsonError && <div className="admin-alert" role="alert">{jsonError}</div>}
                                <FieldError id="seo-structured_data-error" message={err('structured_data')} />
                            </div>
                            <div className="seo-sticky-bar">
                                <div className="seo-sticky-left">
                                    {isDirty && <span className="seo-dirty"><span className="seo-dirty-dot" aria-hidden="true"></span>Unsaved changes</span>}
                                </div>
                                <div className="seo-sticky-right">
                                    <button type="button" className="btn btn-outline" onClick={cancelEdit}>Cancel</button>
                                    <button type="button" className="btn btn-primary" onClick={handleJsonSave} disabled={saving}>{saving ? <><Loader2 size={16} className="seo-spin" aria-hidden="true" /> Saving...</> : 'Save changes'}</button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={onSubmit} noValidate>
                            <div className="seo-tabs" role="tablist" aria-label="SEO editor sections">
                                {TABS.map((tab, index) => (
                                    <button
                                        key={tab.id}
                                        ref={(el) => { tabRefs.current[tab.id] = el; }}
                                        type="button"
                                        role="tab"
                                        id={`seo-tab-${tab.id}`}
                                        aria-selected={activeTab === tab.id}
                                        aria-controls={`seo-panel-${tab.id}`}
                                        tabIndex={activeTab === tab.id ? 0 : -1}
                                        className={`seo-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                                        onClick={() => setActiveTab(tab.id)}
                                        onKeyDown={(e) => onTabKeyDown(e, index)}
                                    >
                                        <span>{tab.label}</span>
                                        {tabHasError(tab.id) && <span className="seo-tab-error" aria-label="Has errors"></span>}
                                    </button>
                                ))}
                            </div>

                            <div id="seo-panel-basic" role="tabpanel" aria-labelledby="seo-tab-basic" className="seo-tabpanel" hidden={activeTab !== 'basic'}>
                                <div className="seo-card">
                                    <h2 className="seo-card-title">Basic</h2>
                                    <div className="seo-grid">
                                        <div className="seo-field">
                                            <label htmlFor="seo_page_type">Page type</label>
                                            <select id="seo_page_type" className="seo-select" name="seo_page_type" value={form.page_type || ''} onChange={(e) => handleFieldChange('page_type', e.target.value)} aria-invalid={!!err('page_type')} aria-describedby={describedBy('page_type')}>
                                                {PAGE_TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                                            </select>
                                            <FieldError id="seo-page_type-error" message={err('page_type')} />
                                        </div>

                                        {!isProduct ? (
                                            <div className="seo-field">
                                                <label htmlFor="seo_route_path">Route path</label>
                                                <input id="seo_route_path" className="seo-input" name="seo_route_path" type="text" value={form.route_path || ''} onChange={(e) => handleFieldChange('route_path', e.target.value)} placeholder="/shop" disabled={routeLocked} aria-invalid={!!err('route_path')} aria-describedby={describedBy('route_path')} />
                                                <p className="seo-help">{routeLocked ? 'This core route is fixed.' : 'Must start with "/" and use lowercase (no spaces or query string).'}</p>
                                                <FieldError id="seo-route_path-error" message={err('route_path')} />
                                            </div>
                                        ) : (
                                            <div className="seo-field">
                                                <label htmlFor="seo_product_search">Product</label>
                                                <input id="seo_product_search" className="seo-input" name="seo_product_id" type="text" value={productQuery} onChange={(e) => searchProducts(e.target.value)} placeholder="Search product by name" aria-invalid={!!err('product_id')} aria-describedby={describedBy('product_id')} autoComplete="off" />
                                                <p className="seo-help">Select a product to set its SEO route automatically.</p>
                                                {productsLoading && <p className="seo-help">Searching products...</p>}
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
                                                {form.product_id ? <p className="seo-help">Selected product ID: {form.product_id}{form.route_path ? ` · Route: ${form.route_path}` : ''}</p> : null}
                                                <FieldError id="seo-product_id-error" message={err('product_id')} />
                                            </div>
                                        )}
                                    </div>

                                    <div className="seo-switch-row">
                                        <div className="seo-switch-label">
                                            <span id="seo-published-label">Published</span>
                                            <small>Published pages can appear in public SEO responses.</small>
                                        </div>
                                        <button
                                            type="button"
                                            id="seo_is_published"
                                            className={`seo-switch ${form.is_published ? 'is-on' : ''}`}
                                            role="switch"
                                            aria-checked={!!form.is_published}
                                            aria-labelledby="seo-published-label"
                                            onClick={() => handleFieldChange('is_published', !form.is_published)}
                                        />
                                    </div>
                                </div>
                            </div>
                            <div id="seo-panel-search" role="tabpanel" aria-labelledby="seo-tab-search" className="seo-tabpanel" hidden={activeTab !== 'search'}>
                                <div className="seo-card">
                                    <h2 className="seo-card-title">Search</h2>
                                    <div className="seo-grid">
                                        <div className="seo-field seo-span-2">
                                            <label htmlFor="seo_seo_title">SEO title</label>
                                            <input id="seo_seo_title" className="seo-input" name="seo_seo_title" type="text" value={form.seo_title || ''} onChange={(e) => handleFieldChange('seo_title', e.target.value)} placeholder="Page title" aria-invalid={!!err('seo_title')} aria-describedby={describedBy('seo_title')} />
                                            <div className="seo-field-meta">
                                                <p className="seo-help">Recommended 50–60 characters.</p>
                                                <Counter value={form.seo_title || ''} min={50} max={60} />
                                            </div>
                                            <FieldError id="seo-seo_title-error" message={err('seo_title')} />
                                        </div>
                                        <div className="seo-field seo-span-2">
                                            <label htmlFor="seo_meta_description">Meta description</label>
                                            <textarea id="seo_meta_description" className="seo-textarea" name="seo_meta_description" rows={4} value={form.meta_description || ''} onChange={(e) => handleFieldChange('meta_description', e.target.value)} aria-invalid={!!err('meta_description')} aria-describedby={describedBy('meta_description')} />
                                            <div className="seo-field-meta">
                                                <p className="seo-help">Recommended 120–160 characters.</p>
                                                <Counter value={form.meta_description || ''} min={120} max={160} />
                                            </div>
                                            <FieldError id="seo-meta_description-error" message={err('meta_description')} />
                                        </div>
                                        <div className="seo-field">
                                            <label htmlFor="seo_canonical_url">Canonical URL</label>
                                            <input id="seo_canonical_url" className="seo-input" name="seo_canonical_url" type="text" value={form.canonical_url || ''} onChange={(e) => handleFieldChange('canonical_url', e.target.value)} placeholder="https://..." aria-invalid={!!err('canonical_url')} aria-describedby={describedBy('canonical_url')} />
                                            <p className="seo-help">Use an absolute https URL when set.</p>
                                            <FieldError id="seo-canonical_url-error" message={err('canonical_url')} />
                                        </div>
                                        <div className="seo-field">
                                            <label htmlFor="seo_robots">Robots</label>
                                            <select id="seo_robots" className="seo-select" name="seo_robots" value={form.robots || 'index,follow'} onChange={(e) => handleFieldChange('robots', e.target.value)} aria-invalid={!!err('robots')} aria-describedby={describedBy('robots')}>
                                                {ROBOTS.map((r) => <option key={r} value={r}>{r}</option>)}
                                            </select>
                                            <FieldError id="seo-robots-error" message={err('robots')} />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div id="seo-panel-social" role="tabpanel" aria-labelledby="seo-tab-social" className="seo-tabpanel" hidden={activeTab !== 'social'}>
                                <div className="seo-card">
                                    <div className="seo-social-head">
                                        <div>
                                            <h2 className="seo-card-title">Social</h2>
                                            <p className="seo-help">Control how this page appears when shared.</p>
                                        </div>
                                        <button type="button" className="btn btn-outline btn-small" onClick={copySearchToSocial}>Use search title &amp; description</button>
                                    </div>
                                    {copyToast && <div className="seo-inline-toast" role="status" aria-live="polite">{copyToast}</div>}
                                    <div className="seo-grid">
                                        <div className="seo-field seo-span-2">
                                            <label htmlFor="seo_og_title">Open Graph title</label>
                                            <input id="seo_og_title" className="seo-input" name="seo_og_title" type="text" value={form.og_title || ''} onChange={(e) => handleFieldChange('og_title', e.target.value)} />
                                            <div className="seo-field-meta"><p className="seo-help">Recommended 50–60 characters.</p><Counter value={form.og_title || ''} min={50} max={60} /></div>
                                        </div>
                                        <div className="seo-field seo-span-2">
                                            <label htmlFor="seo_og_description">Open Graph description</label>
                                            <textarea id="seo_og_description" className="seo-textarea" name="seo_og_description" rows={3} value={form.og_description || ''} onChange={(e) => handleFieldChange('og_description', e.target.value)} />
                                            <div className="seo-field-meta"><p className="seo-help">Recommended 120–160 characters.</p><Counter value={form.og_description || ''} min={120} max={160} /></div>
                                        </div>
                                        <div className="seo-field seo-span-2">
                                            <label htmlFor="seo_og_image">Open Graph image URL</label>
                                            <input id="seo_og_image" className="seo-input" name="seo_og_image" type="text" value={form.og_image || ''} onChange={(e) => handleFieldChange('og_image', e.target.value)} placeholder="https://..." aria-invalid={!!err('og_image')} aria-describedby={describedBy('og_image')} />
                                            <p className="seo-help">Use an absolute https image URL when set.</p>
                                            <FieldError id="seo-og_image-error" message={err('og_image')} />
                                        </div>
                                        <div className="seo-field">
                                            <label htmlFor="seo_twitter_card">Twitter card</label>
                                            <select id="seo_twitter_card" className="seo-select" name="seo_twitter_card" value={form.twitter_card || 'summary_large_image'} onChange={(e) => handleFieldChange('twitter_card', e.target.value)} aria-invalid={!!err('twitter_card')} aria-describedby={describedBy('twitter_card')}>
                                                {TWITTER_CARDS.map((c) => <option key={c} value={c}>{c}</option>)}
                                            </select>
                                            <FieldError id="seo-twitter_card-error" message={err('twitter_card')} />
                                        </div>
                                        <div className="seo-field">
                                            <label htmlFor="seo_twitter_image">Twitter image URL</label>
                                            <input id="seo_twitter_image" className="seo-input" name="seo_twitter_image" type="text" value={form.twitter_image || ''} onChange={(e) => handleFieldChange('twitter_image', e.target.value)} placeholder="https://..." aria-invalid={!!err('twitter_image')} aria-describedby={describedBy('twitter_image')} />
                                            <p className="seo-help">Use an absolute https image URL when set.</p>
                                            <FieldError id="seo-twitter_image-error" message={err('twitter_image')} />
                                        </div>
                                        <div className="seo-field seo-span-2">
                                            <label htmlFor="seo_twitter_title">Twitter title</label>
                                            <input id="seo_twitter_title" className="seo-input" name="seo_twitter_title" type="text" value={form.twitter_title || ''} onChange={(e) => handleFieldChange('twitter_title', e.target.value)} />
                                            <div className="seo-field-meta"><p className="seo-help">Recommended 50–60 characters.</p><Counter value={form.twitter_title || ''} min={50} max={60} /></div>
                                        </div>
                                        <div className="seo-field seo-span-2">
                                            <label htmlFor="seo_twitter_description">Twitter description</label>
                                            <textarea id="seo_twitter_description" className="seo-textarea" name="seo_twitter_description" rows={3} value={form.twitter_description || ''} onChange={(e) => handleFieldChange('twitter_description', e.target.value)} />
                                            <div className="seo-field-meta"><p className="seo-help">Recommended 120–160 characters.</p><Counter value={form.twitter_description || ''} min={120} max={160} /></div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div id="seo-panel-advanced" role="tabpanel" aria-labelledby="seo-tab-advanced" className="seo-tabpanel" hidden={activeTab !== 'advanced'}>
                                <div className="seo-card">
                                    <h2 className="seo-card-title">Advanced</h2>
                                    <div className="seo-field">
                                        <label htmlFor="seo_structured_data">JSON-LD structured data</label>
                                        <p className="seo-help">Paste a valid JSON object. Leave empty ({ }) if you do not need structured data.</p>
                                        <textarea
                                            id="seo_structured_data"
                                            name="seo_structured_data"
                                            rows={10}
                                            className="seo-textarea seo-textarea--json"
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
                            </div>

                            <div className="seo-sticky-bar">
                                <div className="seo-sticky-left">
                                    {isDirty ? <span className="seo-dirty"><span className="seo-dirty-dot" aria-hidden="true"></span>Unsaved changes</span> : <span className="seo-subtle">No unsaved changes</span>}
                                    <label className="seo-sticky-publish">
                                        <input type="checkbox" checked={!!form.is_published} onChange={(e) => handleFieldChange('is_published', e.target.checked)} />
                                        <span>Published</span>
                                    </label>
                                </div>
                                <div className="seo-sticky-right">
                                    <button type="button" className="btn btn-outline" onClick={cancelEdit}>Cancel</button>
                                    <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <><Loader2 size={16} className="seo-spin" aria-hidden="true" /> Saving...</> : (isCreating ? 'Create' : 'Save changes')}</button>
                                </div>
                            </div>
                        </form>
                    )}
                    </div>
                    </div>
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













