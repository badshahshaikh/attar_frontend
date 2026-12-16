import { logger } from '../../shared/logging/logger.js';
import AppError from '../../core/errors/AppError.js';
import { normalizePhone } from '../../shared/phone.js';
import { config } from '../../config/env.js';
import { getCurrentStoreId } from '../../shared/database/tenant-context.js';
import { createWithTenant } from '../../shared/database/tenant-query.js';

// Tenant scope (P0-06): only claimGuestOrders is scoped here; the rest of
// this repository is retrofitted in P0-07.
const currentStoreId = () => getCurrentStoreId() ?? config.tenant.fallbackStoreId;

const ORDER_COLUMNS = `id, order_number, status, subtotal, shipping, total,
    contact_name, contact_phone, shipping_address, notes, source,
    billing_address, discount, tax, payment_method, payment_reference,
    shipping_method, customer_note, payment_status, razorpay_order_id,
    razorpay_payment_id, created_at, updated_at`;

const ITEM_COLUMNS = `id, order_id, product_id, product_name, size, quantity, unit_price, line_total,
    variant_id, variant_snapshot`;

function createCustomerOrderRepository({
    query,
    withTransaction,
    withTenant: injectedWithTenant,
    resolveStoreForRazorpayOrder: injectedResolveStore,
    tenantRlsActive = config.tenant.rlsActive,
}) {
    // MT3-12 webhook path: under fail-closed RLS the pool has no tenant
    // context, so resolve the store via the SECURITY DEFINER function
    // (013) first, then run order reads/writes inside withTenant(that
    // store). Inactive (flag off / no DATABASE_APP_URL): legacy path below,
    // byte-identical. Test injection points keep this unit-testable.
    const resolveStore = injectedResolveStore || (async (razorpayOrderId) => {
        const result = await query(
            'SELECT public.resolve_store_for_razorpay_order($1) AS store_id',
            [razorpayOrderId]
        );
        return result.rows[0]?.store_id ?? null;
    });
    const tenantRunner = injectedWithTenant
        || (typeof withTransaction === 'function'
            ? createWithTenant({ withTransaction, tenantActive: true })
            : null);
    async function runScoped(storeId, fn) {
        if (tenantRlsActive && tenantRunner) {
            return tenantRunner(storeId, (client) => fn((t, v) => client.query(t, v)));
        }
        return fn(query);
    }

    const repository = {
        // Product rows used to snapshot name and price onto the order. Prices are
        // always read from the database, never from the request.
        async findProductsByIds(ids) {
            const result = await query(
                'SELECT id, name, price, size_pricing, sizes, variants, status, in_stock, stock_quantity FROM public.products WHERE id = ANY($1::bigint[]) AND store_id = $2',
                [ids, currentStoreId()]
            );
            return result.rows;
        },

        // Reuse an existing customer by id first, then fall back to a normalised
        // phone match. This keeps manual-order creation from pointing at a
        // duplicate customer record when the UI only knows the phone number.
        async findCustomerForManualOrder(customer) {
            const id = typeof customer === 'object' && customer !== null
                ? customer.id
                : customer;
            const phone = typeof customer === 'object' && customer !== null
                ? customer.phone
                : null;

            if (id !== undefined && id !== null && id !== '') {
                const byId = await query(
                    `SELECT id, full_name, email, phone
                     FROM public.users
                     WHERE id = $1 AND role = 'customer' AND store_id = $2`,
                    [id, currentStoreId()]
                );
                if (byId.rows[0]) return byId.rows[0];
            }

            const normalized = normalizePhone(phone);
            if (!normalized) return null;

            const byPhone = await query(
                `SELECT id, full_name, email, phone
                 FROM public.users
                 WHERE role = 'customer'
                   AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $1
                   AND store_id = $2
                 ORDER BY id ASC
                 LIMIT 1`,
                [normalized, currentStoreId()]
            );
            return byPhone.rows[0] || null;
        },

        async list(userId, limit = 50) {
            try {
                const result = await query(
                    `SELECT ${ORDER_COLUMNS} FROM public.orders
                     WHERE user_id = $1 AND store_id = $2
                     ORDER BY created_at DESC
                     LIMIT $3`,
                    [userId, currentStoreId(), limit]
                );

                const orders = result.rows;

                if (orders.length === 0) return [];

                const items = await query(
                    `SELECT ${ITEM_COLUMNS} FROM public.order_items
                     WHERE order_id = ANY($1::bigint[]) AND store_id = $2
                     ORDER BY id ASC`,
                    [orders.map(order => order.id), currentStoreId()]
                );

                return stitchItems(orders, items.rows);
            } catch (error) {
                logger.error('[CUSTOMER_ORDER_LIST_ERROR]', { userId, errorMessage: error.message });
                throw error;
            }
        },

        async findByOrderNumber(userId, orderNumber) {
            const queryText = userId == null
                ? `SELECT ${ORDER_COLUMNS} FROM public.orders WHERE user_id IS NULL AND order_number = $1 AND store_id = $2`
                : `SELECT ${ORDER_COLUMNS} FROM public.orders WHERE user_id = $1 AND order_number = $2 AND store_id = $3`;
            const params = userId == null ? [orderNumber, currentStoreId()] : [userId, orderNumber, currentStoreId()];

            const result = await query(queryText, params);
            const order = result.rows[0];

            if (!order) return null;

            const items = await query(
                `SELECT ${ITEM_COLUMNS} FROM public.order_items WHERE order_id = $1 AND store_id = $2 ORDER BY id ASC`,
                [order.id, currentStoreId()]
            );

            return stitchItems([order], items.rows)[0];
        },

        // Records the Razorpay order id against our order when a payment is
        // initiated. Returns the updated row, or null when the order does not
        // belong to this user (the service turns that into a 404).
        // Supports guest orders when userId is null (WHERE user_id IS NULL).
        async linkRazorpayOrder(userId, orderNumber, razorpayOrderId) {
            try {
                const queryText = userId == null
                    ? `UPDATE public.orders
                          SET razorpay_order_id = $2, updated_at = NOW()
                        WHERE user_id IS NULL AND order_number = $1 AND store_id = $3
                        RETURNING ${ORDER_COLUMNS}`
                    : `UPDATE public.orders
                          SET razorpay_order_id = $3, updated_at = NOW()
                        WHERE user_id = $1 AND order_number = $2 AND store_id = $4
                        RETURNING ${ORDER_COLUMNS}`;
                const params = userId == null
                    ? [orderNumber, razorpayOrderId, currentStoreId()]
                    : [userId, orderNumber, razorpayOrderId, currentStoreId()];

                const result = await query(queryText, params);

                const order = result.rows[0];

                if (!order) return null;

                const items = await query(
                    `SELECT ${ITEM_COLUMNS} FROM public.order_items WHERE order_id = $1 AND store_id = $2 ORDER BY id ASC`,
                    [order.id, currentStoreId()]
                );

                return stitchItems([order], items.rows)[0];
            } catch (error) {
                logger.error('[CUSTOMER_ORDER_LINK_ERROR]', { userId, orderNumber, errorMessage: error.message });
                throw error;
            }
        },

        // Webhook lookup: no user session (and no trustworthy tenant) here, so
        // match on the Razorpay order id we stored when the payment session
        // was created. The ORDER's store_id (selected here) is the tenant for
        // everything downstream — never the request/ALS context. Items are
        // scoped by that store.
        async findByRazorpayOrderId(razorpayOrderId) {
            if (tenantRlsActive) {
                const storeId = await resolveStore(razorpayOrderId);
                if (storeId == null) return null;
                return runScoped(storeId, async (q) => {
                    const result = await q(
                        `SELECT ${ORDER_COLUMNS}, store_id FROM public.orders WHERE razorpay_order_id = $1`,
                        [razorpayOrderId]
                    );
                    const order = result.rows[0];
                    if (!order) return null;
                    const items = await q(
                        `SELECT ${ITEM_COLUMNS} FROM public.order_items WHERE order_id = $1 AND store_id = $2 ORDER BY id ASC`,
                        [order.id, order.store_id]
                    );
                    return stitchItems([order], items.rows)[0];
                });
            }

            const result = await query(
                `SELECT ${ORDER_COLUMNS}, store_id FROM public.orders WHERE razorpay_order_id = $1`,
                [razorpayOrderId]
            );

            const order = result.rows[0];

            if (!order) return null;

            const items = await query(
                `SELECT ${ITEM_COLUMNS} FROM public.order_items WHERE order_id = $1 AND store_id = $2 ORDER BY id ASC`,
                [order.id, order.store_id]
            );

            return stitchItems([order], items.rows)[0];
        },

        // Marks an order paid. Idempotent: paying an already-paid order is a
        // no-op returning the current row, so retries and duplicate webhooks
        // can never double-apply a payment.
        async markPaid({ orderId, razorpayOrderId, razorpayPaymentId, storeId }) {
            // Webhook callers pass the resolved order's store_id (from
            // findByRazorpayOrderId); checkout verification passes its scoped
            // order's store. Absent that, fall back to the ALS store.
            const resolvedStoreId = storeId ?? currentStoreId();
            // MT3-12: webhook markPaid runs inside withTenant(order store)
            // when RLS is active; inactive path below is unchanged.
            if (tenantRlsActive && tenantRunner) {
                return runScoped(resolvedStoreId, (q) => repository._markPaidWithQuery(q, { orderId, razorpayOrderId, razorpayPaymentId, resolvedStoreId }));
            }
            return repository._markPaidWithQuery(query, { orderId, razorpayOrderId, razorpayPaymentId, resolvedStoreId });
        },

        async _markPaidWithQuery(q, { orderId, razorpayOrderId, razorpayPaymentId, resolvedStoreId }) {
            try {
                const result = await q(
                    `UPDATE public.orders
                        SET payment_status = 'paid',
                            status = 'paid',
                            razorpay_order_id = COALESCE($2, razorpay_order_id),
                            razorpay_payment_id = $3,
                            updated_at = NOW()
                      WHERE id = $1 AND payment_status <> 'paid' AND store_id = $4
                      RETURNING ${ORDER_COLUMNS}`,
                    [orderId, razorpayOrderId || null, razorpayPaymentId, resolvedStoreId]
                );

                const order = result.rows[0];

                if (!order) {
                    const current = await q(
                        `SELECT ${ORDER_COLUMNS} FROM public.orders WHERE id = $1 AND store_id = $2`,
                        [orderId, resolvedStoreId]
                    );

                    if (current.rows[0]?.payment_status === 'paid') return current.rows[0];

                    return null;
                }

                const items = await q(
                    `SELECT ${ITEM_COLUMNS} FROM public.order_items WHERE order_id = $1 AND store_id = $2 ORDER BY id ASC`,
                    [order.id, resolvedStoreId]
                );

                return stitchItems([order], items.rows)[0];
            } catch (error) {
                logger.error('[CUSTOMER_ORDER_PAID_ERROR]', { orderId, errorMessage: error.message });
                throw error;
            }
        },

        // Claims unassigned guest orders (user_id IS NULL) matching this customer's
        // phone number or email, and links them to the customer account.
        // Orders already belonging to another account (user_id != null) are strictly untouched.
        async claimGuestOrders(userId, { phone = '', email = '' } = {}) {
            if (!userId) return 0;

            const cleanPhone = normalizePhone(phone);
            const cleanEmail = String(email || '').trim().toLowerCase();

            if (!cleanPhone && !cleanEmail) return 0;

            const conditions = [];
            const values = [userId, currentStoreId()];

            if (cleanPhone) {
                values.push(`%${cleanPhone}`);
                conditions.push(`(
                    contact_phone LIKE $${values.length}
                    OR shipping_address->>'phone' LIKE $${values.length}
                )`);
            }

            if (cleanEmail) {
                values.push(cleanEmail);
                conditions.push(`LOWER(COALESCE(shipping_address->>'email', '')) = $${values.length}`);
            }

            const queryText = `
                UPDATE public.orders
                   SET user_id = $1, updated_at = NOW()
                 WHERE user_id IS NULL
                   AND store_id = $2
                   AND (${conditions.join(' OR ')})
                RETURNING id
            `;

            try {
                const result = await query(queryText, values);
                return result.rows.length;
            } catch (error) {
                logger.error('[CUSTOMER_CLAIM_GUEST_ORDERS_ERROR]', { userId, errorMessage: error.message });
                return 0;
            }
        },

        // ── Admin listing ───────────────────────────────────────────────────
        // All orders across every customer, LEFT JOINed to the owning account
        // for name/email/phone. user_id is nullable (history survives account
        // deletion), so contact_* remains the fallback. Explicit columns only —
        // u.password_hash is never selected.
        async findAllAdmin({ search = '', status = '', paymentStatus = '', page = 1, limit = 50 } = {}) {
            const values = [currentStoreId()];
            const conditions = ['o.store_id = $1'];

            const term = String(search || '').trim();
            if (term) {
                values.push(`%${term}%`);
                const searchIndex = values.length;
                conditions.push(`(o.order_number ILIKE $${searchIndex}
                    OR u.full_name ILIKE $${searchIndex}
                    OR u.email ILIKE $${searchIndex}
                    OR u.phone ILIKE $${searchIndex}
                    OR o.contact_name ILIKE $${searchIndex}
                    OR o.contact_phone ILIKE $${searchIndex})`);
            }

            if (status) {
                values.push(status);
                conditions.push(`o.status = $${values.length}`);
            }

            if (paymentStatus) {
                values.push(paymentStatus);
                conditions.push(`o.payment_status = $${values.length}`);
            }

            const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

            const countResult = await query(
                `SELECT COUNT(*)::int AS total
                 FROM public.orders o
                 LEFT JOIN public.users u ON u.id = o.user_id AND u.store_id = o.store_id
                 ${where}`,
                values
            );

            const limitIndex = values.length + 1;
            const offsetIndex = values.length + 2;

            const result = await query(
                `SELECT o.id, o.order_number, o.user_id, o.status, o.payment_status,
                        o.subtotal, o.shipping, o.total,
                        o.contact_name, o.contact_phone, o.source, o.created_at, o.updated_at,
                        o.delivered_at,
                        u.full_name, u.email, u.phone
                 FROM public.orders o
                 LEFT JOIN public.users u ON u.id = o.user_id AND u.store_id = o.store_id
                 ${where}
                 ORDER BY o.created_at DESC, o.id DESC
                 LIMIT $${limitIndex}
                 OFFSET $${offsetIndex}`,
                [...values, limit, (page - 1) * limit]
            );

            return {
                rows: result.rows,
                total: countResult.rows[0].total
            };
        },

        // Single order for the admin View action: full order columns + the
        // joined account, then stitched with its order_items rows.
        async findByIdAdmin(id) {
            const result = await query(
                `SELECT o.id, o.order_number, o.user_id, o.status, o.payment_status,
                        o.subtotal, o.shipping, o.total, o.discount, o.tax,
                        o.payment_method, o.payment_reference, o.shipping_method, o.customer_note,
                        o.contact_name, o.contact_phone, o.shipping_address, o.billing_address, o.notes, o.source,
                        o.created_at, o.updated_at, o.delivered_at,
                        u.full_name, u.email, u.phone
                 FROM public.orders o
                 LEFT JOIN public.users u ON u.id = o.user_id AND u.store_id = o.store_id
                 WHERE o.id = $1 AND o.store_id = $2`,
                [id, currentStoreId()]
            );

            const order = result.rows[0];
            if (!order) return null;

            const items = await query(
                `SELECT ${ITEM_COLUMNS} FROM public.order_items WHERE order_id = $1 AND store_id = $2 ORDER BY id ASC`,
                [id, currentStoreId()]
            );

            return stitchItems([order], items.rows)[0];
        },

        // ── Admin status update ───────────────────────────────────────────
        // Updates ONLY the status columns explicitly supplied (status and/or
        // payment_status) and leaves every other column — subtotal, shipping,
        // total, stock-affecting fields, razorpay ids — untouched. When the new
        // order status is 'delivered', delivered_at is stamped exactly once
        // (first stamp wins via COALESCE) so the 7-day return window is stable;
        // an explicit deliveredAt (validated by the caller) supports backfills.
        // Column names are built from a fixed allow-list in the caller, never
        // from raw input, and every value is passed as a parameterized bind.
        async updateOrderStatus(id, { status, paymentStatus, deliveredAt = null }) {
            const assignments = [];
            const values = [];

            if (status !== undefined) {
                values.push(status);
                assignments.push(`status = $${values.length}`);

                if (status === 'delivered') {
                    // Explicit admin date wins, the existing stamp is preserved,
                    // otherwise the stamp is taken now. The COALESCE chain means
                    // a re-mark never moves the 7-day return window.
                    values.push(deliveredAt);
                    assignments.push(`delivered_at = COALESCE(delivered_at, $${values.length}::timestamptz, NOW())`);
                }
            }

            if (paymentStatus !== undefined) {
                values.push(paymentStatus);
                assignments.push(`payment_status = $${values.length}`);
            }

            // Caller guarantees at least one field, but guard defensively so a
            // stray call can never issue an UPDATE with an empty SET clause.
            if (assignments.length === 0) {
                return this.findByIdAdmin(id);
            }

            assignments.push('updated_at = NOW()');
            values.push(id);
            values.push(currentStoreId());

            const result = await query(
                `UPDATE public.orders
                    SET ${assignments.join(', ')}
                  WHERE id = $${values.length - 1} AND store_id = $${values.length}
                  RETURNING id`,
                values
            );

            // No row updated means the order does not exist.
            if (result.rows.length === 0) return null;

            // Read the row back through the same admin query as the View action
            // so the response is identical to a freshly fetched order.
            return this.findByIdAdmin(id);
        },

        async create(userId, {
            orderNumber, address, billingAddress, contactName, contactPhone, notes,
            customerNote, source, lines, subtotal, shipping, total, discount = 0, tax = 0,
            paymentMethod = null, paymentReference = null, shippingMethod = null,
            status = 'placed', paymentStatus = 'unpaid',
        }) {
            try {
                return await withTransaction(async (client) => {
                    // Atomically reserve stock BEFORE inserting the order. Each
                    // product row is locked FOR UPDATE so two customers buying
                    // the last unit serialise; the UPDATE only succeeds when
                    // stock_quantity is still >= the requested amount, so an
                    // overselling race loses and the thrown error rolls the
                    // whole transaction back (no partial order, no partial
                    // deduction). in_stock is kept in sync: false at zero,
                    // true whenever positive stock remains.
                    for (const line of lines) {
                        const needed = Number(line.quantity) || 0;
                        const locked = await client.query(
                            `SELECT id, name, status, in_stock, stock_quantity, variants FROM public.products WHERE id = $1 AND store_id = $2 FOR UPDATE`,
                            [line.productId, currentStoreId()]
                        );
                        const product = locked.rows[0];

                        if (!product) {
                            throw new AppError(
                                'One of the products in your cart no longer exists',
                                400,
                                'PRODUCT_MISSING'
                            );
                        }
                        if (product.status && product.status !== 'active') {
                            throw new AppError(
                                `"${product.name}" is not available for purchase`,
                                409,
                                'ITEM_UNAVAILABLE'
                            );
                        }

                        let deducted;
                        if (line.variantId) {
                            const variants = Array.isArray(product.variants) ? product.variants : [];
                            const index = variants.findIndex((variant) => String(variant.id) === String(line.variantId));
                            const variant = variants[index];
                            const available = Number(variant?.stockQuantity) || 0;
                            if (!variant || variant.status !== 'active' || available < needed || !product.in_stock) {
                                deducted = { rows: [] };
                            } else {
                                const nextVariants = variants.map((item, variantIndex) =>
                                    variantIndex === index
                                        ? { ...item, stockQuantity: available - needed }
                                        : item
                                );
                                const hasStockedVariant = nextVariants.some(
                                    (item) => item.status === 'active' && Number(item.stockQuantity) > 0
                                );
                                const variantStock = nextVariants
                                    .filter((item) => item.status === 'active')
                                    .reduce((total, item) => total + Number(item.stockQuantity || 0), 0);
                                deducted = await client.query(
                                    `UPDATE public.products
                                        SET variants = $2::jsonb,
                                            stock_quantity = $3,
                                            in_stock = $4,
                                            updated_at = NOW()
                                      WHERE id = $1 AND store_id = $5
                                      RETURNING in_stock`,
                                    [line.productId, JSON.stringify(nextVariants), variantStock, hasStockedVariant, currentStoreId()]
                                );
                            }
                        } else {
                            deducted = await client.query(
                                `UPDATE public.products
                                    SET stock_quantity = stock_quantity - $2,
                                        in_stock = (stock_quantity - $2) > 0,
                                        updated_at = NOW()
                                  WHERE id = $1 AND stock_quantity >= $2 AND in_stock = TRUE AND store_id = $3
                                  RETURNING stock_quantity`,
                                [line.productId, needed, currentStoreId()]
                            );
                        }

                        if (deducted.rows.length === 0) {
                            // Distinguish the two guard failures: the product was
                            // disabled by an admin (in_stock FALSE) or there are
                            // genuinely not enough units. Both roll the whole
                            // transaction back with a clear 409.
                            if (product.in_stock === false) {
                                throw new AppError(
                                    `Sorry, "${product.name}" is currently out of stock`,
                                    409,
                                    'INSUFFICIENT_STOCK'
                                );
                            }

                            const selectedVariant = line.variantId
                                ? (Array.isArray(product.variants) ? product.variants : [])
                                    .find((variant) => String(variant.id) === String(line.variantId))
                                : null;
                            const available = Number(
                                selectedVariant ? selectedVariant.stockQuantity : product.stock_quantity
                            ) || 0;
                            throw new AppError(
                                `Sorry, "${product.name}" has only ${available} unit${available === 1 ? '' : 's'} left`,
                                409,
                                'INSUFFICIENT_STOCK'
                            );
                        }
                    }

                    const inserted = await client.query(
                        `INSERT INTO public.orders
                            (order_number, user_id, status, subtotal, shipping, total,
                             contact_name, contact_phone, shipping_address, notes, source,
                             billing_address, discount, tax, payment_method, payment_reference,
                             shipping_method, customer_note, payment_status, store_id)
                         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20)
                         RETURNING ${ORDER_COLUMNS}`,
                        [
                            orderNumber, userId, status, subtotal, shipping, total,
                            contactName, contactPhone, JSON.stringify(address), notes, source,
                            billingAddress ? JSON.stringify(billingAddress) : null,
                            discount, tax, paymentMethod, paymentReference, shippingMethod,
                            customerNote, paymentStatus, currentStoreId(),
                        ]
                    );

                    const order = inserted.rows[0];

                    for (const line of lines) {
                        await client.query(
                            `INSERT INTO public.order_items
                            (order_id, product_id, product_name, size, quantity, unit_price, line_total, variant_id, variant_snapshot, store_id)
                             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)`,
                            [
                            order.id, line.productId, line.productName, line.size, line.quantity,
                            line.unitPrice, line.lineTotal, line.variantId, JSON.stringify(line.variantSnapshot),
                            currentStoreId(),
                            ]
                        );
                    }

                    // Read the rows back so a freshly created order has exactly the
                    // same shape as one fetched from GET /orders.
                    const savedItems = await client.query(
                        `SELECT ${ITEM_COLUMNS} FROM public.order_items WHERE order_id = $1 AND store_id = $2 ORDER BY id ASC`,
                        [order.id, currentStoreId()]
                    );

                    return stitchItems([order], savedItems.rows)[0];
                });
            } catch (error) {
                logger.error('[CUSTOMER_ORDER_CREATE_ERROR]', { userId, errorMessage: error.message });
                throw error;
            }
        },
    };

    return repository;
}

// Attach each order its line items in one pass instead of querying per order.
function stitchItems(orders, items) {
    const byOrderId = new Map();

    items.forEach((item) => {
        if (!byOrderId.has(item.order_id)) {
            byOrderId.set(item.order_id, []);
        }
        byOrderId.get(item.order_id).push(item);
    });

    return orders.map((order) => ({ ...order, items: byOrderId.get(order.id) || [] }));
}

export { createCustomerOrderRepository };