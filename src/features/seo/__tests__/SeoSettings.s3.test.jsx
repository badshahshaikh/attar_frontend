import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../hooks/useSeoSettings', () => ({
    useSeoSettings: vi.fn(),
}));

import { useSeoSettings } from '../hooks/useSeoSettings';
import SeoSettings from '../../../pages/Admin/SeoSettings';

const base = () => ({
    settings: [],
    loading: false,
    saving: false,
    error: '',
    success: '',
    editing: { route_path: '/shop', page_type: 'shop' },
    form: {
        page_type: 'shop', route_path: '/shop', seo_title: '', meta_description: '',
        canonical_url: '', robots: 'index,follow', og_title: '', og_description: '', og_image: '',
        twitter_card: 'summary_large_image', twitter_title: '', twitter_description: '', twitter_image: '',
        structured_data: {}, product_id: null, is_published: true,
    },
    isCreating: false,
    showJsonEditor: false,
    jsonText: '',
    jsonError: '',
    fieldErrors: {},
    isDirty: false,
    deleteTarget: null,
    deleting: false,
    coreMissing: [],
    addingCore: false,
    productQuery: '',
    productOptions: [],
    productsLoading: false,
    startCreate: vi.fn(),
    startEdit: vi.fn(),
    cancelEdit: vi.fn(),
    handleFieldChange: vi.fn(),
    handleSave: vi.fn().mockResolvedValue(false),
    requestDelete: vi.fn(),
    cancelDelete: vi.fn(),
    confirmDelete: vi.fn(),
    handleJsonSave: vi.fn(),
    setShowJsonEditor: vi.fn(),
    setJsonText: vi.fn(),
    addMissingCorePages: vi.fn(),
    searchProducts: vi.fn(),
    selectProduct: vi.fn(),
    isCoreRoute: vi.fn(() => false),
});

describe('SEO settings S3 UI', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('shows tab error indicator for tab with invalid field', () => {
        useSeoSettings.mockReturnValue({
            ...base(),
            fieldErrors: { seo_title: 'SEO title is too long' },
        });
        render(<SeoSettings />);
        // Search tab contains seo_title
        const searchTab = screen.getByRole('tab', { name: /Search/i });
        expect(searchTab.querySelector('.seo-tab-error')).toBeTruthy();
        // Basic tab should not have error dot
        const basicTab = screen.getByRole('tab', { name: /Basic/i });
        expect(basicTab.querySelector('.seo-tab-error')).toBeFalsy();
    });

    it('copies search title/description only into empty social fields', async () => {
        const handleFieldChange = vi.fn();
        useSeoSettings.mockReturnValue({
            ...base(),
            form: { ...base().form, seo_title: 'My Title', meta_description: 'My description', og_title: '', og_description: '', twitter_title: 'Keep me', twitter_description: '' },
            handleFieldChange,
        });
        render(<SeoSettings />);
        fireEvent.click(screen.getByRole('tab', { name: 'Social' }));
        fireEvent.click(screen.getByRole('button', { name: 'Use search title & description' }));
        expect(handleFieldChange).toHaveBeenCalledWith('og_title', 'My Title');
        expect(handleFieldChange).toHaveBeenCalledWith('og_description', 'My description');
        expect(handleFieldChange).toHaveBeenCalledWith('twitter_description', 'My description');
        expect(handleFieldChange).not.toHaveBeenCalledWith('twitter_title', 'My Title');
        expect(screen.getByRole('status')).toHaveTextContent(/Filled/);
    });
});
