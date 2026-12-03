import React, { useEffect, useRef } from 'react';

const getRowKey = (row, rowKey, index) => {
    if (typeof rowKey === 'function') return rowKey(row);
    if (typeof rowKey === 'string' && rowKey) return row[rowKey];
    return row?.id ?? index;
};

const alignClass = (align) => {
    if (align === 'right') return 'text-right';
    if (align === 'center') return 'admin-text-center';
    return '';
};

const cellStyle = (column) => (column?.width ? { width: column.width } : undefined);

export default function DataTable({
    columns = [],
    rows = [],
    rowKey = 'id',
    loading = false,
    error = '',
    emptyTitle = 'No records found',
    emptyMessage = 'Try adjusting your search or filters.',
    toolbar = null,
    pagination = null,
    onRowClick,
    rowActions,
    // Optional: (row, index, { key, isSelected }) => ReactNode.
    // Return a <tr> to replace the default row (used by inline-edit pages).
    renderRow,
    selectable = false,
    selectedKeys,
    onSelectionChange,
    density = 'compact',
    ariaLabel = 'Data table',
}) {
    const selectableIds = selectable ? rows.map((row, index) => getRowKey(row, rowKey, index)) : [];
    const selectedSet = selectedKeys instanceof Set ? selectedKeys : new Set(selectedKeys || []);
    const selectedOnPage = selectableIds.filter((key) => selectedSet.has(key)).length;
    const allSelectedOnPage = selectableIds.length > 0 && selectedOnPage === selectableIds.length;
    const someSelectedOnPage = selectedOnPage > 0 && !allSelectedOnPage;
    const selectAllRef = useRef(null);

    useEffect(() => {
        if (selectAllRef.current) {
            selectAllRef.current.indeterminate = someSelectedOnPage;
        }
    }, [someSelectedOnPage]);

    const hasActions = typeof rowActions === 'function';
    const densityClass = density === 'comfortable' ? 'admin-table--comfortable' : 'admin-table--compact';
    const clickable = typeof onRowClick === 'function';

    const emitSelection = (nextSet) => {
        if (typeof onSelectionChange === 'function') {
            onSelectionChange(nextSet);
        }
    };

    const handleSelectAll = (checked) => {
        const next = new Set(selectedSet);
        selectableIds.forEach((key) => {
            if (checked) next.add(key);
            else next.delete(key);
        });
        emitSelection(next);
    };

    const handleSelectRow = (key, checked) => {
        const next = new Set(selectedSet);
        if (checked) next.add(key);
        else next.delete(key);
        emitSelection(next);
    };

    const handleRowKeyDown = (event, row) => {
        if (!clickable) return;
        if (event.target !== event.currentTarget && event.target.closest('a,button,input,select,textarea,label')) return;
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onRowClick(row);
        }
    };

    const renderState = (content, role = 'status') => (
        <div className="admin-table-wrap">
            <div className="admin-state" role={role} aria-live={role === 'alert' ? 'assertive' : 'polite'}>
                {content}
            </div>
        </div>
    );

    return (
        <div className="admin-data-table">
            {toolbar ? <div className="admin-data-table-toolbar">{toolbar}</div> : null}

            {error
                ? renderState(
                    <>
                        <h2>Unable to load data</h2>
                        <p>{error}</p>
                    </>,
                    'alert'
                )
                : loading ? (
                    <div className="admin-table-wrap">
                        <table
                            className={`admin-table ${densityClass}`}
                            aria-label={ariaLabel}
                            aria-busy="true"
                        >
                            <thead>
                                <tr>
                                    {selectable && <th className="admin-table-checkbox" scope="col" aria-label="Select rows" />}
                                    {columns.map((column) => (
                                        <th
                                            key={column.key}
                                            scope="col"
                                            className={[alignClass(column.align), column.className].filter(Boolean).join(' ') || undefined}
                                            style={cellStyle(column)}
                                        >
                                            {column.header}
                                        </th>
                                    ))}
                                    {hasActions && <th scope="col" className="text-right">Actions</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {Array.from({ length: 5 }).map((_, rowIndex) => (
                                    <tr key={`skeleton-${rowIndex}`} aria-hidden="true">
                                        {selectable && (
                                            <td className="admin-table-checkbox">
                                                <span className="admin-skeleton admin-skeleton--checkbox" />
                                            </td>
                                        )}
                                        {columns.map((column) => (
                                            <td
                                                key={column.key}
                                                className={[alignClass(column.align), column.className].filter(Boolean).join(' ') || undefined}
                                                style={cellStyle(column)}
                                            >
                                                <span className="admin-skeleton" />
                                            </td>
                                        ))}
                                        {hasActions && (
                                            <td className="text-right">
                                                <span className="admin-skeleton admin-skeleton--action" />
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : rows.length === 0 ? (
                    renderState(
                        <>
                            <h2>{emptyTitle}</h2>
                            <p>{emptyMessage}</p>
                        </>
                    )
                ) : (
                    <div className="admin-table-wrap">
                        <table
                            className={`admin-table ${densityClass}`}
                            aria-label={ariaLabel}
                            aria-busy="false"
                        >
                            <thead>
                                <tr>
                                    {selectable && (
                                        <th className="admin-table-checkbox" scope="col">
                                            <input
                                                ref={selectAllRef}
                                                type="checkbox"
                                                className="admin-checkbox"
                                                aria-label="Select all rows on this page"
                                                checked={allSelectedOnPage}
                                                onChange={(event) => handleSelectAll(event.target.checked)}
                                            />
                                        </th>
                                    )}
                                    {columns.map((column) => (
                                        <th
                                            key={column.key}
                                            scope="col"
                                            className={[alignClass(column.align), column.className].filter(Boolean).join(' ') || undefined}
                                            style={cellStyle(column)}
                                        >
                                            {column.header}
                                        </th>
                                    ))}
                                    {hasActions && <th scope="col" className="text-right">Actions</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row, index) => {
                                    const key = getRowKey(row, rowKey, index);
                                    const isSelected = selectable && selectedSet.has(key);

                                    if (typeof renderRow === 'function') {
                                        const customRow = renderRow(row, index, { key, isSelected });
                                        if (customRow) {
                                            return React.isValidElement(customRow)
                                                ? React.cloneElement(customRow, { key: customRow.key ?? key })
                                                : customRow;
                                        }
                                    }

                                    return (
                                        <tr
                                            key={key}
                                            className={clickable ? 'admin-table-row-clickable' : undefined}
                                            onClick={clickable ? () => onRowClick(row) : undefined}
                                            onKeyDown={clickable ? (event) => handleRowKeyDown(event, row) : undefined}
                                            tabIndex={clickable ? 0 : undefined}
                                            aria-selected={selectable ? isSelected : undefined}
                                        >
                                            {selectable && (
                                                <td className="admin-table-checkbox">
                                                    <input
                                                        type="checkbox"
                                                        className="admin-checkbox"
                                                        aria-label={`Select row ${index + 1}`}
                                                        checked={isSelected}
                                                        onChange={(event) => handleSelectRow(key, event.target.checked)}
                                                        onClick={(event) => event.stopPropagation()}
                                                    />
                                                </td>
                                            )}
                                            {columns.map((column) => {
                                                const value = row?.[column.key];
                                                const content = typeof column.render === 'function' ? column.render(row, index) : (value ?? '-');
                                                return (
                                                    <td
                                                        key={column.key}
                                                        className={[alignClass(column.align), column.className].filter(Boolean).join(' ') || undefined}
                                                        style={cellStyle(column)}
                                                    >
                                                        {content}
                                                    </td>
                                                );
                                            })}
                                            {hasActions && (
                                                <td className="text-right">
                                                    <div className="admin-row-actions" onClick={(event) => event.stopPropagation()}>
                                                        {rowActions(row, index)}
                                                    </div>
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

            {pagination ? <div className="admin-data-table-pagination">{pagination}</div> : null}
        </div>
    );
}
