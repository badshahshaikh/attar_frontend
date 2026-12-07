import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../utils/api', () => ({
    fetchJson: vi.fn(),
}));

import { fetchJson } from '../../../utils/api';
import Categories from '../Categories';

const renderPage = () => render(
    <MemoryRouter>
        <Categories />
    </MemoryRouter>
);

describe('Categories admin page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        fetchJson.mockResolvedValue([
            { id: 1, name: 'Oud' },
            { id: 2, name: 'Musk' },
        ]);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('renders categories through DataTable', async () => {
        renderPage();

        expect(await screen.findByRole('table', { name: 'Categories' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Category Name' })).toBeInTheDocument();
        expect(screen.getByText('Oud')).toBeInTheDocument();
        expect(screen.getByText('Musk')).toBeInTheDocument();
    });

    it('shows the empty state', async () => {
        fetchJson.mockResolvedValueOnce([]);

        renderPage();

        expect(await screen.findByText('No categories found')).toBeInTheDocument();
    });

    it('keeps the inline edit form', async () => {
        renderPage();
        await screen.findByText('Oud');

        fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);

        expect(screen.getByDisplayValue('Oud')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('keeps the delete confirmation', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        renderPage();
        await screen.findByText('Oud');

        fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

        await waitFor(() => expect(window.confirm).toHaveBeenCalledWith(
            'Delete this category? This will not affect existing products.'
        ));
        await waitFor(() => expect(fetchJson).toHaveBeenCalledWith(
            '/api/catalog/categories/1',
            { method: 'DELETE' }
        ));
    });
});
