import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import Brands from '../Brands';

const jsonResponse = (data, ok = true) => ({
    ok,
    json: async () => data,
});

const renderPage = () => render(
    <MemoryRouter>
        <Brands />
    </MemoryRouter>
);

describe('Brands admin page', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([
            { id: 1, name: 'Surrati' },
            { id: 2, name: 'Ajmal' },
        ])));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('renders brands through DataTable', async () => {
        renderPage();

        expect(await screen.findByRole('table', { name: 'Brands' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Brand Name' })).toBeInTheDocument();
        expect(screen.getByText('Surrati')).toBeInTheDocument();
        expect(screen.getByText('Ajmal')).toBeInTheDocument();
    });

    it('shows the empty state', async () => {
        globalThis.fetch.mockResolvedValueOnce(jsonResponse([]));

        renderPage();

        expect(await screen.findByText('No brands found')).toBeInTheDocument();
    });

    it('keeps the inline edit form', async () => {
        renderPage();
        await screen.findByText('Surrati');

        fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);

        expect(screen.getByDisplayValue('Surrati')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('keeps the delete confirmation', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        renderPage();
        await screen.findByText('Surrati');

        fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

        await waitFor(() => expect(window.confirm).toHaveBeenCalledWith(
            'Delete this brand? This will not affect existing products.'
        ));
        await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith(
            expect.stringContaining('/api/catalog/brands/1'),
            expect.objectContaining({ method: 'DELETE' })
        ));
    });
});
