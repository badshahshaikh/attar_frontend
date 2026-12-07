import React from 'react';
import { Inbox } from 'lucide-react';
import { friendlyAnalyticsError } from './analyticsMappers';

/**
 * DashboardCard — Shared card shell: title, one-line subtitle, and body.
 * Reuses the warm admin card styling from the summary cards.
 */
export default function DashboardCard({ title, subtitle, action, children, className = '' }) {
    return (
        <section className={`dash-card ${className}`.trim()}>
            <header className="dash-card__head">
                <div className="dash-card__head-row">
                    <div className="dash-card__head-copy">
                        <h3 className="dash-card__title">{title}</h3>
                        {subtitle ? <p className="dash-card__subtitle">{subtitle}</p> : null}
                    </div>
                    {action ? <div className="dash-card__action">{action}</div> : null}
                </div>
            </header>
            <div className="dash-card__body">{children}</div>
        </section>
    );
}

export function CardSkeleton({ rows = 3 }) {
    return (
        <div className="dash-skeleton" aria-hidden="true">
            {Array.from({ length: rows }).map((_, index) => (
                <span key={index} className="dash-skeleton__bar" />
            ))}
        </div>
    );
}

export function CardError({ message, onRetry }) {
    return (
        <div className="dash-state dash-state--error" role="alert">
            <p>{friendlyAnalyticsError(message)}</p>
            <button type="button" className="btn btn-outline btn-small" onClick={onRetry}>
                Retry
            </button>
        </div>
    );
}

export function CardEmpty({
    label = 'No data for this period',
    hint = 'Try a different period or date range.',
}) {
    return (
        <div className="dash-state dash-state--empty">
            <span className="dash-state__icon" aria-hidden="true">
                <Inbox size={20} strokeWidth={1.6} />
            </span>
            <p className="dash-state__title">{label}</p>
            <p className="dash-state__hint">{hint}</p>
        </div>
    );
}

/**
 * Visually hidden data table for screen readers. Charts are aria-hidden; this
 * provides the same numbers as a real table.
 */
export function SrTable({ caption, columns, rows }) {
    return (
        <table className="dash-sr">
            <caption className="dash-sr">{caption}</caption>
            <thead>
                <tr>
                    {columns.map((column) => (
                        <th key={column.key} className="dash-sr">{column.label}</th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {rows.map((row, index) => (
                    <tr key={index}>
                        {columns.map((column) => (
                            <td key={column.key} className="dash-sr">{row[column.key]}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
