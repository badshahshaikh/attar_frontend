const CUSTOMER_COLUMNS = 'id, email, full_name, phone, alternate_phone, customer_notes, status, role, created_at, updated_at, last_login_at';
const CUSTOMER_DETAIL_COLUMNS = 'u.id, u.email, u.full_name, u.phone, u.alternate_phone, u.customer_notes, u.status, u.role, u.created_at, u.updated_at, u.last_login_at';
const CUSTOMER_ADDRESS_COLUMNS = 'id, address_type, label, full_name, phone, line1, line2, city, state, postal_code, country';

function createUserRepository({ query, withTransaction }) {
    const inTransaction = withTransaction || ((callback) => callback({ query }));

    async function saveManagementAddress(client, userId, type, label, address, fullName, phone) {
        const existing = await client.query(
            `SELECT id FROM public.addresses
             WHERE user_id = $1 AND address_type = $2
             ORDER BY id ASC LIMIT 1`,
            [userId, type]
        );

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

        if (existing.rows[0]) {
            await client.query(
                `UPDATE public.addresses
                 SET full_name = $1, phone = $2, line1 = $3, line2 = $4, city = $5,
                     state = $6, postal_code = $7, country = $8, updated_at = NOW()
                 WHERE user_id = $9 AND id = $10`,
                [...values, userId, existing.rows[0].id]
            );
            return;
        }

        await client.query(
            `INSERT INTO public.addresses
                (user_id, address_type, label, full_name, phone, line1, line2, city, state, postal_code, country)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [userId, type, label, ...values]
        );
    }

    async function updateManagementAddress(client, userId, type, label, address, fullName, phone) {
        if (address) {
            await saveManagementAddress(client, userId, type, label, address, fullName, phone);
        } else {
            await client.query(
                `DELETE FROM public.addresses
                 WHERE user_id = $1 AND address_type = $2`,
                [userId, type]
            );
        }
    }

    return {
        async findByUsernameOrEmail(username) {
            const result = await query('SELECT * FROM users WHERE username = $1 OR email = $1', [username]);
            return result.rows[0] || null;
        },

        async findByEmail(email) {
            const result = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [email]);
            return result.rows[0] || null;
        },

        async findByPhone(phone) {
            const digits = String(phone || '').replace(/\D/g, '');
            const national = digits.length === 12 && digits.startsWith('91')
                ? digits.slice(2)
                : digits;
            const result = await query(
                `SELECT * FROM public.users
                 WHERE regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') IN ($1, '91' || $1)`,
                [national]
            );
            return result.rows[0] || null;
        },

        // role is hard-coded: it is never read from request input.
        async createCustomer(payload) {
            return inTransaction(async (client) => {
                const result = await client.query(
                    `INSERT INTO public.users
                        (email, password_hash, role, full_name, phone, alternate_phone, customer_notes, status)
                     VALUES ($1, $2, 'customer', $3, $4, $5, $6, $7)
                     RETURNING ${CUSTOMER_COLUMNS}`,
                    [
                        payload.email || null,
                        payload.passwordHash,
                        payload.fullName,
                        payload.phone,
                        payload.alternatePhone || null,
                        payload.notes || null,
                        payload.status || 'active'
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
                     WHERE id = $7 AND role = 'customer'
                     RETURNING ${CUSTOMER_COLUMNS}`,
                    [
                        payload.fullName,
                        payload.email || null,
                        payload.phone,
                        payload.alternatePhone || null,
                        payload.notes || null,
                        payload.status,
                        id
                    ]
                );
                const customer = result.rows[0];
                if (!customer) return null;
                await updateManagementAddress(client, id, 'billing', 'Billing', payload.billingAddress, payload.fullName, payload.phone);
                await updateManagementAddress(client, id, 'shipping', 'Shipping', payload.shippingAddress, payload.fullName, payload.phone);
                return customer;
            });
        },

        async findCustomerDetailsById(id) {
            const result = await query(
                `SELECT ${CUSTOMER_DETAIL_COLUMNS}, COUNT(o.id)::int AS order_count,
                        COALESCE(SUM(o.total), 0)::numeric AS total_order_value
                 FROM public.users u
                 LEFT JOIN public.orders o ON o.user_id = u.id
                 WHERE u.id = $1 AND u.role = 'customer'
                 GROUP BY u.id`,
                [id]
            );
            const row = result.rows[0];
            if (!row) return null;

            const addresses = await query(
                `SELECT ${CUSTOMER_ADDRESS_COLUMNS} FROM public.addresses
                 WHERE user_id = $1 ORDER BY created_at DESC, id DESC`,
                [id]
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
                 FROM public.orders WHERE user_id = $1`,
                [id]
            );
            const result = await query(
                `SELECT id, order_number, status, payment_status, subtotal, shipping, total, created_at
                 FROM public.orders WHERE user_id = $1
                 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
                [id, limit, (page - 1) * limit]
            );
            return { rows: result.rows, ...countResult.rows[0] };
        },

        async findCustomerById(id) {
            const result = await query(
                `SELECT ${CUSTOMER_COLUMNS} FROM users WHERE id = $1 AND role = 'customer'`,
                [id]
            );
            return result.rows[0] || null;
        },

        // Password material is fetched separately so it can never leak into a
        // profile response by accident.
        async findCustomerCredentialsById(id) {
            const result = await query(
                `SELECT id, email, password_hash FROM users WHERE id = $1 AND role = 'customer'`,
                [id]
            );
            return result.rows[0] || null;
        },

        async updateCustomerProfile(id, { fullName, phone }) {
            const result = await query(
                `UPDATE users
                 SET full_name = $1, phone = $2, updated_at = NOW()
                 WHERE id = $3 AND role = 'customer'
                 RETURNING ${CUSTOMER_COLUMNS}`,
                [fullName, phone, id]
            );
            return result.rows[0] || null;
        },

        async updatePasswordHash(id, passwordHash) {
            const result = await query(
                `UPDATE users SET password_hash = $1, updated_at = NOW()
                 WHERE id = $2 AND role = 'customer' RETURNING id`,
                [passwordHash, id]
            );
            return result.rows[0] || null;
        },

        async touchLastLogin(id) {
            await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [id]);
        },

        // Admin listing: paginated search across name/email/phone.
        // Selects only CUSTOMER_COLUMNS so password material can never leak.
        async findAllCustomers({ search = '', status = '', sortBy = 'createdAt', sortDirection = 'desc', page = 1, limit = 50 } = {}) {
            const values = [];
            const conditions = [`role = 'customer'`];

            const term = String(search || '').trim();
            if (term) {
                values.push(`%${term}%`);
                const digits = term.replace(/\D/g, '');
                if (digits) {
                    const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
                    values.push(`%${digits}%`, `%${national}%`);
                    conditions.push(`(full_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1
                        OR regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') ILIKE $2
                        OR regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') ILIKE $3)`);
                } else {
                    conditions.push('(full_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1)');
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