import React from 'react';
import {
    IndianRupee,
    ShoppingBag,
    ReceiptText,
    Clock,
    Users,
    Package,
    Boxes,
    UserPlus,
    Truck,
    CheckCircle2,
    XCircle,
    RotateCcw,
} from 'lucide-react';
import { formatCurrency } from './analyticsMappers';
import { CardError } from './DashboardCard';

const PERIOD_FORMATTER = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

/** Human-readable date window for the KPI compare slot. */
function formatPeriod(range) {
    if (!range?.from || !range?.to) return 'Selected period';
    const start = new Date(range.from);
    const end = new Date(range.to);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'Selected period';
    // The API window is [from, to); show the last included day.
    end.setDate(end.getDate() - 1);
    return `${PERIOD_FORMATTER.format(start)} – ${PERIOD_FORMATTER.format(end)}`;
}

/**
 * SummaryCards — Row 1. KPI cards from /api/analytics/summary.
 * Each card shows the value and, when compare is on, the % change vs the
 * previous equal-length window. The request itself is owned by
 * useDashboardData; this widget only renders the shared summary resource.
 */
export default function SummaryCards({ resource, compare }) {
    const { data, loading, error, retry } = resource || {};

    if (loading) {
        return (
            <div className="admin-summary dash-summary" aria-hidden="true">
                {[
                    'Net revenue',
                    'Orders',
                    'Average order value',
                    'Pending fulfilment',
                    'Registered customers',
                    'Products',
                    'Items sold',
                    'New customers',
                    'New orders',
                    'Processing orders',
                    'Shipped orders',
                    'Delivered orders',
                    'Cancelled orders',
                    'Awaiting payment',
                    'Returned orders',
                    'Refunds issued',
                ].map((label) => (
                    <div key={label} className="dash-kpi dash-kpi--skeleton">
                        <div className="dash-kpi__top">
                            <span className="dash-kpi__label">{label}</span>
                        </div>
                        <div className="dash-skeleton dash-skeleton--kpi">
                            <span className="dash-skeleton__bar" />
                            <span className="dash-skeleton__bar" />
                        </div>
                    </div>
                ))}
            </div>
        );
    }
    if (error) return <CardError message={error} onRetry={retry} />;
    if (!data?.current) return <div className="dash-state dash-state--empty">No data for this period</div>;

    const current = data.current;
    const change = data.change || {};
    const period = formatPeriod(data.range);

    const cards = [
        { label: 'Net revenue', value: formatCurrency(current.netRevenue), delta: change.netRevenue, icon: IndianRupee },
        { label: 'Orders', value: current.totalOrders, delta: change.totalOrders, icon: ShoppingBag },
        { label: 'Average order value', value: formatCurrency(current.averageOrderValue), delta: change.averageOrderValue, icon: ReceiptText },
        { label: 'Pending fulfilment', value: current.pendingOrders, delta: change.pendingOrders, icon: Clock, tone: 'pending', lowerIsBetter: true },
        { label: 'Registered customers', value: current.customers, icon: Users, pointInTime: true },
        { label: 'Products', value: current.products, icon: Package, pointInTime: true },
        { label: 'Items sold', value: current.itemsSold, delta: change.itemsSold, icon: Boxes },
        { label: 'New customers', value: current.newCustomers, delta: change.newCustomers, icon: UserPlus },
        { label: 'New orders', value: current.newOrders, delta: change.newOrders, icon: ShoppingBag },
        { label: 'Processing orders', value: current.processingOrders, delta: change.processingOrders, icon: Clock },
        { label: 'Shipped orders', value: current.shippedOrders, delta: change.shippedOrders, icon: Truck },
        { label: 'Delivered orders', value: current.completedOrders, delta: change.completedOrders, icon: CheckCircle2 },
        { label: 'Cancelled orders', value: current.cancelledOrders, delta: change.cancelledOrders, icon: XCircle, lowerIsBetter: true },
        {
            label: 'Awaiting payment',
            value: current.awaitingPaymentOrders,
            delta: change.awaitingPaymentOrders,
            icon: ReceiptText,
            lowerIsBetter: true,
            detail: `${formatCurrency(current.awaitingPaymentAmount)} due`,
        },
        { label: 'Returned orders', value: current.returnedOrders, delta: change.returnedOrders, icon: RotateCcw, lowerIsBetter: true },
        {
            label: 'Refunds issued',
            value: formatCurrency(current.refunds),
            delta: change.refunds,
            icon: IndianRupee,
            detail: `${current.refundedReturns ?? 0} refunds`,
            lowerIsBetter: true,
        },
    ];

    return (
        <div className="admin-summary dash-summary">
            {cards.map((card) => {
                const Icon = card.icon;
                const showDelta = compare && card.delta !== null && card.delta !== undefined;
                const deltaIsBad = card.lowerIsBetter ? card.delta > 0 : card.delta < 0;
                return (
                    <div
                        key={card.label}
                        className={`dash-kpi${card.tone === 'pending' ? ' dash-kpi--pending' : ''}`}
                    >
                        <div className="dash-kpi__top">
                            <span className="dash-kpi__label">{card.label}</span>
                            <div className="dash-kpi__icon" aria-hidden="true">
                                <Icon size={18} strokeWidth={1.7} />
                            </div>
                        </div>
                        <strong className="dash-kpi__metric">
                            <span key={`${card.label}-${String(card.value)}`} className="dash-kpi__value">
                                {card.value ?? '-'}
                            </span>
                        </strong>
                        {card.detail ? <span className="dash-kpi__detail">{card.detail}</span> : null}
                        {showDelta ? (
                            <em className={`dash-delta ${deltaIsBad ? 'dash-delta--down' : 'dash-delta--up'}`}>
                                {card.delta > 0 ? '+' : ''}{card.delta}% vs previous
                            </em>
                        ) : (
                            <em className="dash-delta dash-delta--period">{card.pointInTime ? 'Current total' : period}</em>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
