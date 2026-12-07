import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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
});
