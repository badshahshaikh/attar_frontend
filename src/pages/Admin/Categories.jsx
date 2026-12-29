import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/admin/PageHeader';
import DataTable from '../../components/admin/DataTable/DataTable';
import { fetchJson } from '../../utils/api';
import { useToast } from '../../components/admin/ToastContext';
import '../../styles/admin/shared/admin-shared.css';

export default function Categories() {
    const toast = useToast();
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [showAddForm, setShowAddForm] = useState(false);
    const [editingCategory, setEditingCategory] = useState(null);
    const [newCategoryName, setNewCategoryName] = useState('');

    const loadCategories = async () => {
        setLoading(true);
        setError('');
        try {
            const data = await fetchJson('/api/catalog/categories');
            setCategories(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadCategories();
    }, []);

    const handleAdd = async (e) => {
        e.preventDefault();
        if (!newCategoryName.trim()) {
            toast.error('Enter a category name.');
            return;
        }

        try {
            await fetchJson('/api/catalog/categories', {
                method: 'POST',
                body: JSON.stringify({
                    name: newCategoryName.trim(),
                }),
            });
            setNewCategoryName('');
            setShowAddForm(false);
            toast.success('Category created successfully.');
            loadCategories();
        } catch (err) {
            setError(err.message);
            toast.error(err.message);
        }
    };

    const handleEdit = async (e) => {
        e.preventDefault();
        if (!editingCategory || !editingCategory.name.trim()) {
            toast.error('Enter a category name.');
            return;
        }

        try {
            await fetchJson(
                `/api/catalog/categories/${editingCategory.id}`,
                {
                    method: 'PUT',
                    body: JSON.stringify({
                        name: editingCategory.name.trim(),
                    }),
                }
            );
            setEditingCategory(null);
            toast.success('Category updated successfully.');
            loadCategories();
        } catch (err) {
            setError(err.message);
            toast.error(err.message);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this category? This will not affect existing products.')) return;

        try {
            await fetchJson(`/api/catalog/categories/${id}`, {
                method: 'DELETE',
            });
            toast.success('Category deleted successfully.');
            loadCategories();
        } catch (err) {
            setError(err.message);
            toast.error(err.message);
        }
    };

    if (loading) return <div className="admin-state">Loading categories...</div>;

    const columns = [
        { key: 'name', header: 'Category Name', className: 'category-name-cell' },
    ];

    const renderRow = (category, index, { key }) => {
        if (editingCategory?.id !== category.id) return null;

        return (
            <tr key={key} className="category-row">
                <td colSpan="2">
                    <form onSubmit={handleEdit} className="category-edit-form">
                        <input
                            type="text"
                            value={editingCategory.name}
                            onChange={(e) =>
                                setEditingCategory({
                                    ...editingCategory,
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
                                onClick={() => setEditingCategory(null)}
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
        <section className="admin-page categories-page">
            <PageHeader
                eyebrow="Catalog"
                title="Categories"
                subtitle="Manage product categories"
                actions={(
                    <>
                        <Link className="btn btn-outline" to="/admin">
                            ← Back
                        </Link>
                        <button
                            className="btn btn-primary"
                            onClick={() => setShowAddForm(!showAddForm)}
                        >
                            {showAddForm ? 'Cancel' : '+ Add Category'}
                        </button>
                    </>
                )}
            />

            {error && <div className="admin-alert">{error}</div>}

            <DataTable
                ariaLabel="Categories"
                columns={columns}
                rows={categories}
                rowKey="id"
                emptyTitle="No categories found"
                emptyMessage=""
                renderRow={renderRow}
                toolbar={showAddForm && (
                    <form className="admin-form" onSubmit={handleAdd}>
                        <div className="admin-field">
                            <span>Category Name</span>
                            <input
                                type="text"
                                value={newCategoryName}
                                onChange={(e) => setNewCategoryName(e.target.value)}
                                placeholder="Enter category name"
                                autoFocus
                            />
                        </div>

                        <div className="admin-form-actions">
                            <button
                                type="button"
                                className="btn btn-outline"
                                onClick={() => setShowAddForm(false)}
                            >
                                Cancel
                            </button>
                            <button type="submit" className="btn btn-primary">
                                Add Category
                            </button>
                        </div>
                    </form>
                )}
                rowActions={(category) => (
                    <>
                        <button
                            className="btn btn-outline btn-small"
                            onClick={() => setEditingCategory(category)}
                        >
                            Edit
                        </button>
                        <button
                            className="btn btn-danger btn-small"
                            onClick={() => handleDelete(category.id)}
                        >
                            Delete
                        </button>
                    </>
                )}
            />
        </section>
    );
}
