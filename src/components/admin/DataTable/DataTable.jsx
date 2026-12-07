import React, { useEffect, useRef, useState } from 'react';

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

const cellStyle = (column) => {
    if (!column?.width && !column?.minWidth) return undefined;
    return {
        ...(column.width ? { width: column.width } : {}),
        ...(column.minWidth ? { minWidth: column.minWidth } : {}),
    };
};

const getCellValue = (row, column) => {
    const accessor = column.accessor ?? column.key;
    if (typeof accessor === 'function') return accessor(row);
    if (typeof accessor !== 'string') return undefined;
    return accessor.split('.').reduce((value, key) => value?.[key], row);
};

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
    searchValue,
    onSearchChange,
    searchLabel = 'Search',
    searchPlaceholder = 'Search...',
    searchDebounceMs = 300,
    sorting,
    onSortChange,
    allowColumnVisibility = false,
    columnVisibility,
    onColumnVisibilityChange,
    paginationState,
    onPageChange,
    onPageSizeChange,
    pageSizeOptions = [10, 25, 50, 100],
    density = 'compact',
    ariaLabel = 'Data table',
}) {
    const [searchDraft, setSearchDraft] = useState(searchValue ?? '');
    const [localColumnVisibility, setLocalColumnVisibility] = useState({});
    const searchInputRef = useRef(searchValue);
    const lastEmittedSearchRef = useRef(searchValue ?? '');
    const visibleColumns = columns.filter((column) => (
        columnVisibility?.[column.key]
        ?? localColumnVisibility[column.key]
        ?? column.visible !== false
    ));

    useEffect(() => {
        if (searchInputRef.current !== searchValue) {
            searchInputRef.current = searchValue;
            lastEmittedSearchRef.current = searchValue ?? '';
            setSearchDraft(searchValue ?? '');
        }
    }, [searchValue]);

    useEffect(() => {
        if (typeof onSearchChange !== 'function') return undefined;
        if (searchValue !== undefined && searchDraft === searchValue) return undefined;
        if (searchDraft === lastEmittedSearchRef.current) return undefined;
        const timeout = setTimeout(() => {
            lastEmittedSearchRef.current = searchDraft;
            onSearchChange(searchDraft, columns.filter((column) => column.searchable).map((column) => column.key));
        }, Math.max(0, searchDebounceMs));
        return () => clearTimeout(timeout);
    }, [columns, onSearchChange, searchDebounceMs, searchDraft, searchValue]);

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

    const handleSort = (column) => {
        if (!column.sortable || typeof onSortChange !== 'function') return;
        const key = column.sortKey ?? column.key;
        const direction = sorting?.key === key && sorting.direction === 'asc' ? 'desc' : 'asc';
        onSortChange({ key, direction });
    };

    const toggleColumn = (column, visible) => {
        const nextVisibility = { ...localColumnVisibility, [column.key]: visible };
        setLocalColumnVisibility(nextVisibility);
        onColumnVisibilityChange?.({ ...Object.fromEntries(columns.map((item) => [item.key, item.visible !== false])), ...nextVisibility, ...columnVisibility, [column.key]: visible });
    };

    const renderHeaders = (includeSelectAll = false) => (
        <>
            {selectable && (
                <th className="admin-table-checkbox" scope="col">
                    {includeSelectAll ? (
                        <input
                            ref={selectAllRef}
                            type="checkbox"
                            className="admin-checkbox"
                            aria-label="Select all rows on this page"
                            checked={allSelectedOnPage}
                            onChange={(event) => handleSelectAll(event.target.checked)}
                        />
                    ) : null}
                </th>
            )}
            {visibleColumns.map((column) => {
                const sortKey = column.sortKey ?? column.key;
                const activeSort = sorting?.key === sortKey;
                const sortDirection = activeSort ? sorting.direction : undefined;
                const sortable = column.sortable && typeof onSortChange === 'function';
                return (
                    <th
                        key={column.key}
                        scope="col"
                        className={[alignClass(column.align), column.className].filter(Boolean).join(' ') || undefined}
                        style={cellStyle(column)}
                        aria-sort={activeSort ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                        {sortable ? (
                            <button
                                type="button"
                                className="admin-table-sort"
                                onClick={() => handleSort(column)}
                            >
                                {column.header}
                                <span aria-hidden="true">{activeSort ? (sortDirection === 'asc' ? ' ↑' : ' ↓') : ' ↕'}</span>
                            </button>
                        ) : column.header}
                    </th>
                );
            })}
            {hasActions && <th scope="col" className="text-right">Actions</th>}
        </>
    );

    const renderPagination = () => {
        if (pagination) return <div className="admin-data-table-pagination">{pagination}</div>;
        if (!paginationState) return null;
        const currentPage = Number(paginationState.currentPage) || 1;
        const pageSize = Number(paginationState.pageSize) || pageSizeOptions[0] || 10;
        const totalRecords = Number(paginationState.totalRecords) || 0;
        const totalPages = Math.max(1, Number(paginationState.totalPages) || Math.ceil(totalRecords / pageSize));
        const availablePageSizes = [...new Set([...pageSizeOptions, pageSize])];
        return (
            <div className="admin-data-table-pagination admin-data-table-pagination--controls">
                {typeof onPageSizeChange === 'function' && (
                    <label className="admin-data-table-page-size">
                        <span>Rows per page</span>
                        <select
                            value={pageSize}
                            disabled={loading}
                            onChange={(event) => onPageSizeChange(Number(event.target.value))}
                        >
                            {availablePageSizes.map((option) => (
                                <option key={option} value={option}>{option}</option>
                            ))}
                        </select>
                    </label>
                )}
                <span aria-live="polite">
                    {totalRecords} records · Page {currentPage} of {totalPages}
                </span>
                <div className="admin-data-table-page-buttons">
                    <button type="button" className="btn btn-outline btn-small" disabled={loading || !onPageChange || currentPage <= 1} onClick={() => onPageChange?.(1)}>First</button>
                    <button type="button" className="btn btn-outline btn-small" disabled={loading || !onPageChange || currentPage <= 1} onClick={() => onPageChange?.(currentPage - 1)}>Previous</button>
                    <button type="button" className="btn btn-outline btn-small" disabled={loading || !onPageChange || currentPage >= totalPages} onClick={() => onPageChange?.(currentPage + 1)}>Next</button>
                    <button type="button" className="btn btn-outline btn-small" disabled={loading || !onPageChange || currentPage >= totalPages} onClick={() => onPageChange?.(totalPages)}>Last</button>
                </div>
            </div>
        );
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
            {(toolbar || typeof onSearchChange === 'function' || allowColumnVisibility) ? (
                <div className="admin-data-table-toolbar">
                    {typeof onSearchChange === 'function' && (
                        <div className="admin-data-table-search">
                            <label htmlFor={`${ariaLabel.replace(/\s+/g, '-').toLowerCase()}-search`}>{searchLabel}</label>
                            <div>
                                <input
                                    id={`${ariaLabel.replace(/\s+/g, '-').toLowerCase()}-search`}
                                    type="search"
                                    value={searchDraft}
                                    placeholder={searchPlaceholder}
                                    onChange={(event) => setSearchDraft(event.target.value)}
                                />
                                {searchDraft && (
                                    <button type="button" className="btn btn-outline btn-small" onClick={() => setSearchDraft('')}>
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                    {toolbar}
                    {allowColumnVisibility && (
                        <details className="admin-data-table-columns">
                            <summary>Columns</summary>
                            <div>
                                {columns.map((column) => {
                                    const checked = columnVisibility?.[column.key]
                                        ?? localColumnVisibility[column.key]
                                        ?? column.visible !== false;
                                    return (
                                        <label key={column.key}>
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={(event) => toggleColumn(column, event.target.checked)}
                                            />
                                            {column.header}
                                        </label>
                                    );
                                })}
                            </div>
                        </details>
                    )}
                </div>
            ) : null}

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
                                    {renderHeaders()}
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
                                        {visibleColumns.map((column) => (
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
                                    {renderHeaders(true)}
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
                                            {visibleColumns.map((column) => {
                                                const value = getCellValue(row, column);
                                                const content = typeof column.render === 'function'
                                                    ? column.render(row, index, value)
                                                    : typeof column.format === 'function'
                                                        ? column.format(value, row, index)
                                                        : (value ?? '-');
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

            {renderPagination()}
        </div>
    );
}
