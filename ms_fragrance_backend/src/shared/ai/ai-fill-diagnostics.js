import { logger } from '../logging/logger.js';

// Safe diagnostics for AI Fill failures.
//
// Every failure emits ONE structured line (JSON) so a failing request can be
// correlated with the provider response without exposing secrets or user data.
// Never log: API keys, Authorization headers, full prompts, emails, phone
// numbers. Raw provider text is truncated (first 500 / last 200 characters)
// and redacted; the full raw reply is only logged when AI_FILL_DEBUG=1.

const HEAD_CHARS = 500;
const TAIL_CHARS = 200;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Conservative phone matcher: at least 8 digits with optional separators.
const PHONE_RE = /\+?\d[\d\s().-]{7,}\d/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const SECRET_RE = /\b(?:sk|pk|rk|api|key|token)[-_][A-Za-z0-9_-]{8,}\b/gi;

const CUTOFF_REASONS = new Set([
    'length',
    'max_tokens',
    'max_output_tokens',
    'max_completion_tokens',
    'token_limit',
    'incomplete',
]);

function redact(value) {
    if (value === undefined || value === null) return value;
    return String(value)
        .replace(BEARER_RE, 'Bearer [redacted]')
        .replace(SECRET_RE, '[redacted-key]')
        .replace(EMAIL_RE, '[redacted-email]')
        .replace(PHONE_RE, '[redacted-phone]');
}

function escapeNewlines(text) {
    return String(text)
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n')
        .replace(/\t/g, '\\t');
}

function analyzeRawText(rawText) {
    if (typeof rawText !== 'string') {
        return {
            length: 0,
            firstChars: null,
            lastChars: null,
            startsWithCodeFence: false,
            startsWithJsonBrace: false,
        };
    }

    const trimmed = rawText.trimStart();
    const safeText = redact(rawText);
    const head = safeText.slice(0, HEAD_CHARS);
    const tail = safeText.length > TAIL_CHARS ? safeText.slice(-TAIL_CHARS) : '';

    return {
        length: rawText.length,
        firstChars: escapeNewlines(head),
        lastChars: tail ? escapeNewlines(tail) : '',
        startsWithCodeFence: trimmed.startsWith('```'),
        startsWithJsonBrace: trimmed.startsWith('{'),
    };
}

function parseErrorDetails(error) {
    const message = error && error.message ? String(error.message) : String(error || 'Unknown parse error');
    const positionMatch = message.match(/\bposition\s+(\d+)/i);
    const locationMatch = message.match(/\(line\s+(\d+)\s+column\s+(\d+)\)/i);

    return {
        message: redact(message),
        position: positionMatch ? Number(positionMatch[1]) : null,
        line: locationMatch ? Number(locationMatch[1]) : null,
        column: locationMatch ? Number(locationMatch[2]) : null,
    };
}

function normalizeUsage(usage) {
    if (!usage || typeof usage !== 'object') return { prompt: null, completion: null };
    return {
        prompt: usage.prompt_tokens ?? usage.input_tokens ?? usage.promptTokens ?? usage.prompt ?? null,
        completion: usage.completion_tokens ?? usage.output_tokens ?? usage.completionTokens ?? usage.completion ?? null,
    };
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function matchesType(value, type) {
    if (type === 'string') return typeof value === 'string';
    if (type === 'number' || type === 'integer') return typeof value === 'number';
    if (type === 'boolean') return typeof value === 'boolean';
    if (type === 'array') return Array.isArray(value);
    if (type === 'object') return isPlainObject(value);
    if (type === 'null') return value === null;
    return true;
}

// Diagnostic-only schema check. The current AI Fill feature does not enforce
// the schema after JSON.parse; this helper reports shape problems for logging
// when a parsed value is available without changing the client response.
function collectSchemaIssues(value, schema) {
    if (value === undefined) return [];
    if (!schema || typeof schema !== 'object') return [];
    if (schema.type !== 'object') return [];

    if (!isPlainObject(value)) {
        return [`<root>: expected object, received ${Array.isArray(value) ? 'array' : typeof value}`];
    }

    const issues = [];
    const properties = schema.properties && typeof schema.properties === 'object'
        ? schema.properties
        : {};

    if (Array.isArray(schema.required)) {
        for (const key of schema.required) {
            if (!Object.prototype.hasOwnProperty.call(value, key)) {
                issues.push(`${key}: missing`);
            }
        }
    }

    for (const [key, definition] of Object.entries(properties)) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        if (definition && definition.type && !matchesType(value[key], definition.type)) {
            issues.push(`${key}: expected ${definition.type}`);
        }
    }

    if (schema.additionalProperties === false) {
        for (const key of Object.keys(value)) {
            if (!Object.prototype.hasOwnProperty.call(properties, key)) {
                issues.push(`${key}: unexpected property`);
            }
        }
    }

    return issues;
}

// Full raw text is opt-in. It stays off by default and is only ever emitted
// when AI_FILL_DEBUG is explicitly "1" (production has no implicit default).
function isDebugEnabled(env) {
    if (!env || env.AI_FILL_DEBUG === undefined || env.AI_FILL_DEBUG === null) {
        return false;
    }
    return String(env.AI_FILL_DEBUG).trim() === '1';
}

function createAiFillDiagnostics({
    requestId,
    provider,
    model,
    promptLength,
    inputFields,
    schema,
    env,
} = {}) {
    const startedAt = Date.now();
    const settings = env || process.env;
    const state = {
        requestId: requestId || null,
        provider: provider || 'unknown',
        model: model || 'unknown',
        promptLength: Number.isFinite(promptLength) ? promptLength : null,
        inputFields: Array.isArray(inputFields) ? inputFields : [],
        httpStatus: null,
        finishReason: null,
        usage: { prompt: null, completion: null },
        rawText: null,
        parseAttempts: [],
    };

    function recordProviderResponse({ status, finishReason, usage } = {}) {
        if (status !== undefined && status !== null) {
            state.httpStatus = status;
        }
        if (finishReason) {
            state.finishReason = String(finishReason);
        }
        if (usage) {
            const normalized = normalizeUsage(usage);
            if (normalized.prompt !== null) state.usage.prompt = normalized.prompt;
            if (normalized.completion !== null) state.usage.completion = normalized.completion;
        }
    }

    function recordProviderPayload(payload) {
        if (!payload || typeof payload !== 'object') return;

        const result = payload.result && typeof payload.result === 'object' ? payload.result : null;
        const usage = (result && result.usage) || payload.usage || null;
        if (usage) recordProviderResponse({ usage });

        const choices = (result && Array.isArray(result.choices) && result.choices)
            || (Array.isArray(payload.choices) && payload.choices)
            || [];
        const finishReason =
            (result && (result.finish_reason ?? result.stop_reason))
            ?? (payload.finish_reason ?? payload.stop_reason)
            ?? (choices[0] && choices[0].finish_reason)
            ?? null;
        if (finishReason) state.finishReason = String(finishReason);
    }

    function recordRawOutput(text) {
        state.rawText = typeof text === 'string' ? text : null;
    }

    function recordParseAttempt(stage, error) {
        state.parseAttempts.push({
            stage,
            ...parseErrorDetails(error),
        });
    }

    function buildEntry({ phase, error, parsedValue, parseFailed }) {
        const raw = analyzeRawText(state.rawText);
        const lastAttempt = state.parseAttempts[state.parseAttempts.length - 1] || null;
        const schemaIssues = collectSchemaIssues(parsedValue, schema);
        const finishReason = state.finishReason;
        const outputCutOff = Boolean(
            (finishReason && CUTOFF_REASONS.has(finishReason.toLowerCase()))
            || (finishReason && finishReason.toLowerCase().includes('max'))
        );

        const entry = {
            event: 'AI_FILL_FAILURE',
            requestId: state.requestId,
            phase: phase || null,
            provider: state.provider,
            model: state.model,
            durationMs: Date.now() - startedAt,
            promptLength: state.promptLength,
            inputFields: state.inputFields,
            httpStatus: state.httpStatus,
            finishReason,
            usageTokens: {
                prompt: state.usage.prompt,
                completion: state.usage.completion,
            },
            rawResponseLength: raw.length,
            rawResponseFirst500: raw.firstChars,
            rawResponseLast200: raw.lastChars,
            startsWithCodeFence: raw.startsWithCodeFence,
            startsWithJsonBrace: raw.startsWithJsonBrace,
            jsonParse: parseFailed && lastAttempt
                ? {
                    failed: true,
                    stage: lastAttempt.stage,
                    message: lastAttempt.message,
                    position: lastAttempt.position,
                    line: lastAttempt.line,
                    column: lastAttempt.column,
                }
                : { failed: false },
            parseAttempts: state.parseAttempts,
            schemaValidation: {
                ran: parsedValue !== undefined,
                failed: schemaIssues.length > 0,
                issues: schemaIssues,
            },
            outputCutOff,
            errorCode: error && error.code ? error.code : null,
            errorMessage: error && error.message ? redact(error.message) : null,
        };

        if (isDebugEnabled(settings) && typeof state.rawText === 'string') {
            entry.debugFullRawResponse = redact(state.rawText);
        }

        return entry;
    }

    function emit(entry) {
        // Single line: JSON.stringify escapes newlines inside every string.
        logger.error('[AI_FILL_DIAGNOSTIC]', JSON.stringify(entry));
    }

    function logFailure({ phase, error, parsedValue } = {}) {
        const entry = buildEntry({
            phase,
            error,
            parsedValue,
            parseFailed: true,
        });
        emit(entry);
        return entry;
    }

    // Optional: report schema problems when a parse succeeded. Never throws and
    // never changes what the caller returns.
    function logSchemaIssues({ parsedValue } = {}) {
        const issues = collectSchemaIssues(parsedValue, schema);
        if (issues.length === 0) return null;
        const entry = buildEntry({
            phase: 'schema-validation',
            error: null,
            parsedValue,
            parseFailed: false,
        });
        emit(entry);
        return entry;
    }

    return {
        state,
        recordProviderResponse,
        recordProviderPayload,
        recordRawOutput,
        recordParseAttempt,
        logFailure,
        logSchemaIssues,
    };
}

export {
    createAiFillDiagnostics,
    collectSchemaIssues,
    redact,
    analyzeRawText,
    isDebugEnabled,
};
