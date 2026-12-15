import { normalizePhone } from '../../shared/phone.js';
import { config } from '../../config/env.js';
import { getCurrentStoreId } from '../../shared/database/tenant-context.js';

const CUSTOMER_COLUMNS = 'id, email, full_name, phone, alternate_phone, customer_notes, status, role, created_at, updated_at, last_login_at';
const CUSTOMER_DETAIL_COLUMNS = 'u.id, u.email, u.full_name, u.phone, u.alternate_phone, u.customer_notes, u.status, u.role, u.created_at, u.updated_at, u.last_login_at';
const CUSTOMER_ADDRESS_COLUMNS = 'id, address_type, label, full_name, phone, line1, line2, city, state, postal_code, country';

// Tenant scope (P0-06): current store from the ALS context set by
// resolve-tenant (P0-03); outside a request falls back to store 1. Email/
// phone/username uniques stay global until migration 012 (P0-11), so the
// same value in two stores still collides there — predicates here already
// prevent cross-store reads/writes/claims.
const currentStoreId = () => getCurrentStoreId() ?? config.tenant.fallbackStoreId;

function createUserRepository({ query, withTransaction }) {
    const inTransaction = withTransaction || ((callback) => callback({ query }));

    async function saveManagementAddress(client, userId, type, label, address, fullName, phone) {
        const values = [
            address.fullName || fullName,
            address.phone || phone,
            address.line1,
            address.line2 || null,
            address.city,
            address.state,
            address.postalCode,
            address.country || 'India'
        ];

        // True upsert on (user_id, address_type): the existing row keeps its id
        // and created_at, only updated_at moves. The partial unique index
        // `addresses_one_admin_type` (migrations/002_customer_management.sql) is
        // the conflict target (gains store_id in migration 012, P0-11).
        await client.query(
            `INSERT INTO public.addresses
                (user_id, address_type, label, full_name, phone, line1, line2, city, state, postal_code, country, store_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT (user_id, address_type) WHERE address_type IS NOT NULL
             DO UPDATE SET
                label = EXCLUDED.label,
                full_name = EXCLUDED.full_name,
                phone = EXCLUDED.phone,
                line1 = EXCLUDED.line1,
                line2 = EXCLUDED.line2,
                city = EXCLUDED.city,
                state = EXCLUDED.state,
                postal_code = EXCLUDED.postal_code,
                country = EXCLUDED.country,
                updated_at = NOW()`,
            [userId, type, label, ...values, currentStoreId()]
        );
    }

    async function updateManagementAddress(client, userId, type, label, address, fullName, phone) {
        if (address) {
            await saveManagementAddress(client, userId, type, label, address, fullName, phone);
        } else {
            await client.query(
                `DELETE FROM public.addresses
                 WHERE user_id = $1 AND address_type = $2 AND store_id = $3`,
                [userId, type, currentStoreId()]
            );
        }
    }

    return {
        async findByUsernameOrEmail(username) {
            const result = await query('SELECT * FROM users WHERE (username = $1 OR email = $1) AND store_id = $2', [username, currentStoreId()]);
            return result.rows[0] || null;
        },

        async findByEmail(email) {
            const result = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1) AND store_id = $2', [email, currentStoreId()]);
            return result.rows[0] || null;
        },

        async findByPhone(phone) {
            const normalized = normalizePhone(phone);
            if (!normalized) return null;

            // Compare the last 10 digits so formatted/country-code variants are
            // treated as the same number. Customer-only to match the partial
            // unique index used by migrations/006_customer_phone_unique.sql.
            const result = await query(
                `SELECT * FROM public.users
                 WHERE role = 'customer'
                   AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $1
                   AND store_id = $2
                 ORDER BY id ASC
                 LIMIT 1`,
                [normalized, currentStoreId()]
            );
            return result.rows[0] || null;
        },

        // role is hard-coded: it is never read from request input.
        async createCustomer(payload) {
            return inTransaction(async (client) => {
                const result = await client.query(
                    `INSERT INTO public.users
                        (email, password_hash, role, full_name, phone, alternate_phone, customer_notes, status, store_id)
                     VALUES ($1, $2, 'customer', $3, $4, $5, $6, $7, $8)
                     RETURNING ${CUSTOMER_COLUMNS}`,
                    [
                        payload.email || null,
                        payload.passwordHash,
                        payload.fullName,
                        payload.phone,
                        payload.alternatePhone || null,
                        payload.notes || null,
                        payload.status || 'active',
                        currentStoreId()
                    ]
                );
                const customer = result.rows[0];
                if (Object.hasOwn(payload, 'billingAddress')) {
                    await updateManagementAddress(client, customer.id, 'billing', 'Billing', payload.billingAddress, payload.fullName, payload.phone);
                }
                if (Object.hasOwn(payload, 'shippingAddress')) {
                    await updateManagementAddress(client, customer.id, 'shipping', 'Shipping', payload.shippingAddress, payload.fullName, payload.phone);
                }
                return customer;
            });
        },

        async updateCustomer(id, payload) {
            return inTransaction(async (client) => {
                const result = await client.query(
                    `UPDATE public.users
                     SET full_name = $1, email = $2, phone = $3, alternate_phone = $4,
                         customer_notes = $5, status = $6, updated_at = NOW()
                     WHERE id = $7 AND role = 'customer' AND store_id = $8
                     RETURNING ${CUSTOMER_COLUMNS}`,
                    [
                        payload.fullName,
                        payload.email || null,
                        payload.phone,
                        payload.alternatePhone || null,
                        payload.notes || null,
                        payload.status,
                        id,
                        currentStoreId()
                    ]
                );
                const customer = result.rows[0];
                if (!customer) return null;
                // Only touch an address when the caller sent that key. An
                // omitted address keeps the stored row; an explicit null/empty
                // address clears it.
                if (Object.hasOwn(payload, 'billingAddress')) {
                    await updateManagementAddress(client, id, 'billing', 'Billing', payload.billingAddress, payload.fullName, payload.phone);
                }
                if (Object.hasOwn(payload, 'shippingAddress')) {
                    await updateManagementAddress(client, id, 'shipping', 'Shipping', payload.shippingAddress, payload.fullName, payload.phone);
                }
                return customer;
            });
        },

        async findCustomerDetailsById(id) {
            // The summary uses the same "qualifying order" rule as analytics:
            // payment_status = 'paid' AND status <> 'cancelled'. That keeps the
            // customer total consistent with dashboard revenue instead of
            // counting cancelled/unpaid orders. The history list below still
            // shows every order (operational view).
            const result = await query(
                `SELECT ${CUSTOMER_DETAIL_COLUMNS},
                        COUNT(o.id) FILTER (
                            WHERE o.payment_status = 'paid' AND o.status <> 'cancelled'
                        )::int AS order_count,
                        COALESCE(SUM(o.total) FILTER (
                            WHERE o.payment_status = 'paid' AND o.status <> 'cancelled'
                        ), 0)::numeric AS total_order_value
                 FROM public.users u
                 LEFT JOIN public.orders o ON o.user_id = u.id AND o.store_id = u.store_id
                 WHERE u.id = $1 AND u.role = 'customer' AND u.store_id = $2
                 GROUP BY u.id`,
                [id, currentStoreId()]
            );
            const row = result.rows[0];
            if (!row) return null;

            const addresses = await query(
                `SELECT ${CUSTOMER_ADDRESS_COLUMNS} FROM public.addresses
                 WHERE user_id = $1 AND store_id = $2 ORDER BY created_at DESC, id DESC`,
                [id, currentStoreId()]
            );
            const orders = await this.findCustomerOrders(id, { page: 1, limit: 10 });
            return {
                customer: row,
                addresses: addresses.rows,
                orderSummary: {
                    order_count: row.order_count,
                    total_order_value: row.total_order_value
                },
                orders: orders.rows
            };
        },

        async findCustomerOrders(id, { page = 1, limit = 50 } = {}) {
            const countResult = await query(
                `SELECT COUNT(*)::int AS total, COALESCE(SUM(total), 0)::numeric AS total_order_value
                 FROM public.orders WHERE user_id = $1 AND store_id = $2`,
                [id, currentStoreId()]
            );
            const result = await query(
                `SELECT id, order_number, status, payment_status, subtotal, shipping, total, created_at
                 FROM public.orders WHERE user_id = $1 AND store_id = $2
                 ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
                [id, currentStoreId(), limit, (page - 1) * limit]
            );
            return { rows: result.rows, ...countResult.rows[0] };
        },

        async findCustomerById(id) {
            const result = await query(
                `SELECT ${CUSTOMER_COLUMNS} FROM users WHERE id = $1 AND role = 'customer' AND store_id = $2`,
                [id, currentStoreId()]
            );
            return result.rows[0] || null;
        },

        // Password material is fetched separately so it can never leak into a
        // profile response by accident.
        async findCustomerCredentialsById(id) {
            const result = await query(
                `SELECT id, email, password_hash FROM users WHERE id = $1 AND role = 'customer' AND store_id = $2`,
                [id, currentStoreId()]
            );
            return result.rows[0] || null;
        },

        async updateCustomerProfile(id, { fullName, phone }) {
            const result = await query(
                `UPDATE users
                 SET full_name = $1, phone = $2, updated_at = NOW()
                 WHERE id = $3 AND role = 'customer' AND store_id = $4
                 RETURNING ${CUSTOMER_COLUMNS}`,
                [fullName, phone, id, currentStoreId()]
            );
            return result.rows[0] || null;
        },

        async updatePasswordHash(id, passwordHash) {
            const result = await query(
                `UPDATE users SET password_hash = $1, updated_at = NOW()
                 WHERE id = $2 AND role = 'customer' AND store_id = $3 RETURNING id`,
                [passwordHash, id, currentStoreId()]
            );
            return result.rows[0] || null;
        },

        async touchLastLogin(id) {
            await query('UPDATE users SET last_login_at = NOW() WHERE id = $1 AND store_id = $2', [id, currentStoreId()]);
        },

        // Admin listing: paginated search across name/email/phone.
        // Selects only CUSTOMER_COLUMNS so password material can never leak.
        async findAllCustomers({ search = '', status = '', sortBy = 'createdAt', sortDirection = 'desc', page = 1, limit = 50 } = {}) {
            const values = [currentStoreId()];
            const conditions = [`role = 'customer'`, 'store_id = $1'];

            const term = String(search || '').trim();
            if (term) {
                values.push(`%${term}%`);
                const searchIndex = values.length;
                const digits = term.replace(/\D/g, '');
                if (digits) {
                    const national = normalizePhone(term);
                    values.push(`%${digits}%`, `%${national}%`);
                    conditions.push(`(full_name ILIKE $${searchIndex} OR email ILIKE $${searchIndex} OR phone ILIKE $${searchIndex}
                        OR RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) ILIKE $${searchIndex + 1}
                        OR RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) ILIKE $${searchIndex + 2})`);
                } else {
                    conditions.push(`(full_name ILIKE $${searchIndex} OR email ILIKE $${searchIndex} OR phone ILIKE $${searchIndex})`);
                }
            }
            if (status) {
                values.push(status);
                conditions.push(`status = $${values.length}`);
            }

            const where = `WHERE ${conditions.join(' AND ')}`;
            const sortColumn = sortBy === 'name' ? 'full_name' : 'created_at';
            const direction = sortDirection === 'asc' ? 'ASC' : 'DESC';

            const countResult = await query(
                `SELECT COUNT(*)::int AS total FROM users ${where}`,
                values
            );

            const limitIndex = values.length + 1;
            const offsetIndex = values.length + 2;

            const result = await query(
                `SELECT ${CUSTOMER_COLUMNS}
                 FROM users
                 ${where}
                 ORDER BY ${sortColumn} ${direction} NULLS LAST, id DESC
                 LIMIT $${limitIndex}
                 OFFSET $${offsetIndex}`,
                [...values, limit, (page - 1) * limit]
            );

            return {
                rows: result.rows,
                total: countResult.rows[0].total
            };
        },
    };
}

export { createUserRepository };
