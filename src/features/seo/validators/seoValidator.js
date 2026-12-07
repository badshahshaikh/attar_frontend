/**
 * seoValidator.js - Validation utilities for SEO settings (client-side)
 * Mirrors backend validation rules for fast feedback. Backend remains source of truth.
 */

export const SEO_TITLE_MAX = 60;
export const META_DESCRIPTION_MAX = 160;

export const VALID_PAGE_TYPES = ['homepage', 'shop', 'category', 'product'];
export const VALID_ROBOTS = ['index,follow', 'index,nofollow', 'noindex,follow', 'noindex,nofollow'];
export const VALID_TWITTER_CARDS = ['summary', 'summary_large_image', 'app', 'player'];
export const CORE_ROUTES = ['/', '/shop', '/collections', '/about'];

export function isValidRoutePath(value) {
    return typeof value === 'string' && value.trim() !== '' && value.startsWith('/') && !value.includes(' ') && !value.includes('?') && !value.includes('#');
}

export function normalizeRoutePath(value) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed) return '';
    const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return withSlash.toLowerCase();
}

export function isValidOptionalUrl(value) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

export function isValidHttpsUrl(value) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    try {
        const url = new URL(value);
        return url.protocol === 'https:';
    } catch {
        return false;
    }
}

export function isValidStructuredData(value) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
        } catch {
            return false;
        }
    }
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function push(fieldErrors, errors, field, message) {
    if (!fieldErrors[field]) fieldErrors[field] = message;
    errors.push(message);
}

export function validateSeoSettings(settings, { isUpdate = false } = {}) {
    const errors = [];
    const fieldErrors = {};

    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        return { errors: ['Invalid SEO settings: must be an object'], fieldErrors: { _form: 'Invalid SEO settings: must be an object' } };
    }

    if (!isUpdate && !VALID_PAGE_TYPES.includes(settings.page_type)) {
        push(fieldErrors, errors, 'page_type', `Page type is required and must be one of: ${VALID_PAGE_TYPES.join(', ')}`);
    } else if (settings.page_type !== undefined && settings.page_type !== null && settings.page_type !== '' && !VALID_PAGE_TYPES.includes(settings.page_type)) {
        push(fieldErrors, errors, 'page_type', `Invalid page type: ${settings.page_type}`);
    }

    const routePath = settings.route_path ? String(settings.route_path).trim() : '';
    if (!isUpdate && !isValidRoutePath(routePath)) {
        push(fieldErrors, errors, 'route_path', 'Route path is required and must start with "/" (no spaces or query string)');
    } else if (settings.route_path !== undefined && settings.route_path !== null && settings.route_path !== '' && !isValidRoutePath(routePath)) {
        push(fieldErrors, errors, 'route_path', 'Route path must start with "/" and contain no spaces or query string');
    } else if (routePath && routePath !== routePath.toLowerCase()) {
        push(fieldErrors, errors, 'route_path', 'Route path must be lowercase');
    }

    if (settings.page_type === 'product') {
        const pid = settings.product_id;
        if (pid === undefined || pid === null || pid === '' || !Number.isInteger(Number(pid))) {
            push(fieldErrors, errors, 'product_id', 'Select a product for a product SEO page');
        }
    }

    const seoTitle = settings.seo_title ? String(settings.seo_title).trim() : '';
    if (seoTitle.length > SEO_TITLE_MAX) {
        push(fieldErrors, errors, 'seo_title', `SEO title is too long (${seoTitle.length} chars); recommended max ${SEO_TITLE_MAX}`);
    }

    const metaDesc = settings.meta_description ? String(settings.meta_description).trim() : '';
    if (metaDesc.length > META_DESCRIPTION_MAX) {
        push(fieldErrors, errors, 'meta_description', `Meta description is too long (${metaDesc.length} chars); recommended max ${META_DESCRIPTION_MAX}`);
    }

    const canonical = settings.canonical_url ? String(settings.canonical_url).trim() : '';
    if (canonical && !isValidHttpsUrl(canonical)) {
        push(fieldErrors, errors, 'canonical_url', 'Canonical URL must be a valid absolute https URL');
    }

    const robots = settings.robots ? String(settings.robots).trim() : 'index,follow';
    if (!VALID_ROBOTS.includes(robots)) {
        push(fieldErrors, errors, 'robots', `Invalid robots directive: ${robots}`);
    }

    const twitterCard = settings.twitter_card ? String(settings.twitter_card).trim() : 'summary_large_image';
    if (twitterCard && !VALID_TWITTER_CARDS.includes(twitterCard)) {
        push(fieldErrors, errors, 'twitter_card', `Invalid twitter_card: ${twitterCard}`);
    }

    const ogImage = settings.og_image ? String(settings.og_image).trim() : '';
    if (ogImage && !isValidHttpsUrl(ogImage)) {
        push(fieldErrors, errors, 'og_image', 'OG image must be a valid absolute https URL');
    }

    const twitterImage = settings.twitter_image ? String(settings.twitter_image).trim() : '';
    if (twitterImage && !isValidHttpsUrl(twitterImage)) {
        push(fieldErrors, errors, 'twitter_image', 'Twitter image must be a valid absolute https URL');
    }

    if (!isValidStructuredData(settings.structured_data)) {
        push(fieldErrors, errors, 'structured_data', 'structured_data must be a valid JSON object');
    }

    if (settings.product_id !== undefined && settings.product_id !== null && settings.product_id !== '') {
        const n = Number(settings.product_id);
        if (!Number.isInteger(n)) {
            push(fieldErrors, errors, 'product_id', 'Product must be a valid selection');
        }
    }

    // Backward-compatible: return array-like with fieldErrors attached (non-enumerable for test equality)
    Object.defineProperty(errors, 'fieldErrors', { value: fieldErrors, enumerable: false, configurable: true });
    return errors;
}
