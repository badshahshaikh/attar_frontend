import ValidationError from '../../core/errors/ValidationError.js';

/**
 * date-range.js — Shared, timezone-aware reporting window resolution.
 *
 * The business operates in India, so every reporting boundary is an
 * Asia/Kolkata (IST, UTC+05:30, no DST) calendar boundary. Instants are
 * handled as UTC `Date` objects; the IST offset is applied only to read /
 * write calendar parts. `from` is inclusive, `to` is exclusive.
 *
 * This module is pure (no DB, no clock reads except the injectable `now`) so
 * the boundary math is unit-testable.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 3660;

const RANGE_KEYS = [
    'today',
    'yesterday',
    'last7',
    'last30',
    'this_month',
    'last_month',
    'this_year',
    'last_year',
];

const GRANULARITIES = ['day', 'week', 'month', 'year'];

function pad2(value) {
    return String(value).padStart(2, '0');
}

/** Read the IST calendar parts of an instant. */
function toIstParts(date) {
    const shifted = new Date(date.getTime() + IST_OFFSET_MS);
    return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth(), // 0-based
        day: shifted.getUTCDate(),
    };
}

/** UTC instant of 00:00:00 IST on the given IST calendar date (month 0-based). */
function istDayStartUtc(year, month, day) {
    return new Date(Date.UTC(year, month, day) - IST_OFFSET_MS);
}

/** UTC instant of 00:00:00 IST on the day containing `date`. */
function startOfIstDay(date) {
    const p = toIstParts(date);
    return istDayStartUtc(p.year, p.month, p.day);
}

function addDays(date, days) {
    return new Date(date.getTime() + days * MS_PER_DAY);
}

function parseIstDate(value, field) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new ValidationError(`${field} must be a date in YYYY-MM-DD format`);
    }
    const [year, month, day] = value.split('-').map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
        throw new ValidationError(`${field} is not a valid calendar date`);
    }
    const parsed = istDayStartUtc(year, month - 1, day);
    const parts = toIstParts(parsed);
    if (parts.year !== year || parts.month !== month - 1 || parts.day !== day) {
        throw new ValidationError(`${field} is not a valid calendar date`);
    }
    return parsed;
}

/**
 * Resolve a reporting window.
 *
 * @param {Object} input
 * @param {string} [input.range]  Preset key (today|yesterday|last7|last30|this_month|last_month|this_year|last_year)
 * @param {string} [input.from]   Custom inclusive IST start date (YYYY-MM-DD)
 * @param {string} [input.to]     Custom exclusive IST end date (YYYY-MM-DD)
 * @param {Date}   [input.now]    Injectable clock (defaults to new Date())
 * @returns {{from:Date,to:Date,previousFrom:Date,previousTo:Date,range:string,tz:string}}
 * @throws {ValidationError} On unknown range, malformed dates, or an inverted window
 */
function resolveRange({ range, from, to, now = new Date() } = {}) {
    const todayStart = startOfIstDay(now);
    const tomorrowStart = addDays(todayStart, 1);
    const todayParts = toIstParts(now);

    let start;
    let end;
    let resolvedRange = range || null;

    if (range) {
        if (!RANGE_KEYS.includes(range)) {
            throw new ValidationError(
                `Invalid range "${range}". Allowed values: ${RANGE_KEYS.join(', ')}`
            );
        }

        switch (range) {
            case 'today':
                start = todayStart;
                end = tomorrowStart;
                break;
            case 'yesterday':
                start = addDays(todayStart, -1);
                end = todayStart;
                break;
            case 'last7':
                start = addDays(todayStart, -6);
                end = tomorrowStart;
                break;
            case 'last30':
                start = addDays(todayStart, -29);
                end = tomorrowStart;
                break;
            case 'this_month':
                start = istDayStartUtc(todayParts.year, todayParts.month, 1);
                end = istDayStartUtc(todayParts.year, todayParts.month + 1, 1);
                break;
            case 'last_month':
                start = istDayStartUtc(todayParts.year, todayParts.month - 1, 1);
                end = istDayStartUtc(todayParts.year, todayParts.month, 1);
                break;
            case 'this_year':
                start = istDayStartUtc(todayParts.year, 0, 1);
                end = istDayStartUtc(todayParts.year + 1, 0, 1);
                break;
            case 'last_year':
                start = istDayStartUtc(todayParts.year - 1, 0, 1);
                end = istDayStartUtc(todayParts.year, 0, 1);
                break;
            default:
                // Unreachable: RANGE_KEYS guard above.
                throw new ValidationError(`Invalid range "${range}"`);
        }
    } else if (from) {
        start = parseIstDate(from, 'from');
        if (!to) {
            throw new ValidationError('to is required when from is supplied');
        }
        end = parseIstDate(to, 'to');
        resolvedRange = 'custom';
    } else {
        throw new ValidationError('Provide a range or a from/to pair');
    }

    if (!(end.getTime() > start.getTime())) {
        throw new ValidationError('to must be after from');
    }

    const span = end.getTime() - start.getTime();
    if (span > MAX_RANGE_DAYS * MS_PER_DAY) {
        throw new ValidationError(`Date range cannot exceed ${MAX_RANGE_DAYS} days`);
    }
    const previousFrom = new Date(start.getTime() - span);
    const previousTo = new Date(start.getTime());

    return {
        from: start,
        to: end,
        previousFrom,
        previousTo,
        range: resolvedRange,
        tz: 'Asia/Kolkata',
    };
}

/** Choose a bucket granularity from the window span when none is supplied. */
function pickGranularity(from, to) {
    const days = (to.getTime() - from.getTime()) / MS_PER_DAY;
    if (days <= 31) return 'day';
    if (days <= 92) return 'week';
    if (days <= 366) return 'month';
    return 'year';
}

export {
    IST_OFFSET_MS,
    MS_PER_DAY,
    MAX_RANGE_DAYS,
    RANGE_KEYS,
    GRANULARITIES,
    toIstParts,
    istDayStartUtc,
    startOfIstDay,
    addDays,
    resolveRange,
    pickGranularity,
    pad2,
};