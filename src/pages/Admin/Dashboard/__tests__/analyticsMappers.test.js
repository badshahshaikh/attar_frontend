import { describe, it, expect } from 'vitest';
import {
    formatCurrency,
    formatCurrencyCompact,
    statusColor,
    statusClass,
    statusBadgeClass,
    statusLabel,
    mapStatusBreakdown,
    hasSeriesData,
    hasRows,
    sumField,
} from '../analyticsMappers';

describe('currency formatting', () => {
    it('formats full rupee amounts with the ₹ symbol', () => {
        expect(formatCurrency(1234)).toContain('₹');
        expect(formatCurrency(0)).toContain('₹');
        expect(formatCurrency(null)).toContain('₹');
    });

    it('formats compact axis amounts with the ₹ symbol', () => {
        expect(formatCurrencyCompact(1200)).toContain('₹');
        expect(formatCurrencyCompact(0)).toContain('₹');
    });
});

describe('status colors', () => {
    it('maps delivered to success and cancelled to danger', () => {
        expect(statusColor('delivered')).toBe('var(--admin-success-text)');
        expect(statusColor('cancelled')).toBe('var(--admin-danger-text)');
    });

    it('maps shipped to info and placed/confirmed/packed to warning', () => {
        expect(statusColor('shipped')).toBe('var(--admin-info-text)');
        expect(statusColor('placed')).toBe('var(--admin-warning-text)');
        expect(statusColor('confirmed')).toBe('var(--admin-warning-text)');
        expect(statusColor('packed')).toBe('var(--admin-warning-text)');
    });

    it('falls back to the accent for unknown statuses', () => {
        expect(statusColor('mystery')).toBe('var(--admin-accent)');
        expect(statusColor(undefined)).toBe('var(--admin-accent)');
    });

    it('builds dot and badge class names', () => {
        expect(statusClass('delivered')).toBe('dash-dot--delivered');
        expect(statusBadgeClass('cancelled')).toBe('status-badge--cancelled');
    });

    it('humanises status labels', () => {
        expect(statusLabel('delivered')).toBe('Delivered');
        expect(statusLabel(null)).toBe('Unknown');
    });
});

describe('status breakdown mapping', () => {
    it('maps API rows to donut slices with colors', () => {
        const slices = mapStatusBreakdown([
            { status: 'delivered', count: 6 },
            { status: 'cancelled', count: 2 },
        ]);
        expect(slices).toEqual([
            { name: 'Delivered', status: 'delivered', value: 6, color: 'var(--admin-success-text)' },
            { name: 'Cancelled', status: 'cancelled', value: 2, color: 'var(--admin-danger-text)' },
        ]);
    });

    it('returns an empty array for non-array input', () => {
        expect(mapStatusBreakdown(null)).toEqual([]);
    });
});

describe('empty detection', () => {
    it('detects an all-zero series as empty', () => {
        expect(hasSeriesData([{ revenue: 0, orders: 0 }])).toBe(false);
        expect(hasSeriesData([])).toBe(false);
        expect(hasSeriesData(null)).toBe(false);
    });

    it('detects a series with any non-zero value as non-empty', () => {
        expect(hasSeriesData([{ revenue: 0, orders: 0 }, { revenue: 10, orders: 0 }])).toBe(true);
        expect(hasSeriesData([{ new: 3 }], ['new'])).toBe(true);
        expect(hasSeriesData([{ netRevenue: -5, orders: 0 }], ['netRevenue', 'orders'])).toBe(true);
        expect(hasSeriesData([{ netRevenue: null }], ['netRevenue'])).toBe(false);
    });

    it('detects empty vs non-empty lists', () => {
        expect(hasRows([])).toBe(false);
        expect(hasRows(null)).toBe(false);
        expect(hasRows([{ id: 1 }])).toBe(true);
    });
});

describe('sumField', () => {
    it('sums a numeric field and ignores bad input', () => {
        expect(sumField([{ value: 1 }, { value: 2 }], 'value')).toBe(3);
        expect(sumField(null, 'value')).toBe(0);
        expect(sumField([{ value: 'x' }], 'value')).toBe(0);
    });
});