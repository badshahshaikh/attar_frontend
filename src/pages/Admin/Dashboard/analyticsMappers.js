/**
 * analyticsMappers.js — Pure, testable presentation helpers for the analytics
 * dashboard (status colors, currency formatting, empty detection, series
 * mapping). No React, no DOM.
 */

const inrFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    notation: 'compact',
    maximumFractionDigits: 1,
});

/** Full rupee amount, e.g. ₹1,234. */
export function formatCurrency(value) {
    return inrFormatter.format(Number(value) || 0);
}

/** Compact rupee amount for axes, e.g. ₹1.2K. */
export function formatCurrencyCompact(value) {
    return inrCompactFormatter.format(Number(value) || 0);
}

/**
 * Map an order status to an admin status token (CSS custom property).
 * delivered=success, cancelled=danger, shipped=info,
 * placed/confirmed/packed=warning, anything else=accent.
 */
const STATUS_COLORS = {
    delivered: 'var(--admin-success-text)',
    cancelled: 'var(--admin-danger-text)',
    shipped: 'var(--admin-info-text)',
    placed: 'var(--admin-warning-text)',
    confirmed: 'var(--admin-warning-text)',
    packed: 'var(--admin-warning-text)',
};

export function statusColor(status) {
    return STATUS_COLORS[status] || 'var(--admin-accent)';
}

/** CSS class for a status dot (avoids inline styles). */
export function statusClass(status) {
    return `dash-dot--${status || 'default'}`;
}

/** CSS class for a status badge (badge background + text color). */
export function statusBadgeClass(status) {
    return `status-badge--${status || 'default'}`;
}

/** Human label for a status. */
export function statusLabel(status) {
    if (!status) return 'Unknown';
    return status.charAt(0).toUpperCase() + status.slice(1);
}

/** Map a status-breakdown API response to donut slices. */
export function mapStatusBreakdown(breakdown) {
    if (!Array.isArray(breakdown)) return [];
    return breakdown.map((row) => ({
        name: statusLabel(row.status),
        status: row.status,
        value: Number(row.count) || 0,
        color: statusColor(row.status),
    }));
}

/** True when a numeric series has at least one non-zero value. */
export function hasSeriesData(points, keys = ['revenue', 'orders']) {
    if (!Array.isArray(points) || points.length === 0) return false;
    return points.some((point) => keys.some((key) => {
        const value = Number(point?.[key]);
        return Number.isFinite(value) && value !== 0;
    }));
}

/** True when a list has at least one row. */
export function hasRows(rows) {
    return Array.isArray(rows) && rows.length > 0;
}

/** Sum a numeric field across rows. */
export function sumField(rows, key) {
    if (!Array.isArray(rows)) return 0;
    return rows.reduce((total, row) => total + (Number(row?.[key]) || 0), 0);
}

/** Human-friendly analytics error text. 503 = backend is busy/throttling. */
export function friendlyAnalyticsError(error) {
    if (error?.status === 503) return 'Server is busy, retrying...';
    if (typeof error === 'string') return error || 'Unable to load data.';
    return error?.message || 'Unable to load data.';
}