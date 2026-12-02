import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/admin/PageHeader';
import { fetchProducts } from '../../services/productService';

export default function AdminDashboard() {
    const [total, setTotal] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        fetchProducts({ page: 1, limit: 10 })
            .then(data => {

                setTotal(
                    data.pagination?.totalProducts ??
                    data.products?.length ??
                    0
                );
            })
            .catch(() => {
                setError('Unable to load product totals.');
            });
    }, []);

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Overview"
                title="Dashboard"
                subtitle="Manage the catalog that powers your storefront."
                actions={(
                    <Link className="btn btn-primary" to="/admin/products">
                        Manage products
                    </Link>
                )}
            />

            <div className="admin-summary">
                <div>
                    <span>Total products</span>
                    <strong>{error ? '-' : total ?? '...'}</strong>
                </div>

                <div>
                    <span>Catalog status</span>
                    <strong>Live</strong>
                </div>
            </div>

            <div className="admin-quick-links">
                <Link to="/admin/products">
                    View product catalog <span>→</span>
                </Link>

                <Link to="/admin/products/new">
                    Add a new product <span>→</span>
                </Link>


                <Link to="/admin/footer-settings">
                    Footer settings <span>→</span>
                </Link>
                <Link to="/admin/seo">
                    SEO settings <span>→</span>
                </Link>
            </div>
        </section>
    );
}