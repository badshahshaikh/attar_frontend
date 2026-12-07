import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveRange, pickGranularity } from '../../../src/modules/analytics/date-range.js';

// A fixed clock: 2026-11-29T15:40:37Z is 2026-11-29 21:10 IST.
const NOW = new Date('2026-11-29T15:40:37.000Z');

function iso(date) {
    return date.toISOString();
}

// ── IST day boundaries ───────────────────────────────────────────────────
test('today resolves to the IST calendar day (UTC 18:30 previous day)', () => {
    const w = resolveRange({ range: 'today', now: NOW });
    assert.equal(iso(w.from), '2026-11-28T18:30:00.000Z');
    assert.equal(iso(w.to), '2026-11-29T18:30:00.000Z');
    assert.equal(w.tz, 'Asia/Kolkata');
});

test('yesterday is the day before today', () => {
    const w = resolveRange({ range: 'yesterday', now: NOW });
    assert.equal(iso(w.from), '2026-11-27T18:30:00.000Z');
    assert.equal(iso(w.to), '2026-11-28T18:30:00.000Z');
});

test('last7 includes today and the six prior IST days', () => {
    const w = resolveRange({ range: 'last7', now: NOW });
    assert.equal(iso(w.from), '2026-11-22T18:30:00.000Z');
    assert.equal(iso(w.to), '2026-11-29T18:30:00.000Z');
});

test('last30 spans 30 IST days including today', () => {
    const w = resolveRange({ range: 'last30', now: NOW });
    assert.equal(iso(w.from), '2026-10-30T18:30:00.000Z');
    assert.equal(iso(w.to), '2026-11-29T18:30:00.000Z');
});

test('this_month is the current IST calendar month', () => {
    const w = resolveRange({ range: 'this_month', now: NOW });
    assert.equal(iso(w.from), '2026-10-31T18:30:00.000Z'); // 1 Nov IST
    assert.equal(iso(w.to), '2026-11-30T18:30:00.000Z'); // 1 Dec IST
});

test('last_month is the previous IST calendar month', () => {
    const w = resolveRange({ range: 'last_month', now: NOW });
    assert.equal(iso(w.from), '2026-09-30T18:30:00.000Z'); // 1 Oct IST
    assert.equal(iso(w.to), '2026-10-31T18:30:00.000Z'); // 1 Nov IST
});

test('this_year is the current IST calendar year', () => {
    const w = resolveRange({ range: 'this_year', now: NOW });
    assert.equal(iso(w.from), '2025-12-31T18:30:00.000Z'); // 1 Jan 2026 IST
    assert.equal(iso(w.to), '2026-12-31T18:30:00.000Z'); // 1 Jan 2027 IST
});

test('last_year is the previous IST calendar year', () => {
    const w = resolveRange({ range: 'last_year', now: NOW });
    assert.equal(iso(w.from), '2024-12-31T18:30:00.000Z'); // 1 Jan 2025 IST
    assert.equal(iso(w.to), '2025-12-31T18:30:00.000Z'); // 1 Jan 2026 IST
});

// ── Custom range ─────────────────────────────────────────────────────────
test('custom from/to resolves to IST-midnight boundaries (to exclusive)', () => {
    const w = resolveRange({ from: '2026-11-01', to: '2026-11-08', now: NOW });
    assert.equal(iso(w.from), '2026-10-31T18:30:00.000Z');
    assert.equal(iso(w.to), '2026-11-07T18:30:00.000Z');
    assert.equal(w.range, 'custom');
});

// ── Previous window ──────────────────────────────────────────────────────
test('previous window is the equal-length span immediately before', () => {
    const w = resolveRange({ range: 'last7', now: NOW });
    assert.equal(iso(w.previousFrom), '2026-11-15T18:30:00.000Z');
    assert.equal(iso(w.previousTo), '2026-11-22T18:30:00.000Z');
    const span = w.to - w.from;
    assert.equal(w.to - w.from, w.previousTo - w.previousFrom, 'previous window has equal length');
    assert.equal(iso(w.previousTo), iso(w.from), 'previous window ends where current begins');
    assert.ok(span > 0);
});

// ── Invalid input ────────────────────────────────────────────────────────
test('unknown range key is rejected', () => {
    assert.throws(() => resolveRange({ range: 'bogus', now: NOW }), /Invalid range/);
});

test('from without to is rejected', () => {
    assert.throws(() => resolveRange({ from: '2026-11-01', now: NOW }), /to is required/);
});

test('inverted custom range is rejected', () => {
    assert.throws(
        () => resolveRange({ from: '2026-11-08', to: '2026-11-01', now: NOW }),
        /to must be after from/
    );
});

test('malformed date is rejected', () => {
    assert.throws(() => resolveRange({ from: '2026/11/01', to: '2026-11-08', now: NOW }), /YYYY-MM-DD/);
});

test('impossible calendar dates are rejected', () => {
    assert.throws(() => resolveRange({ from: '2026-02-31', to: '2026-03-08', now: NOW }), /valid calendar date/);
});

test('custom windows are capped to prevent unbounded daily aggregation', () => {
    assert.throws(
        () => resolveRange({ from: '2010-01-01', to: '2022-01-01', now: NOW }),
        /cannot exceed 3660 days/
    );
});

test('missing range and from/to is rejected', () => {
    assert.throws(() => resolveRange({ now: NOW }), /Provide a range/);
});

// ── Granularity auto-pick ────────────────────────────────────────────────
test('pickGranularity chooses day/week/month/year by span', () => {
    const day = 24 * 60 * 60 * 1000;
    const base = new Date('2026-11-01T00:00:00.000Z');
    assert.equal(pickGranularity(base, new Date(base.getTime() + 30 * day)), 'day');
    assert.equal(pickGranularity(base, new Date(base.getTime() + 60 * day)), 'week');
    assert.equal(pickGranularity(base, new Date(base.getTime() + 200 * day)), 'month');
    assert.equal(pickGranularity(base, new Date(base.getTime() + 500 * day)), 'year');
});