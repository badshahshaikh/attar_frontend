/**
 * user.mapper.js — Maps users rows (selected with CUSTOMER_COLUMNS) to the
 * API customer shape.
 *
 * Only whitelisted columns are exposed. password_hash and any other
 * authentication material are never part of the select, so they can never
 * appear in a response.
 */
function toCustomer(row) {
    return {
        id: row.id,
        fullName: row.full_name || '',
        email: row.email || '',
        phone: row.phone || '',
        alternatePhone: row.alternate_phone || '',
        notes: row.customer_notes || '',
        status: row.status || 'active',
        registeredAt: row.created_at,
        updatedAt: row.updated_at || null,
        lastLoginAt: row.last_login_at || null
    };
}

function toCustomerAddress(row) {
    return {
        id: row.id,
        type: row.address_type || null,
        label: row.label || '',
        fullName: row.full_name || '',
        phone: row.phone || '',
        line1: row.line1 || '',
        line2: row.line2 || '',
        city: row.city || '',
        state: row.state || '',
        postalCode: row.postal_code || '',
        country: row.country || 'India'
    };
}

function toCustomerDetails({ customer, addresses, orderSummary, orders }) {
    const mappedAddresses = addresses.map(toCustomerAddress);
    return {
        ...toCustomer(customer),
        billingAddress: mappedAddresses.find((address) => address.type === 'billing') || null,
        shippingAddress: mappedAddresses.find((address) => address.type === 'shipping') || null,
        orderCount: Number(orderSummary.order_count) || 0,
        totalOrderValue: Number(orderSummary.total_order_value) || 0,
        orders
    };
}

function toCustomerOrder(row) {
    return {
        id: row.id,
        orderNumber: row.order_number,
        status: row.status,
        paymentStatus: row.payment_status,
        subtotal: Number(row.subtotal) || 0,
        shipping: Number(row.shipping) || 0,
        total: Number(row.total) || 0,
        createdAt: row.created_at
    };
}

export { toCustomer, toCustomerAddress, toCustomerDetails, toCustomerOrder };