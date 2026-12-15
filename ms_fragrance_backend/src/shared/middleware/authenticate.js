import jwt from 'jsonwebtoken';
import { config } from '../../config/env.js';

// Tenant claim check (P0-09). With TENANT_MODE off every valid token passes
// (legacy behaviour, byte-identical). With it on:
//   - a token WITH storeId must match the resolved store (req.store);
//   - a legacy token WITHOUT storeId is accepted only for the default
//     store ('ms-fragrance', config.tenant.fallbackStoreId) as a transition
//     rule, never for another store.
function storeClaimAllows(decoded, req, { mode, fallbackStoreId }) {
    if (mode !== 'on') return true;
    const resolvedId = req?.store?.id;
    if (decoded.storeId !== undefined && decoded.storeId !== null) {
        return resolvedId === undefined || Number(decoded.storeId) === Number(resolvedId);
    }
    if (req?.store?.slug) return req.store.slug === 'ms-fragrance';
    return resolvedId === undefined || Number(resolvedId) === Number(fallbackStoreId);
}

function createAuthenticate({
    jwtSecret = config.auth.jwtSecret,
    backendServiceKey = config.auth.backendServiceKey,
    mode = config.tenant.mode,
    fallbackStoreId = config.tenant.fallbackStoreId,
} = {}) {
    return function authenticate(req, res, next) {
        // Support both cookie-based auth (frontend) and Bearer token auth (MCP server, API clients)
        let token = req.cookies?.[config.auth.cookie.name];

        // Fall back to Authorization: Bearer <token> header if no cookie present
        if (!token) {
            const authHeader = req.headers?.authorization;
            if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
                token = authHeader.substring(7).trim();
            }
        }

        if (!token) {
            return res.status(401).json({ success: false, message: 'Authentication required' });
        }
        try {
            const decoded = jwt.verify(token, jwtSecret);
            // Only identity and role are required. `username` is admin-specific and
            // must not be required for customer accounts.
            if (!decoded.id || !decoded.role) throw new Error('Invalid payload');
            if (!storeClaimAllows(decoded, req, { mode, fallbackStoreId })) {
                return res.status(401).json({ success: false, message: 'Invalid or expired authentication' });
            }
            req.user = decoded;
            return next();
        } catch {
            // Fall back to static service-key auth for server-to-server calls
            // (e.g., MCP server calling backend APIs). This is not a JWT; it is a
            // shared secret verified by direct comparison.
            if (backendServiceKey && token === backendServiceKey) {
                // Scoped to the resolved store (P0-09); with TENANT_MODE off the
                // resolver always yields the default store.
                req.user = {
                    id: 'system',
                    role: 'admin',
                    source: 'service_key',
                    storeId: Number(req?.store?.id ?? fallbackStoreId),
                };
                return next();
            }
            return res.status(401).json({ success: false, message: 'Invalid or expired authentication' });
        }
    };
}

const authenticate = createAuthenticate();

async function isActiveCustomer(id) {
    const { query } = await import('../../infrastructure/database/postgres-database.js');
    const result = await query(
        `SELECT status FROM public.users WHERE id = $1 AND role = 'customer'`,
        [id]
    );
    return result.rows[0]?.status === 'active';
}

function createCustomerAuthMiddleware({
    checkActiveCustomer = isActiveCustomer,
    jwtSecret = config.auth.jwtSecret,
    mode = config.tenant.mode,
    fallbackStoreId = config.tenant.fallbackStoreId,
} = {}) {
    /**
     * authenticateCustomer - Guards storefront customer routes.
     *
     * Reads the separate customer cookie so a storefront session can never
     * authenticate an admin request, and vice versa.
     */
    async function authenticateCustomer(req, res, next) {
        const token = req.cookies?.[config.auth.customerCookie.name];
        if (!token) {
            return res.status(401).json({ success: false, message: 'Please sign in to continue' });
        }
        let decoded;
        try {
            decoded = jwt.verify(token, jwtSecret);
            if (!decoded.id || decoded.role !== 'customer') throw new Error('Invalid payload');
            if (!storeClaimAllows(decoded, req, { mode, fallbackStoreId })) throw new Error('Store mismatch');
        } catch {
            return res.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
        }
        try {
            if (!(await checkActiveCustomer(decoded.id))) {
                return res.status(401).json({ success: false, message: 'Your account is inactive.' });
            }
            req.customer = decoded;
            return next();
        } catch {
            return res.status(503).json({ success: false, message: 'Customer status is temporarily unavailable.' });
        }
    }

    /**
     * optionalCustomerAuth - Optional authentication for storefront routes.
     *
     * If a valid customer cookie (or Authorization header) is present, populates
     * req.customer with the decoded customer. If missing or invalid, sets
     * req.customer to null and proceeds without throwing 401 so guest requests can
     * continue.
     */
    async function optionalCustomerAuth(req, res, next) {
        let token = req.cookies?.[config.auth.customerCookie.name];

        if (!token) {
            const authHeader = req.headers?.authorization;
            if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
                token = authHeader.substring(7).trim();
            }
        }

        if (!token) {
            req.customer = null;
            return next();
        }

        try {
            const decoded = jwt.verify(token, jwtSecret);
            if (
                decoded.id &&
                decoded.role === 'customer' &&
                storeClaimAllows(decoded, req, { mode, fallbackStoreId }) &&
                await checkActiveCustomer(decoded.id)
            ) {
                req.customer = decoded;
            } else {
                req.customer = null;
            }
        } catch {
            req.customer = null;
        }
        return next();
    }

    return { authenticateCustomer, optionalCustomerAuth };
}

const customerAuthMiddleware = createCustomerAuthMiddleware();
const authenticateCustomer = customerAuthMiddleware.authenticateCustomer;
const optionalCustomerAuth = customerAuthMiddleware.optionalCustomerAuth;

export {
    authenticate,
    createAuthenticate,
    authenticateCustomer,
    optionalCustomerAuth,
    createCustomerAuthMiddleware,
    storeClaimAllows
};
