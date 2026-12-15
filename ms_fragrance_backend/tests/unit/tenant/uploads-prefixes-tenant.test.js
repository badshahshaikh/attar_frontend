import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildOrderNumber } from '../../../src/modules/customer/customer.service.js';
import { buildReturnNumber } from '../../../src/modules/returns/application/use-cases/CreateReturnUseCase.js';
import { invoiceNumberFor, invoiceFilename, buildInvoiceShareMessage, resolveInvoiceBranding } from '../../../src/modules/orders/invoice/invoice.util.js';
import GenerateInvoiceUseCase from '../../../src/modules/orders/application/use-cases/GenerateInvoiceUseCase.js';
import UploadProductImageUseCase from '../../../src/modules/products/application/use-cases/UploadProductImageUseCase.js';
import GetSitemapUseCase from '../../../src/modules/seo/application/use-cases/GetSitemapUseCase.js';
import GetSeoSettingsUseCase from '../../../src/modules/seo/application/use-cases/GetSeoSettingsUseCase.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-10 (docs/MULTITENANT_P0_PLAN.md): upload paths are per-store
// (stores/<slug>/...), order/return/invoice prefixes + invoice brand come
// from the store row, sitemap/canonical URLs use the resolved store's
// primary domain. Store-1 defaults must reproduce today's output exactly.

const DATE = new Date('2026-12-15T00:00:00.000Z');

test('order/return number prefixes default to MSF/RMA and honour a store prefix', () => {
    assert.match(buildOrderNumber(DATE), /^MSF-\d{6}-[A-Z0-9]{4}$/);
    assert.match(buildOrderNumber(DATE, 'ZZ'), /^ZZ-\d{6}-[A-Z0-9]{4}$/);
    assert.match(buildReturnNumber(DATE), /^RMA-\d{6}-[A-Z0-9]{4}$/);
    assert.match(buildReturnNumber(DATE, 'ZZR'), /^ZZR-\d{6}-[A-Z0-9]{4}$/);
});

test('invoice helpers default to INV/MS Fragrances and accept store branding', () => {
    assert.equal(invoiceNumberFor('MSF-261005-AB12'), 'INV-MSF-261005-AB12');
    assert.equal(invoiceNumberFor('MSF-261005-AB12', 'ZZ-'), 'ZZ-MSF-261005-AB12');
    assert.equal(invoiceFilename('MSF-261005-AB12'), 'MS-Fragrances-Invoice-MSF-261005-AB12.pdf');
    assert.equal(invoiceFilename('X-1', 'Other Brand'), 'Other-Brand-Invoice-X-1.pdf');
    assert.match(
        buildInvoiceShareMessage({ customerName: 'Aisha', orderNumber: 'MSF-1', orderStatus: 'placed', paymentStatus: 'unpaid' }),
        /shopping with MS Fragrances\./
    );
    assert.match(
        buildInvoiceShareMessage({ customerName: 'Aisha', orderNumber: 'MSF-1', orderStatus: 'placed', paymentStatus: 'unpaid', brandName: 'Other Brand' }),
        /shopping with Other Brand\./
    );
});

test('resolveInvoiceBranding keeps store-1 defaults identical and uses other stores\' rows', () => {
    assert.deepEqual(resolveInvoiceBranding(null), { brandName: 'MS Fragrances', invoicePrefix: 'INV-' });
    assert.deepEqual(
        resolveInvoiceBranding({ slug: 'ms-fragrance', name: 'MS Fragrance', invoice_prefix: 'INV' }),
        { brandName: 'MS Fragrances', invoicePrefix: 'INV-' }
    );
    assert.deepEqual(
        resolveInvoiceBranding({ slug: 'other-store', name: 'Other Brand', invoice_prefix: 'ZZ' }),
        { brandName: 'Other Brand', invoicePrefix: 'ZZ-' }
    );
});

test('GenerateInvoiceUseCase passes resolved branding to the generator', async () => {
    const row = {
        id: 7, order_number: 'ZZ-261215-AB12', user_id: null, full_name: null, email: null, phone: null,
        contact_name: 'Aisha Khan', contact_phone: '9876543210', status: 'shipped', payment_status: 'unpaid',
        subtotal: '498.00', shipping: '150.00', total: '648.00',
        created_at: '2026-12-15T10:00:00.000Z', updated_at: '2026-12-15T10:00:00.000Z',
        shipping_address: { fullName: 'Aisha Khan', phone: '9876543210', line1: '1 Road', city: 'Mumbai', state: 'MH', postalCode: '400050', country: 'India' },
        items: [{ id: 1, product_id: 3, product_name: 'Mogra', size: '3ml', quantity: 2, unit_price: '249.00', line_total: '498.00' }],
    };
    const seen = [];
    const useCase = new GenerateInvoiceUseCase(
        { findByIdAdmin: async () => JSON.parse(JSON.stringify(row)) },
        async (order, options) => { seen.push({ orderNumber: order.orderNumber, options }); return Buffer.from('%PDF-fake'); }
    );

    const out = await runWithStore({ id: 9, slug: 'other-store', name: 'Other Brand', invoice_prefix: 'ZZ' }, () => useCase.execute(7));
    assert.deepEqual(seen[0].options, { brandName: 'Other Brand', invoicePrefix: 'ZZ-' });
    assert.equal(out.filename, 'Other-Brand-Invoice-ZZ-261215-AB12.pdf');

    seen.length = 0;
    const outDefault = await useCase.execute(7);
    assert.deepEqual(seen[0].options, { brandName: 'MS Fragrances', invoicePrefix: 'INV-' });
    assert.equal(outDefault.filename, 'MS-Fragrances-Invoice-ZZ-261215-AB12.pdf');
});

test('uploads are prefixed stores/<slug>/ and default to ms-fragrance', async () => {
    const uploads = [];
    const storage = {
        async uploadProductImage(file, objectPath) {
            uploads.push(objectPath);
            return { path: objectPath, url: `https://storage.test/product-images/${objectPath}` };
        },
        async removeProductImage() { return true; },
    };
    const buffer = await sharp({ create: { width: 20, height: 20, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } } }).png().toBuffer();
    const useCase = new UploadProductImageUseCase(storage);

    await runWithStore({ id: 9, slug: 'other-store' }, () => useCase.execute({ buffer, mimetype: 'image/png' }, 7));
    assert.match(uploads.at(-1), /^stores\/other-store\/products\/product-7\/image-\d+\.webp$/);

    await useCase.execute({ buffer, mimetype: 'image/png' }, 7);
    assert.match(uploads.at(-1), /^stores\/ms-fragrance\/products\/product-7\/image-\d+\.webp$/);
});

test('sitemap honours a per-request site URL and falls back to the configured one', async () => {
    const useCase = new GetSitemapUseCase({
        seoRepository: { listPublished: async () => [] },
        listProducts: async () => [{ id: 3, slug: 'oud' }],
        siteUrl: 'https://fallback.example.com',
    });

    const custom = await useCase.execute('https://shop.example.com');
    assert.ok(custom.urls.every((u) => u.loc.startsWith('https://shop.example.com')), 'all locs on the store domain');

    const fallback = await useCase.execute();
    assert.ok(fallback.urls.every((u) => u.loc.startsWith('https://fallback.example.com')));
});

test('seo defaults canonical follows the resolved store domain, default unchanged', async () => {
    const useCase = new GetSeoSettingsUseCase({
        seoRepository: { getPublicByRoute: async () => null, getByProductId: async () => null },
        getProductById: null,
    });

    const custom = await useCase.execute('/', { siteUrl: 'https://shop.example.com' });
    assert.equal(custom.canonical_url, 'https://shop.example.com/');
    assert.equal(custom.robots, 'index,follow');

    const standard = await useCase.execute('/');
    assert.equal(standard.canonical_url, 'https://msfragrance.in/');
});
