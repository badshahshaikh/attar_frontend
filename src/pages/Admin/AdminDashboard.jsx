import React, { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/admin/PageHeader';
import DateRangeFilter from './Dashboard/DateRangeFilter';
import SummaryCards from './Dashboard/SummaryCards';
import { CardSkeleton } from './Dashboard/DashboardCard';
import { DEFAULT_RANGE } from '../../utils/dateRange';
import './Dashboard/dashboard.css';

const RevenueTrend = lazy(() => import('./Dashboard/widgets/RevenueTrend'));
const OrderStatusDonut = lazy(() => import('./Dashboard/widgets/OrderStatusDonut'));
const CustomerGrowth = lazy(() => import('./Dashboard/widgets/CustomerGrowth'));
const BestSellers = lazy(() => import('./Dashboard/widgets/BestSellers'));
const CategoryRevenue = lazy(() => import('./Dashboard/widgets/CategoryRevenue'));
const TopCustomers = lazy(() => import('./Dashboard/widgets/TopCustomers'));
const StockAlerts = lazy(() => import('./Dashboard/widgets/StockAlerts'));
const LatestOrders = lazy(() => import('./Dashboard/widgets/LatestOrders'));

const fallback = <CardSkeleton />;

export default function AdminDashboard() {
    const [range, setRange] = useState({ range: DEFAULT_RANGE, from: '', to: '' });
    const [compare, setCompare] = useState(false);

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Overview"
                title="Dashboard"
                subtitle="Business analytics for the storefront."
                actions={(
                    <div className="dash-filter">
                        <DateRangeFilter value={range} onChange={setRange} />
                        <label className="dash-filter__field dash-filter__compare">
                            <span className="dash-filter__label">Compare</span>
                            <input
                                type="checkbox"
                                checked={compare}
                                onChange={(event) => setCompare(event.target.checked)}
                            />
                        </label>
                    </div>
                )}
            />

            <div className="dash-grid">
                <div className="dash-full">
                    <SummaryCards range={range} compare={compare} />
                </div>

                <div className="dash-col-4">
                    <Suspense fallback={fallback}><RevenueTrend range={range} /></Suspense>
                </div>
                <div className="dash-col-2">
                    <Suspense fallback={fallback}><OrderStatusDonut range={range} /></Suspense>
                </div>

                <div className="dash-col-3">
                    <Suspense fallback={fallback}><CustomerGrowth range={range} /></Suspense>
                </div>
                <div className="dash-col-3">
                    <Suspense fallback={fallback}><BestSellers range={range} /></Suspense>
                </div>

                <div className="dash-col-2">
                    <Suspense fallback={fallback}><CategoryRevenue range={range} /></Suspense>
                </div>
                <div className="dash-col-2">
                    <Suspense fallback={fallback}><TopCustomers range={range} /></Suspense>
                </div>
                <div className="dash-col-2">
                    <Suspense fallback={fallback}><StockAlerts range={range} /></Suspense>
                </div>

                <div className="dash-full">
                    <Suspense fallback={fallback}><LatestOrders /></Suspense>
                </div>
            </div>

            <div className="admin-quick-links dash-quick-links">
                <Link to="/admin/products">View product catalog <span>→</span></Link>
                <Link to="/admin/orders">View all orders <span>→</span></Link>
            </div>
        </section>
    );
}