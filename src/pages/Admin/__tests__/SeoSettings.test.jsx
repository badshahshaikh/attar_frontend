import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../../features/seo/hooks/useSeoSettings', () => ({
    useSeoSettings: vi.fn(),
}));

import { useSeoSettings } from '../../../features/seo/hooks/useSeoSettings';
import SeoSettings from '../SeoSettings';

const makeHookResult = (overrides = {}) => ({
    settings: [
        {
            route_path: '/shop',
            page_type: 'shop',
            seo_title: 'Shop',
            is_published: true,
        },
    ],
    loading: false,
    saving: false,
    error: '',
    success: '',
    editing: null,
    form: {},
    isCreating: false,
    showJsonEditor: false,
    jsonText: '',
    jsonError: '',
    startCreate: vi.fn(),
    startEdit: vi.fn(),
    cancelEdit: vi.fn(),
    handleFieldChange: vi.fn(),
    handleSave: vi.fn(),
    handleDelete: vi.fn(),
    handleJsonSave: vi.fn(),
    setShowJsonEditor: vi.fn(),
    setJsonText: vi.fn(),
    ...overrides,
});

describe('SeoSettings admin page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useSeoSettings.mockReturnValue(makeHookResult());
    });

    it('renders settings through DataTable', () => {
        render(<SeoSettings />);

        expect(screen.getByRole('table', { name: 'SEO settings' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Route' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
        expect(screen.getByText('/shop')).toBeInTheDocument();
        expect(screen.getAllByText('Shop / general page').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Published').length).toBeGreaterThan(0);
    });

    it('shows the empty state and create control', () => {
        useSeoSettings.mockReturnValue(makeHookResult({ settings: [] }));

        render(<SeoSettings />);

        expect(screen.getByText('No SEO settings yet')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'New SEO setting' })).toBeInTheDocument();
    });

    it('calls handleDelete from the row action', () => {
        const handleDelete = vi.fn();
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        useSeoSettings.mockReturnValue(makeHookResult({ handleDelete }));

        render(<SeoSettings />);
        fireEvent.click(screen.getByRole('button', { name: 'Delete SEO setting for /shop' }));

        expect(handleDelete).toHaveBeenCalledWith('/shop');
    });
});



