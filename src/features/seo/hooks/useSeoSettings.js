import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    listSeoSettings,
    getSeoSetting,
    createSeoSetting,
    updateSeoSetting,
    deleteSeoSetting,
} from '../../../services/seoService';
import { fetchProducts } from '../../../services/productService';
import { getProductUrl } from '../../../utils/productUrl';
import { DEFAULT_SEO_SETTINGS, CORE_PAGE_PRESETS } from '../constants/defaultSeoSettings';
import { validateSeoSettings, CORE_ROUTES, normalizeRoutePath } from '../validators/seoValidator';
import { useToast } from '../../../components/admin/ToastContext';

const EMPTY_FORM = { ...DEFAULT_SEO_SETTINGS };

function normalizeLoaded(record) {
    const merged = { ...DEFAULT_SEO_SETTINGS, ...record };
    if (typeof merged.structured_data === 'string') {
        try { merged.structured_data = JSON.parse(merged.structured_data); } catch { merged.structured_data = {}; }
    }
    return merged;
}

export function useSeoSettings() {
    const toast = useToast();
    const [settings, setSettings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState({ ...EMPTY_FORM });
    const [initialForm, setInitialForm] = useState({ ...EMPTY_FORM });
    const [isCreating, setIsCreating] = useState(false);
    const [showJsonEditor, setShowJsonEditor] = useState(false);
    const [jsonText, setJsonText] = useState('');
    const [jsonError, setJsonError] = useState('');
    const [fieldErrors, setFieldErrors] = useState({});
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [coreMissing, setCoreMissing] = useState([]);
    const [addingCore, setAddingCore] = useState(false);
    const [productQuery, setProductQuery] = useState('');
    const [productOptions, setProductOptions] = useState([]);
    const [productsLoading, setProductsLoading] = useState(false);
    const productSearchTimer = useRef(null);

    const loadSettings = useCallback(async () => {
        try {
            setLoading(true);
            setError('');
            const data = await listSeoSettings();
            const list = Array.isArray(data) ? data : (data.settings || data.items || []);
            setSettings(list);
            const existing = new Set(list.map((s) => s.route_path));
            setCoreMissing(CORE_PAGE_PRESETS.filter((p) => !existing.has(p.route_path)));
        } catch (err) {
            setError(err.message || 'Failed to load SEO settings');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadSettings(); }, [loadSettings]);

    const isDirty = useMemo(() => {
        if (!isCreating && !editing) return false;
        return JSON.stringify(form) !== JSON.stringify(initialForm) || (showJsonEditor && jsonText !== JSON.stringify(initialForm, null, 2));
    }, [form, initialForm, isCreating, editing, showJsonEditor, jsonText]);

    useEffect(() => {
        if (!isDirty) return undefined;
        const handler = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [isDirty]);

    const confirmDiscard = useCallback(() => {
        if (!isDirty) return true;
        return window.confirm('You have unsaved changes. Leave this page and discard them?');
    }, [isDirty]);

    const startCreate = () => {
        setIsCreating(true);
        setEditing(null);
        const next = { ...EMPTY_FORM };
        setForm(next);
        setInitialForm(next);
        setJsonText(JSON.stringify(next, null, 2));
        setFieldErrors({}); setError(''); setSuccess(''); setJsonError('');
        setProductQuery(''); setProductOptions([]);
    };

    const startEdit = async (record) => {
        try {
            setLoading(true);
            const full = await getSeoSetting(record.route_path);
            setEditing(full);
            setIsCreating(false);
            const merged = normalizeLoaded(full);
            setForm(merged);
            setInitialForm(merged);
            setJsonText(JSON.stringify(merged, null, 2));
            setFieldErrors({}); setError(''); setSuccess(''); setJsonError('');
            setProductQuery('');
            setProductOptions([]);
        } catch (err) {
            setError(err.message || 'Failed to load SEO setting');
        } finally {
            setLoading(false);
        }
    };

    const cancelEdit = () => {
        if (!confirmDiscard()) return;
        setEditing(null);
        setIsCreating(false);
        setForm({ ...EMPTY_FORM });
        setInitialForm({ ...EMPTY_FORM });
        setFieldErrors({}); setError(''); setSuccess('');
        setShowJsonEditor(false); setJsonError('');
        setProductQuery(''); setProductOptions([]);
    };

    const applyFieldChange = (field, value) => {
        setForm((prev) => {
            const next = { ...prev, [field]: value };
            if (field === 'page_type') {
                if (value === 'homepage') next.route_path = '/';
                if (value === 'product') {
                    next.route_path = prev.product_id ? prev.route_path : '';
                }
            }
            if (field === 'route_path' && typeof value === 'string') {
                next.route_path = normalizeRoutePath(value);
            }
            return next;
        });
        setFieldErrors((prev) => {
            if (!prev[field]) return prev;
            const copy = { ...prev };
            delete copy[field];
            return copy;
        });
    };

    const handleFieldChange = (field, value) => {
        applyFieldChange(field, value);
    };

    const searchProducts = (q) => {
        setProductQuery(q);
        if (productSearchTimer.current) clearTimeout(productSearchTimer.current);
        if (!q || q.trim().length < 2) { setProductOptions([]); return; }
        productSearchTimer.current = setTimeout(async () => {
            try {
                setProductsLoading(true);
                const res = await fetchProducts({ search: q.trim(), limit: 10, page: 1 });
                const items = Array.isArray(res) ? res : (res.products || []);
                setProductOptions(items);
            } catch {
                setProductOptions([]);
            } finally {
                setProductsLoading(false);
            }
        }, 300);
    };

    const selectProduct = (product) => {
        if (!product) {
            setForm((prev) => ({ ...prev, product_id: null, route_path: prev.page_type === 'product' ? '' : prev.route_path }));
            setProductQuery('');
            return;
        }
        const route = getProductUrl(product);
        setForm((prev) => ({ ...prev, product_id: product.id, route_path: route }));
        setProductQuery(product.name || '');
        setProductOptions([]);
        setFieldErrors((prev) => {
            const copy = { ...prev }; delete copy.product_id; delete copy.route_path; return copy;
        });
    };

    const validateAndSet = (payload) => {
        const errors = validateSeoSettings(payload, { isUpdate: !isCreating });
        const fe = errors.fieldErrors || {};
        setFieldErrors(fe);
        return { errors, fieldErrors: fe };
    };

    const focusFirstInvalid = (fe) => {
        const first = Object.keys(fe || {}).find((k) => k !== '_form');
        if (!first) return;
        const el = document.querySelector(`[name="seo_${first}"]`);
        if (el && typeof el.focus === 'function') el.focus();
    };

    const handleSave = async () => {
        const payload = { ...form };
        if (payload.route_path) payload.route_path = String(payload.route_path).trim();
        const { errors, fieldErrors: fe } = validateAndSet(payload);
        if (errors.length > 0) {
            setError('Please fix the highlighted fields.');
            setSuccess('');
            toast.error('Please fix the highlighted fields.');
            focusFirstInvalid(fe);
            return false;
        }
        setSaving(true); setError(''); setSuccess('');
        try {
            if (isCreating) {
                await createSeoSetting(payload);
                setSuccess('SEO setting created successfully.');
                toast.success('SEO setting created successfully.');
            } else if (editing) {
                await updateSeoSetting(editing.route_path, payload);
                setSuccess('SEO setting updated successfully.');
                toast.success('SEO setting updated successfully.');
            }
            await loadSettings();
            setEditing(null); setIsCreating(false); setShowJsonEditor(false);
            setForm({ ...EMPTY_FORM }); setInitialForm({ ...EMPTY_FORM }); setFieldErrors({});
            return true;
        } catch (err) {
            const msg = err.details ? `${err.message}: ${Array.isArray(err.details) ? err.details.join(', ') : JSON.stringify(err.details)}` : (err.message || 'Failed to save SEO setting');
            setError(msg);
            toast.error(msg);
            return false;
        } finally {
            setSaving(false);
        }
    };

    const requestDelete = (settingOrRoute) => {
        const setting = typeof settingOrRoute === 'string' ? { route_path: settingOrRoute } : settingOrRoute;
        setDeleteTarget(setting);
    };
    const cancelDelete = () => { if (!deleting) setDeleteTarget(null); };
    // Backward-compatible alias
    const handleDelete = requestDelete;

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        const route = deleteTarget.route_path;
        setDeleting(true); setError(''); setSuccess('');
        try {
            await deleteSeoSetting(route);
            setSuccess(`SEO setting for ${route} deleted.`);
            toast.success(`SEO setting for ${route} deleted.`);
            setDeleteTarget(null);
            await loadSettings();
            if (editing && editing.route_path === route) {
                setEditing(null); setIsCreating(false); setForm({ ...EMPTY_FORM }); setInitialForm({ ...EMPTY_FORM });
            }
        } catch (err) {
            const message = err.message || 'Failed to delete SEO setting';
            setError(message);
            toast.error(message);
        } finally {
            setDeleting(false);
        }
    };

    const handleJsonSave = async () => {
        setJsonError('');
        let parsed;
        try { parsed = JSON.parse(jsonText); } catch (err) {
            const message = err.message ? `Invalid JSON: ${err.message}` : 'Invalid JSON format';
            setJsonError(message);
            toast.error(message);
            return;
        }
        setForm(parsed);
        const errors = validateSeoSettings(parsed, { isUpdate: !isCreating });
        const fe = errors.fieldErrors || {};
        setFieldErrors(fe);
        if (errors.length > 0) { const message = errors.join(', '); setJsonError(message); toast.error(message); focusFirstInvalid(fe); return; }
        setSaving(true);
        try {
            if (isCreating) await createSeoSetting(parsed);
            else if (editing) await updateSeoSetting(editing.route_path, parsed);
            setSuccess('SEO setting saved successfully.');
            toast.success('SEO setting saved successfully.');
            setShowJsonEditor(false);
            await loadSettings();
            setEditing(null); setIsCreating(false); setForm({ ...EMPTY_FORM }); setInitialForm({ ...EMPTY_FORM });
        } catch (err) {
            const message = err.message ? `Save failed: ${err.message}` : 'Save failed';
            setJsonError(message);
            toast.error(message);
        } finally {
            setSaving(false);
        }
    };

    const addMissingCorePages = async () => {
        setAddingCore(true); setError(''); setSuccess('');
        const results = { created: [], existing: [], failed: [] };
        for (const preset of CORE_PAGE_PRESETS) {
            if (settings.some((s) => s.route_path === preset.route_path)) { results.existing.push(preset.route_path); continue; }
            try {
                await createSeoSetting({
                    ...DEFAULT_SEO_SETTINGS,
                    ...preset,
                    is_published: true,
                    robots: 'index,follow',
                    structured_data: {},
                });
                results.created.push(preset.route_path);
            } catch (err) {
                if (err.status === 409) results.existing.push(preset.route_path);
                else results.failed.push(`${preset.route_path} (${err.message || 'error'})`);
            }
        }
        await loadSettings();
        const parts = [];
        if (results.created.length) parts.push(`Created: ${results.created.join(', ')}`);
        if (results.existing.length) parts.push(`Already existed: ${results.existing.join(', ')}`);
        if (results.failed.length) { const message = `Some core pages could not be created: ${results.failed.join('; ')}`; setError(message); toast.error(message); }
        const successMessage = parts.join('. ') || 'Core pages are up to date.';
        setSuccess(successMessage);
        if (!results.failed.length) toast.success(successMessage);
        setAddingCore(false);
    };

    const isCoreRoute = (route) => CORE_ROUTES.includes(route);

    return {
        settings, loading, saving, error, success, editing, form, isCreating,
        showJsonEditor, jsonText, jsonError, fieldErrors, isDirty,
        deleteTarget, deleting, coreMissing, addingCore,
        productQuery, productOptions, productsLoading,
        loadSettings, startCreate, startEdit, cancelEdit, handleFieldChange,
        handleSave, handleDelete, requestDelete, cancelDelete, confirmDelete,
        handleJsonSave, setShowJsonEditor, setJsonText,
        addMissingCorePages, searchProducts, selectProduct, isCoreRoute,
    };
}
