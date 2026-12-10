import React from 'react';

const ELLIPSIS = 'ellipsis';

// Compact page list: 1 … 8 9 10 … 20 (at most 7 tokens).
export function getPageItems(page, totalPages) {
    const total = Math.max(1, Number(totalPages) || 1);
    const current = Math.min(Math.max(1, Number(page) || 1), total);

    if (total <= 7) {
        return Array.from({ length: total }, (_, index) => index + 1);
    }

    const pages = new Set([1, total, current, current - 1, current + 1]);
    if (current <= 3) {
        pages.add(2);
        pages.add(3);
        pages.add(4);
    }
    if (current >= total - 2) {
        pages.add(total - 1);
        pages.add(total - 2);
        pages.add(total - 3);
    }

    const sorted = Array.from(pages)
        .filter((value) => value >= 1 && value <= total)
        .sort((a, b) => a - b);

    const items = [];
    sorted.forEach((value, index) => {
        if (index > 0 && value - sorted[index - 1] > 1) items.push(ELLIPSIS);
        items.push(value);
    });
    return items;
}

export default function Pagination({
    page = 1,
    pageSize = 10,
    total = 0,
    onPageChange,
    onPageSizeChange,
    pageSizeOptions = [10, 25, 50],
    loading = false,
    itemLabel = 'records',
}) {
    const safePageSize = Number(pageSize) > 0 ? Number(pageSize) : 10;
    const safeTotal = Math.max(0, Number(total) || 0);
    const totalPages = Math.max(1, Math.ceil(safeTotal / safePageSize));
    const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const start = safeTotal === 0 ? 0 : (currentPage - 1) * safePageSize + 1;
    const end = Math.min(currentPage * safePageSize, safeTotal);
    const sizes = Array.from(new Set([...pageSizeOptions, safePageSize]))
        .filter((value) => Number(value) > 0)
        .sort((a, b) => a - b);

    const canNavigate = typeof onPageChange === 'function' && !loading;
    const canPrevious = canNavigate && currentPage > 1;
    const canNext = canNavigate && currentPage < totalPages;

    const goTo = (nextPage) => {
        if (!canNavigate) return;
        if (nextPage < 1 || nextPage > totalPages || nextPage === currentPage) return;
        onPageChange(nextPage);
    };

    const pageItems = getPageItems(currentPage, totalPages);
    const statusLabel = `Page ${currentPage} of ${totalPages}`;

    return (
        <div className="admin-pagination" role="navigation" aria-label="Pagination">
            <div className="admin-pagination-info">
                <span className="admin-pagination-summary" aria-live="polite">
                    {safeTotal === 0
                        ? `Showing 0 of 0 ${itemLabel}`
                        : `Showing ${start}-${end} of ${safeTotal} ${itemLabel}`}
                </span>
                {typeof onPageSizeChange === 'function' && (
                    <label className="admin-pagination-size">
                        <span>Rows per page</span>
                        <select
                            value={safePageSize}
                            disabled={loading}
                            onChange={(event) => onPageSizeChange(Number(event.target.value))}
                        >
                            {sizes.map((option) => (
                                <option key={option} value={option}>{option}</option>
                            ))}
                        </select>
                    </label>
                )}
            </div>

            <div className="admin-pagination-controls">
                <span className="admin-pagination-page-status">{statusLabel}</span>

                <button
                    type="button"
                    className="admin-pagination-btn"
                    aria-label="Go to first page"
                    disabled={!canPrevious}
                    onClick={() => goTo(1)}
                >
                    First
                </button>
                <button
                    type="button"
                    className="admin-pagination-btn"
                    aria-label="Go to previous page"
                    disabled={!canPrevious}
                    onClick={() => goTo(currentPage - 1)}
                >
                    Previous
                </button>

                <div className="admin-pagination-pages" role="group" aria-label="Page numbers">
                    {pageItems.map((item, index) => (
                        item === ELLIPSIS ? (
                            <span
                                key={`ellipsis-${index}`}
                                className="admin-pagination-ellipsis"
                                aria-hidden="true"
                            >
                                …
                            </span>
                        ) : (
                            <button
                                key={item}
                                type="button"
                                className={`admin-pagination-btn admin-pagination-number${item === currentPage ? ' is-current' : ''}`}
                                aria-label={`Go to page ${item}`}
                                aria-current={item === currentPage ? 'page' : undefined}
                                disabled={loading}
                                onClick={() => goTo(item)}
                            >
                                {item}
                            </button>
                        )
                    ))}
                </div>

                <button
                    type="button"
                    className="admin-pagination-btn"
                    aria-label="Go to next page"
                    disabled={!canNext}
                    onClick={() => goTo(currentPage + 1)}
                >
                    Next
                </button>
                <button
                    type="button"
                    className="admin-pagination-btn"
                    aria-label="Go to last page"
                    disabled={!canNext}
                    onClick={() => goTo(totalPages)}
                >
                    Last
                </button>
            </div>
        </div>
    );
}
