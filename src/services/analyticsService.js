/**
 * analyticsService.js — API client for the admin analytics endpoints.
 * Mirrors the other admin services: API_URL base, credentials:'include' for the
 * admin JWT cookie, JSON error parsing, and AbortSignal pass-through so widgets
 * can cancel stale requests.
 */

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

async function get(path, params = {}, signal) {
    const query = new URLSearchParams(params).toString();
    const response = await fetch(`${API_URL}${path}${query ? `?${query}` : ''}`, {
        credentials: 'include',
        signal,
    });
    return parseResponse(response);
}

export function fetchSummary(params, signal) {
    return get('/api/analytics/summary', params, signal);
}

export function fetchRevenue(params, signal) {
    return get('/api/analytics/revenue', params, signal);
}

export function fetchOrderStatus(params, signal) {
    return get('/api/analytics/orders/status', params, signal);
}

export function fetchCustomers(params, signal) {
    return get('/api/analytics/customers', params, signal);
}

export function fetchProducts(params, signal) {
    return get('/api/analytics/products', params, signal);
}

export function fetchRefunds(params, signal) {
    return get('/api/analytics/refunds', params, signal);
}