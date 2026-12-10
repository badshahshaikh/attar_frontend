import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Pagination, { getPageItems } from './Pagination';

describe('Pagination', () => {
    it('renders the item summary and page controls', () => {
        render(<Pagination page={2} pageSize={10} total={25} onPageChange={vi.fn()} itemLabel="customers" />);

        expect(screen.getByText('Showing 11-20 of 25 customers')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Go to first page' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Go to previous page' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Go to next page' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Go to last page' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Go to page 2' })).toHaveAttribute('aria-current', 'page');
    });

    it('disables edge controls on the first and last page', () => {
        const onPageChange = vi.fn();
        const { rerender } = render(
            <Pagination page={1} pageSize={10} total={25} onPageChange={onPageChange} />
        );

        expect(screen.getByRole('button', { name: 'Go to first page' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Go to previous page' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Go to page 1' })).toHaveAttribute('aria-current', 'page');

        rerender(<Pagination page={3} pageSize={10} total={25} onPageChange={onPageChange} />);

        expect(screen.getByRole('button', { name: 'Go to next page' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Go to last page' })).toBeDisabled();
    });

    it('calls onPageChange for numbers and navigation buttons', () => {
        const onPageChange = vi.fn();
        render(<Pagination page={1} pageSize={10} total={25} onPageChange={onPageChange} />);

        fireEvent.click(screen.getByRole('button', { name: 'Go to page 3' }));
        expect(onPageChange).toHaveBeenCalledWith(3);

        fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
        expect(onPageChange).toHaveBeenCalledWith(2);

        fireEvent.click(screen.getByRole('button', { name: 'Go to last page' }));
        expect(onPageChange).toHaveBeenCalledWith(3);
    });

    it('changes the page size through the rows-per-page select', () => {
        const onPageSizeChange = vi.fn();
        render(
            <Pagination
                page={1}
                pageSize={10}
                total={25}
                onPageChange={vi.fn()}
                onPageSizeChange={onPageSizeChange}
                pageSizeOptions={[10, 25, 50]}
            />
        );

        fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '25' } });
        expect(onPageSizeChange).toHaveBeenCalledWith(25);
    });

    it('shows ellipses for long page ranges', () => {
        expect(getPageItems(10, 20)).toEqual([1, 'ellipsis', 9, 10, 11, 'ellipsis', 20]);
        expect(getPageItems(2, 20)).toEqual([1, 2, 3, 4, 'ellipsis', 20]);
        expect(getPageItems(1, 3)).toEqual([1, 2, 3]);
    });

    it('does not fire navigation while loading or at an edge', () => {
        const onPageChange = vi.fn();
        render(<Pagination page={1} pageSize={10} total={25} onPageChange={onPageChange} loading />);

        fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
        fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }));
        expect(onPageChange).not.toHaveBeenCalled();
    });
});
