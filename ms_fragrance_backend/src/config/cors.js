
import { config, normalizeOrigin, compileCorsOriginPattern } from './env.js';
import AppError from '../core/errors/AppError.js';

function createCorsRejection(normalizedOrigin) {
    const error = new AppError('Origin is not allowed by CORS', 403, 'CORS_ORIGIN_NOT_ALLOWED');
    error.origin = normalizedOrigin;
    return error;
}

function toPatternRegex(pattern) {
    if (pattern instanceof RegExp) return pattern;
    if (pattern && typeof pattern === 'object' && pattern.regex instanceof RegExp) return pattern.regex;
    return compileCorsOriginPattern(pattern);
}

function createCorsOriginHandler({ allowedOrigins = [], allowedOriginPatterns = [] } = {}) {
    const exactOrigins = new Set(allowedOrigins.map(normalizeOrigin).filter(Boolean));
    const patternRegexes = allowedOriginPatterns.map(toPatternRegex);

    return (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalizedOrigin = normalizeOrigin(origin);
        if (exactOrigins.has(normalizedOrigin)) return callback(null, normalizedOrigin);
        if (patternRegexes.some((regex) => regex.test(normalizedOrigin))) {
            return callback(null, normalizedOrigin);
        }
        return callback(createCorsRejection(normalizedOrigin));
    };
}

function createCorsOptions({ allowedOrigins = config.cors.allowedOrigins, allowedOriginPatterns = config.cors.allowedOriginPatterns } = {}) {
    return {
        origin: createCorsOriginHandler({ allowedOrigins, allowedOriginPatterns }),
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        credentials: true,
    };
}

const corsOptions = createCorsOptions();

export { corsOptions, createCorsOptions, createCorsOriginHandler, createCorsRejection };
