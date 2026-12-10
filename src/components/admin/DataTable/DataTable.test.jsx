import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import DataTable from './DataTable';

const columns = [
    { key: 'name', header: 'Name' },
    { key: 'price', header: 'Price', align: 'right', render: (row) => `₹${row.price}` },
];

const rows = [
    { id: 1, name: 'Alpha', price: 100 },
    { id: 2, name: 'Beta', price: 200 },
];

describe('DataTable', () => {
    it('renders columns and rows', () => {
        render(<DataTable columns={columns} rows={rows} rowKey="id" ariaLabel="Test table" />);

        expect(screen.getByRole('table', { name: 'Test table' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'Price' })).toBeInTheDocument();
        expect(screen.getByText('Alpha')).toBeInTheDocument();
        expect(screen.getByText('₹200')).toBeInTheDocument();
    });

    it('shows loading skeleton rows', () => {
        render(<DataTable columns={columns} rows={[]} loading rowKey="id" ariaLabel="Loading table" />);

        const table = screen.getByRole('table', { name: 'Loading table' });
        expect(table).toHaveAttribute('aria-busy', 'true');
        expect(table.querySelectorAll('tbody tr')).toHaveLength(5);
    });

    it('shows empty state', () => {
        render(
            <DataTable
                columns={columns}
                rows={[]}
                rowKey="id"
                emptyTitle="No customers found"
                emptyMessage="Try another search."
            />
        );

        expect(screen.getByRole('heading', { name: 'No customers found' })).toBeInTheDocument();
        expect(screen.getByText('Try another search.')).toBeInTheDocument();
    });

    it('shows error state', () => {
        render(<DataTable columns={columns} rows={[]} rowKey="id" error="Unable to load customers." />);

        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(screen.getByText('Unable to load customers.')).toBeInTheDocument();
    });

    it('handles row click and keyboard activation', () => {
        const onRowClick = vi.fn();
        render(<DataTable columns={columns} rows={rows} rowKey="id" onRowClick={onRowClick} />);

        const firstRow = screen.getByText('Alpha').closest('tr');
        fireEvent.click(firstRow);
        expect(onRowClick).toHaveBeenCalledWith(rows[0]);

        firstRow.focus();
        fireEvent.keyDown(firstRow, { key: 'Enter' });
        fireEvent.keyDown(firstRow, { key: ' ' });
        expect(onRowClick).toHaveBeenCalledTimes(3);
    });

    it('supports selection', () => {
        const onSelectionChange = vi.fn();
        const { rerender } = render(
            <DataTable
                columns={columns}
                rows={rows}
                rowKey="id"
                selectable
                selectedKeys={new Set()}
                onSelectionChange={onSelectionChange}
            />
        );

        const selectAll = screen.getByLabelText('Select all rows on this page');
        fireEvent.click(selectAll);
        expect(onSelectionChange).toHaveBeenCalledTimes(1);
        const next = onSelectionChange.mock.calls[0][0];
        expect(next.has(1)).toBe(true);
        expect(next.has(2)).toBe(true);

        rerender(
            <DataTable
                columns={columns}
                rows={rows}
                rowKey="id"
                selectable
                selectedKeys={new Set([1])}
                onSelectionChange={onSelectionChange}
            />
        );

        fireEvent.click(screen.getByLabelText('Select row 2'));
        const updated = onSelectionChange.mock.calls[1][0];
        expect(updated.has(1)).toBe(true);
        expect(updated.has(2)).toBe(true);
    });

    it('applies right alignment class', () => {
        render(<DataTable columns={columns} rows={rows} rowKey="id" />);

        const priceHeader = screen.getByRole('columnheader', { name: 'Price' });
        expect(priceHeader.className).toContain('text-right');
        expect(screen.getByText('₹100').closest('td').className).toContain('text-right');
    });

    it('supports an optional renderRow override for inline edit rows', () => {
        const renderRow = (row) => (
            <tr>
                <td colSpan="2">{row.name} is editing</td>
            </tr>
        );

        render(<DataTable columns={columns} rows={[rows[0]]} rowKey="id" renderRow={renderRow} />);

        expect(screen.getByText('Alpha is editing')).toBeInTheDocument();
        expect(screen.queryByText('₹100')).not.toBeInTheDocument();
    });

    it('supports nested accessors, formatting, and configurable column visibility', () => {
        const configuredColumns = [
            { key: 'customer.name', header: 'Customer', accessor: 'customer.name' },
            { key: 'amount', header: 'Amount', format: (value) => `₹${value}` },
            { key: 'status', header: 'Status', visible: false },
        ];
        render(
            <DataTable
                columns={configuredColumns}
                rows={[{ id: 1, customer: { name: 'Jordan' }, amount: 125, status: 'Active' }]}
                allowColumnVisibility
            />
        );

        expect(screen.getByText('Jordan')).toBeInTheDocument();
        expect(screen.getByText('₹125')).toBeInTheDocument();
        expect(screen.queryByRole('columnheader', { name: 'Status' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('Columns'));
        fireEvent.click(screen.getByLabelText('Status'));
        expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    });

    it('debounces server search and includes configured searchable columns', () => {
        vi.useFakeTimers();
        const onSearchChange = vi.fn();
        render(
            <DataTable
                columns={[
                    { key: 'name', header: 'Name', searchable: true },
                    { key: 'email', header: 'Email' },
                ]}
                rows={[]}
                onSearchChange={onSearchChange}
                searchDebounceMs={300}
            />
        );

        fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'alex' } });
        act(() => { vi.advanceTimersByTime(299); });
        expect(onSearchChange).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(1); });
        expect(onSearchChange).toHaveBeenCalledWith('alex', ['name']);
        act(() => { vi.advanceTimersByTime(600); });
        expect(onSearchChange).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
        act(() => { vi.advanceTimersByTime(300); });
        expect(onSearchChange).toHaveBeenLastCalledWith('', ['name']);

        vi.useRealTimers();
    });

    it('sorts configured columns and exposes server pagination controls', () => {
        const onSortChange = vi.fn();
        const onPageChange = vi.fn();
        const onPageSizeChange = vi.fn();
        render(
            <DataTable
                columns={[{ key: 'name', header: 'Name', sortable: true }]}
                rows={rows}
                sorting={{ key: 'name', direction: 'asc' }}
                onSortChange={onSortChange}
                paginationState={{ currentPage: 2, pageSize: 10, totalRecords: 25, totalPages: 3 }}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
                pageSizeOptions={[10, 25]}
            />
        );

        const nameHeader = screen.getByRole('columnheader', { name: /Name/ });
        expect(nameHeader).toHaveAttribute('aria-sort', 'ascending');
        fireEvent.click(screen.getByRole('button', { name: /Name/ }));
        expect(onSortChange).toHaveBeenCalledWith({ key: 'name', direction: 'desc' });
        expect(screen.getByText('Showing 11-20 of 25 records')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Go to first page' }));
        expect(onPageChange).toHaveBeenCalledWith(1);
        fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '25' } });
        expect(onPageSizeChange).toHaveBeenCalledWith(25);
    });

    it('closes the columns popover on Escape and outside click', () => {
        render(
            <DataTable
                columns={columns}
                rows={rows}
                allowColumnVisibility
                toolbarEnd={<span>Result count</span>}
            />
        );

        expect(screen.getByText('Result count')).toBeInTheDocument();

        const trigger = screen.getByRole('button', { name: 'Columns' });
        fireEvent.click(trigger);
        expect(screen.getByRole('group', { name: 'Toggle columns' })).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('group', { name: 'Toggle columns' })).not.toBeInTheDocument();

        fireEvent.click(trigger);
        expect(screen.getByRole('group', { name: 'Toggle columns' })).toBeInTheDocument();
        fireEvent.mouseDown(document.body);
        expect(screen.queryByRole('group', { name: 'Toggle columns' })).not.toBeInTheDocument();
    });
});
