import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManualOrder } from '../../../src/modules/customer/customer.validator.js';
import { createCustomerService } from '../../../src/modules/customer/customer.service.js';
import { createOrdersController } from '../../../src/modules/orders/orders.controller.js';
import { createOrdersRouter } from '../../../src/modules/orders/orders.routes.js';
import { authenticate } from '../../../src/shared/middleware/authenticate.js';

const address = {
    fullName: 'Aisha Khan',
    phone: '9876543210',
    line1: '12 Carter Road',
    city: 'Mumbai',
    state: 'MH',
    postalCode: '400050',
    country: 'India',
};

const payload = {
    customerId: 7,
    shippingAddress: address,
    billingAddress: address,
    items: [{ productId: 3, size: '6ml', quantity: 2 }],
    discount: 50,
    shipping: 40,
    tax: 20,
    status: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'upi',
    paymentReference: 'UPI-123',
    shippingMethod: 'Courier',
    notes: 'Call before delivery',
    customerNote: 'Thank you',
};

test('validateManualOrder normalizes customer, snapshots, items and permitted order fields', () => {
    const result = validateManualOrder(payload);

    assert.equal(result.customerId, 7);
    assert.equal(result.shippingAddress.phone, '9876543210');
    assert.deepEqual(result.billingAddress, result.shippingAddress);
    assert.deepEqual(result.items, [{ productId: 3, size: '6ml', variantId: null, quantity: 2 }]);
    assert.equal(result.paymentMethod, 'upi');
    assert.equal(result.paymentStatus, 'paid');
    assert.equal(result.discount, 50);
    assert.equal(result.shipping, 40);
    assert.equal(result.tax, 20);
});

test('validateManualOrder rejects invalid customer, address, payment, amount and empty items', () => {
    assert.throws(() => validateManualOrder({ ...payload, customerId: 0 }), /customer/i);
    assert.throws(() => validateManualOrder({ ...payload, shippingAddress: { ...address, postalCode: 'bad' } }), /PIN code/i);
    assert.throws(() => validateManualOrder({ ...payload, paymentMethod: 'crypto' }), /payment method/i);
    assert.throws(() => validateManualOrder({ ...payload, discount: -1 }), /discount/i);
    assert.throws(() => validateManualOrder({ ...payload, items: [] }), /no items/i);
    assert.throws(() => validateManualOrder({ ...payload, items: [{ productId: 3, size: 'x'.repeat(101), quantity: 1 }] }), /too long/i);
});

function serviceWith({ customer = true, products = true } = {}) {
    const createCalls = [];
    const product = {
        id: 3,
        name: 'Oud Attar',
        price: 500,
        size_pricing: { '6ml': 450 },
        sizes: ['6ml'],
        in_stock: true,
        stock_quantity: 10,
    };
    const orderRepository = {
        findCustomerForManualOrder: async () => customer ? { id: 7 } : null,
        findProductsByIds: async () => products ? [product] : [],
        create: async (userId, values) => {
            createCalls.push({ userId, values });
            return {
                id: 99,
                order_number: values.orderNumber,
                status: values.status,
                subtotal: values.subtotal,
                shipping: values.shipping,
                total: values.total,
                contact_name: values.contactName,
                contact_phone: values.contactPhone,
                shipping_address: values.address,
                billing_address: values.billingAddress,
                discount: values.discount,
                tax: values.tax,
                payment_method: values.paymentMethod,
                payment_reference: values.paymentReference,
                shipping_method: values.shippingMethod,
                customer_note: values.customerNote,
                notes: values.notes,
                source: values.source,
                payment_status: values.paymentStatus,
                items: values.lines.map((line, index) => ({
                    id: index + 1,
                    product_id: line.productId,
                    product_name: line.productName,
                    size: line.size,
                    quantity: line.quantity,
                    unit_price: line.unitPrice,
                    line_total: line.lineTotal,
                })),
            };
        },
    };

    return {
        service: createCustomerService({
            addressRepository: {},
            orderRepository,
            razorpayClient: {},
        }),
        createCalls,
    };
}

test('manual order uses shared server pricing and persists source, snapshots, totals and payment data', async () => {
    const { service, createCalls } = serviceWith();
    const order = await service.createManualOrder(7, {
        ...payload,
        items: [{ productId: 3, size: '6ml', quantity: 2, unitPrice: 1 }],
    });

    const saved = createCalls[0];
    assert.equal(saved.userId, 7);
    assert.equal(saved.values.source, 'manual');
    assert.equal(saved.values.lines[0].unitPrice, 450);
    assert.equal(saved.values.subtotal, 900);
    assert.equal(saved.values.total, 910);
    assert.equal(saved.values.status, 'confirmed');
    assert.equal(saved.values.paymentStatus, 'paid');
    assert.equal(saved.values.paymentMethod, 'upi');
    assert.deepEqual(saved.values.billingAddress, address);
    assert.equal(order.total, 910);
    assert.equal(order.source, 'manual');
});

test('manual order rejects unknown customers, variants, products and excessive discounts', async () => {
    const missingCustomer = serviceWith({ customer: false }).service;
    await assert.rejects(() => missingCustomer.createManualOrder(7, payload), error => error.statusCode === 404);

    const missingProduct = serviceWith({ products: false }).service;
    await assert.rejects(() => missingProduct.createManualOrder(7, payload), error => error.code === 'INVALID_VARIANT');

    const { service } = serviceWith();
    await assert.rejects(
        () => service.createManualOrder(7, { ...payload, items: [{ productId: 3, size: '4ml', quantity: 1 }] }),
        error => error.code === 'INVALID_VARIANT'
    );
    await assert.rejects(
        () => service.createManualOrder(7, { ...payload, discount: 1000 }),
        error => error.code === 'INVALID_DISCOUNT'
    );
});

test('manual order rejects negative shipping and tax at the authoritative service layer', async () => {
    const { service } = serviceWith();

    await assert.rejects(
        () => service.createManualOrder(7, { ...payload, shipping: -1 }),
        error => error.statusCode === 400 && error.code === 'INVALID_SHIPPING'
    );
    await assert.rejects(
        () => service.createManualOrder(7, { ...payload, tax: -1 }),
        error => error.statusCode === 400 && error.code === 'INVALID_TAX'
    );
});

test('admin manual-order endpoint validates input and returns the created order', async () => {
    let received;
    const controller = createOrdersController({
        createManualOrderUseCase: {
            execute: async value => {
                received = value;
                return { id: 99, orderNumber: 'MSF-ORDER-99', source: 'manual' };
            },
        },
    });
    const response = {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };

    await controller.createManual({ body: payload }, response);
    assert.equal(response.statusCode, 201);
    assert.equal(response.body.order.source, 'manual');
    assert.equal(received.customerId, 7);

    const invalid = {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
    await controller.createManual({ body: { ...payload, customerId: 0 } }, invalid);
    assert.equal(invalid.statusCode, 400);
});

test('manual order route is protected by authentication and the admin role gate', () => {
    const handler = () => {};
    const router = createOrdersRouter({
        createManual: handler,
        customerAddresses: handler,
        list: handler,
        updateStatus: handler,
        invoice: handler,
        getById: handler,
    });
    const route = router.stack.find(layer => layer.route?.path === '/' && layer.route.methods.post);
    assert.ok(route, 'POST / is registered');
    const handlers = route.route.stack.map(layer => layer.handle);
    assert.notEqual(handlers[0], handler, 'rate limit runs before authentication');
    assert.equal(handlers.length, 4);
    assert.equal(handlers[1], authenticate);
    assert.notEqual(handlers[2], handler, 'role gate runs before the endpoint handler');
    assert.notEqual(handlers[3], handler, 'the endpoint handler is wrapped');

    const addressesRoute = router.stack.find(
        layer => layer.route?.path === '/customers/:id/addresses' && layer.route.methods.get
    );
    assert.ok(addressesRoute, 'customer addresses route is registered');
    assert.equal(addressesRoute.route.stack.length, 4);
});
