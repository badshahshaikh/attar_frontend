import { describe, it, expect } from 'vitest';
import { buildInvoiceShareMessage } from '../invoiceShare';

// P0-10 mirror of the backend invoice.util change: brandName is a parameter
// with the historical default, so store-1 output is unchanged.
describe('buildInvoiceShareMessage brand (P0-10)', () => {
    it('defaults to MS Fragrances for store 1', () => {
        const message = buildInvoiceShareMessage({
            customerName: 'Aisha',
            orderNumber: 'MSF-261215-AB12',
            orderStatus: 'placed',
            paymentStatus: 'unpaid',
        });
        expect(message).toContain('thank you for shopping with MS Fragrances.');
    });

    it('uses the store brand when provided', () => {
        const message = buildInvoiceShareMessage({
            customerName: 'Aisha',
            orderNumber: 'ZZ-261215-AB12',
            orderStatus: 'placed',
            paymentStatus: 'unpaid',
            brandName: 'Other Brand',
        });
        expect(message).toContain('thank you for shopping with Other Brand.');
        expect(message).toContain('order ZZ-261215-AB12');
    });
});
