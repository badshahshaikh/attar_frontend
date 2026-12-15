import express from 'express';
import path from 'node:path';
import cookieParser from 'cookie-parser';

import { config } from './config/env.js';
import { createTenantCorsMiddleware } from './config/cors.js';
import { errorHandler } from './shared/errors/error-handler.js';
import { retryAfterForUnavailable } from './shared/middleware/retry-after.js';
import { createContainer } from './composition/container.js';
import { createCustomerContainer } from './modules/customer/customer.container.js';
import { createPaymentWebhookRouter } from './modules/customer/payment-webhook.router.js';
import { checkDatabaseConnection } from './shared/database/index.js';
import resolveTenant from './shared/middleware/resolve-tenant.js';

const app = express();
if (process.env.VERCEL || process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
const { productRouter, catalogRouter, authRouter, settingsRouter, seoRouter, customerRouter, usersRouter, ordersRouter, returnsRouter, analyticsRouter } = createContainer();
const uploadDir = config.uploads.directory;

// Webhook router needs the raw body before express.json() strips it.
const customerContainer = createCustomerContainer();
const paymentWebhook = createPaymentWebhookRouter(customerContainer.customerService, config.razorpay.webhookSecret);

// Tenant resolution first (P0-03): attaches req.store + ALS context before
// CORS/cookies. With TENANT_MODE=off this always resolves to store 1.
// Webhook/health paths are exempt inside the middleware (fallback store).
app.use(resolveTenant);
// Dynamic CORS (P0-09): static allowlist always; verified store domains
// added for the resolved store only when TENANT_MODE=on.
app.use(createTenantCorsMiddleware());
app.use(cookieParser());
app.use(retryAfterForUnavailable);

// Raw-body webhook route (must come before express.json).
app.use('/api/webhooks', paymentWebhook);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/uploads', express.static(uploadDir));

app.use('/api/products', productRouter);
app.use('/api/catalog', catalogRouter);
app.use('/api/auth', authRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/seo', seoRouter);
app.use('/api/customer', customerRouter);
app.use('/api/users', usersRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/returns', returnsRouter);
app.use('/api/analytics', analyticsRouter);

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        environment: config.environment,
        database: 'postgresql',
        timestamp: new Date().toISOString(),
    });
});

app.get('/api/health/db', async (req, res) => {
    try {
        const result = await checkDatabaseConnection();
        res.json(result);
    } catch (error) {
        res.status(503).json({
            connected: false,
            error: error.isOperational ? error.message : 'Database unavailable',
        });
    }
});

app.use(errorHandler);

export default app;
