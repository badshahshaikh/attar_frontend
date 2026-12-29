import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import { useToast } from '../../components/admin/ToastContext';
import '../../styles/admin/pages/admin.css';

export default function Brands() {
    const toast = useToast();
    const [brands, setBrands] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [showAddForm, setShowAddForm] = useState(false);
    const [editingBrand, setEditingBrand] = useState(null);
    const [newBrandName, setNewBrandName] = useState('');

    const loadBrands = async () => {
        setLoading(true);
        setError('');
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/catalog/brands`);
            if (!response.ok) throw new Error('Failed to load brands');
            const data = await response.json();
            setBrands(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadBrands();
    }, []);

    const handleAdd = async (e) => {
        e.preventDefault();
        if (!newBrandName.trim()) {
            toast.error('Enter a brand name.');
            return;
        }

        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/catalog/brands`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ name: newBrandName.trim() }),
            });
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to create brand');
            }
            setNewBrandName('');
            setShowAddForm(false);
            toast.success('Brand created successfully.');
            loadBrands();
        } catch (err) {
            setError(err.message);
            toast.error(err.message);
        }
    };

    const handleEdit = async (e) => {
        e.preventDefault();
        if (!editingBrand || !editingBrand.name.trim()) {
            toast.error('Enter a brand name.');
            return;
        }

        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/catalog/brands/${editingBrand.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ name: editingBrand.name.trim() }),
            });
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to update brand');
            }
            setEditingBrand(null);
            toast.success('Brand updated successfully.');
            loadBrands();
        } catch (err) {
            setError(err.message);
            toast.error(err.message);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this brand? This will not affect existing products.')) return;

        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/catalog/brands/${id}`, {
                method: 'DELETE',
                credentials: 'include',
            });
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to delete brand');
            }
            toast.success('Brand deleted successfully.');
            loadBrands();
        } catch (err) {
            setError(err.message);
            toast.error(err.message);
        }
    };

    if (loading) return <div className="admin-state">Loading brands...</div>;

    const columns = [
        { key: 'name', header: 'Brand Name', className: 'category-name-cell' },
    ];

    const renderRow = (brand, index, { key }) => {
        if (editingBrand?.id !== brand.id) return null;

        return (
            <tr key={key}>
                <td colSpan="2">
                    <form onSubmit={handleEdit} className="category-edit-form">
                        <input
                            type="text"
                            value={editingBrand.name}
                            onChange={(e) =>
                                setEditingBrand({
                                    ...editingBrand,
                                    name: e.target.value,
                                })
                            }
                            autoFocus
                        />

                        <div className="category-actions">
                            <button type="submit" className="btn btn-primary btn-small">
                                Save
                            </button>
                            <button
                                type="button"
                                className="btn btn-outline btn-small"
                                onClick={() => setEditingBrand(null)}
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                </td>
            </tr>
        );
    };

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Catalog"
                title="Brands"
                subtitle="Manage product brands"
                actions={(
                    <>
                        <Link className="btn btn-outline" to="/admin">← Back</Link>
                        <button className="btn btn-primary" onClick={() => setShowAddForm(!showAddForm)}>
                            {showAddForm ? 'Cancel' : '+ Add Brand'}
                        </button>
                    </>
                )}
            />

            {error && <div className="admin-alert">{error}</div>}

            <DataTable
                ariaLabel="Brands"
                columns={columns}
                rows={brands}
                rowKey="id"
                emptyTitle="No brands found"
                emptyMessage=""
                renderRow={renderRow}
                toolbar={showAddForm && (
                    <form className="admin-form" onSubmit={handleAdd}>
                        <div className="admin-field">
                            <span>Brand Name</span>
                            <input
                                type="text"
                                value={newBrandName}
                                onChange={(e) => setNewBrandName(e.target.value)}
                                placeholder="Enter brand name"
                                autoFocus
                            />
                        </div>
                        <div className="admin-form-actions">
                            <button type="button" className="btn btn-outline" onClick={() => setShowAddForm(false)}>Cancel</button>
                            <button type="submit" className="btn btn-primary">Add Brand</button>
                        </div>
                    </form>
                )}
                rowActions={(brand) => (
                    <>
                        <button
                            className="btn btn-outline btn-small"
                            onClick={() => setEditingBrand(brand)}
                        >
                            Edit
                        </button>
                        <button
                            className="btn btn-danger btn-small"
                            onClick={() => handleDelete(brand.id)}
                        >
                            Delete
                        </button>
                    </>
                )}
            />
        </section>
    );
}
