import { API_URL } from '../config/api';

async function parseResponse(response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(data.error || data.message || 'The request could not be completed.');
        error.status = response.status;
        throw error;
    }
    return data;
}

/**
 * Fetch registered customers for the admin panel (paginated, searchable).
 * Mirrors the fetchProducts admin pattern.
 */
export async function fetchCustomers({
    page = 1,
    limit = 10,
    search = '',
    status = '',
    sortBy = 'createdAt',
    sortDirection = 'desc'
} = {}) {
    const params = new URLSearchParams();

    params.set('page', page);
    params.set('limit', limit);

    if (search) {
        params.set('search', search);
    }
    if (status) params.set('status', status);
    params.set('sortBy', sortBy);
    params.set('sortDirection', sortDirection);

    const response = await fetch(`${API_URL}/api/users?${params.toString()}`, {
        credentials: 'include',
    });

    return parseResponse(response);
}

export async function fetchCustomer(id) {
    const response = await fetch(`${API_URL}/api/users/${encodeURIComponent(id)}`, {
        credentials: 'include',
    });
    return parseResponse(response);
}

export async function fetchCustomerOrders(id, { page = 1, limit = 10 } = {}) {
    const params = new URLSearchParams({ page, limit });
    const response = await fetch(`${API_URL}/api/users/${encodeURIComponent(id)}/orders?${params}`, {
        credentials: 'include',
    });
    return parseResponse(response);
}

/**
 * Create a new customer (admin only).
 */
export async function createCustomer(payload) {
    const response = await fetch(`${API_URL}/api/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
    });

    return parseResponse(response);
}

export async function updateCustomer(id, payload) {
    const response = await fetch(`${API_URL}/api/users/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
    });

    return parseResponse(response);
}
