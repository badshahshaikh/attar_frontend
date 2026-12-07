import React, { useState, useEffect } from 'react';

const textFields = [
    ['name', 'Product name', true],
    ['sku', 'SKU'],
    ['fragranceType', 'Fragrance family'],
    ['longevity', 'Longevity'],
    ['description', 'Short description'],
    ['fullDescription', 'Full description'],
];

export default function ProductFormFields({ values, onChange }) {
    const [brands, setBrands] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const isFragranceCategory =
        /attar|perfume|fragrance|essential oil/i.test(values.category || '') ||
        Boolean(values.fragranceType || values.topNotes || values.heartNotes || values.baseNotes);
    

    useEffect(() => {
        const loadCatalog = async () => {
            try {
                const [brandsRes, categoriesRes] = await Promise.all([
                    fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/catalog/brands`),
                    fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/catalog/categories`),
                ]);
                if (brandsRes.ok && categoriesRes.ok) {
                    setBrands(await brandsRes.json());
                    setCategories(await categoriesRes.json());
                }
            } catch (err) {
                console.error('Failed to load catalog data:', err);
            } finally {
                setLoading(false);
            }
        };
        loadCatalog();
    }, []);

    const update = (name, value) => {
        onChange({
            ...values,
            [name]: value,
        });
    };

    /*
     * Size pricing is kept in the form as:
     *
     * [
     *   { size: '3ml', price: '180' },
     *   { size: '6ml', price: '350' }
     * ]
     *
     * formToProductPayload() can convert this into the existing
     * backend format:
     *
     * {
     *   "3ml": 180,
     *   "6ml": 350
     * }
     */

    const sizePricing = Array.isArray(values.sizePricing)
        ? values.sizePricing
        : [];

    const addSizePricing = () => {
        update('sizePricing', [
            ...sizePricing,
            {
                size: '',
                price: '',
            },
        ]);
    };

    const updateSizePricing = (index, field, value) => {
        const updated = sizePricing.map((item, itemIndex) =>
            itemIndex === index
                ? {
                    ...item,
                    [field]: value,
                }
                : item
        );

        update('sizePricing', updated);
    };

    const removeSizePricing = (index) => {
        update(
            'sizePricing',
            sizePricing.filter((_, itemIndex) => itemIndex !== index)
        );
    };



    return (
        <div className="admin-form-grid">


            {textFields
                .filter(([name]) => isFragranceCategory || !['fragranceType', 'longevity'].includes(name))
                .map(([name, label, required]) => {
                const isDescription =
                    name === 'description' ||
                    name === 'fullDescription';

                return (
                    <label
                        key={name}
                        className={
                            isDescription
                                ? 'admin-field admin-field-wide'
                                : 'admin-field'
                        }
                    >
                        <span>
                            {label}
                            {required ? ' *' : ''}
                        </span>

                        {isDescription ? (
                            <textarea
                                rows={name === 'fullDescription' ? 5 : 3}
                                value={values[name] || ''}
                                onChange={(event) =>
                                    update(name, event.target.value)
                                }
                                required={required}
                            />
                        ) : (
                            <input
                                value={values[name] || ''}
                                onChange={(event) =>
                                    update(name, event.target.value)
                                }
                                required={required}
                            />
                        )}
                    </label>
                );
            })}

            {/* Brand */}
            <label className="admin-field">
                <span>Brand *</span>
                {loading ? (
                    <select disabled>
                        <option>Loading brands...</option>
                    </select>
                ) : (
                    <select
                        value={values.brand || ''}
                        onChange={(event) => update('brand', event.target.value)}
                        required
                    >
                        <option value="">Select brand</option>
                        {brands.map((brand) => (
                            <option key={brand.id} value={brand.name}>
                                {brand.name}
                            </option>
                        ))}
                    </select>
                )}
            </label>

            {/* Category */}
            <label className="admin-field">
                <span>Category</span>
                {loading ? (
                    <select disabled>
                        <option>Loading categories...</option>
                    </select>
                ) : (
                    <select
                        value={values.category || 'Attar'}
                        onChange={(event) => update('category', event.target.value)}
                    >
                        {categories.map((category) => (
                            <option key={category.id} value={category.name}>
                                {category.name}
                            </option>
                        ))}
                    </select>
                )}
            </label>

            {/* Price */}
            <label className="admin-field">
                <span>Price (Rs.) *</span>

                <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={values.price ?? ''}
                    onChange={(event) =>
                        update('price', event.target.value)
                    }
                    required
                />
            </label>

            <label className="admin-field">
                <span>SKU</span>
                <input value={values.sku || ''} onChange={(event) => update('sku', event.target.value)} />
            </label>

            <label className="admin-field">
                <span>Sale price (Rs.)</span>
                <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={values.salePrice ?? ''}
                    onChange={(event) => update('salePrice', event.target.value)}
                />
            </label>

            <label className="admin-field">
                <span>Product status</span>
                <select value={values.status || 'active'} onChange={(event) => update('status', event.target.value)}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="draft">Draft</option>
                </select>
            </label>

            <label className="admin-field">
                <span>Weight (kg)</span>
                <input
                    type="number"
                    min="0"
                    step="0.001"
                    value={values.weight ?? ''}
                    onChange={(event) => update('weight', event.target.value)}
                />
            </label>

            {/* Original Price */}
            <label className="admin-field">
                <span>Original price (Rs.)</span>

                <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={values.originalPrice ?? ''}
                    onChange={(event) =>
                        update('originalPrice', event.target.value)
                    }
                />
            </label>

            {/* Stock */}
            <label className="admin-field">
                <span>Stock quantity</span>

                <input
                    type="number"
                    min="0"
                    step="1"
                    value={values.stockQuantity ?? ''}
                    onChange={(event) =>
                        update('stockQuantity', event.target.value)
                    }
                />
            </label>

            {/* Rating */}
            <label className="admin-field">
                <span>Rating</span>

                <input
                    type="number"
                    min="0"
                    max="5"
                    step="0.1"
                    value={values.rating ?? ''}
                    onChange={(event) =>
                        update('rating', event.target.value)
                    }
                />
            </label>

            {/* Reviews */}
            <label className="admin-field">
                <span>Review count</span>

                <input
                    type="number"
                    min="0"
                    step="1"
                    value={values.reviews ?? ''}
                    onChange={(event) =>
                        update('reviews', event.target.value)
                    }
                />
            </label>

            {isFragranceCategory && (
                <>
            {/* =====================================================
                SIZE & PRICING
            ====================================================== */}
            <div className="admin-field admin-field-wide">
                <div className="admin-field-header">
                    <span>Available Sizes & Pricing</span>

                    <button
                        type="button"
                        className="admin-add-button"
                        onClick={addSizePricing}
                    >
                        + Add Size
                    </button>
                </div>

                {sizePricing.length === 0 ? (
                    <div className="admin-empty-field">
                        No sizes added yet.
                    </div>
                ) : (
                    <div className="size-pricing-list">
                        {sizePricing.map((item, index) => (
                            <div className="size-pricing-row" key={index}>
                                <div className="size-input-wrapper">
                                    <input
                                        type="number"
                                        min="1"
                                        step="1"
                                        value={item.size || ''}
                                        placeholder="3"
                                        onChange={(event) =>
                                            updateSizePricing(
                                                index,
                                                'size',
                                                event.target.value
                                            )
                                        }
                                    />
                                    <span className="size-unit">ml</span>
                                </div>

                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={item.price ?? ''}
                                    placeholder="Price (Rs.)"
                                    onChange={(event) =>
                                        updateSizePricing(
                                            index,
                                            'price',
                                            event.target.value
                                        )
                                    }
                                />

                                <button
                                    type="button"
                                    className="admin-remove-button"
                                    onClick={() => removeSizePricing(index)}
                                    aria-label={`Remove size ${item.size || index + 1}`}
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Top Notes */}
            <label className="admin-field admin-field-wide">
                <span>Top notes</span>

                <input
                    value={values.topNotes || ''}
                    onChange={(event) =>
                        update('topNotes', event.target.value)
                    }
                    placeholder="Rose, Saffron"
                />
            </label>

            {/* Heart Notes */}
            <label className="admin-field admin-field-wide">
                <span>Heart notes</span>

                <input
                    value={values.heartNotes || ''}
                    onChange={(event) =>
                        update('heartNotes', event.target.value)
                    }
                    placeholder="Jasmine, Oud"
                />
            </label>

            {/* Base Notes */}
            <label className="admin-field admin-field-wide">
                <span>Base notes</span>

                <input
                    value={values.baseNotes || ''}
                    onChange={(event) =>
                        update('baseNotes', event.target.value)
                    }
                    placeholder="Musk, Amber"
                />
            </label>
                </>
            )}

            {[
                ['attributes', 'Category attributes (JSON)', 'Example: {"fabric":"Cotton","fit":"Regular"}', 5],
                ['tags', 'Product tags (JSON)', 'Example: ["summer","casual"]', 3],
                ['options', 'Product options (JSON)', 'Example: [{"name":"Size","values":["S","M","L"]}]', 5],
                ['variants', 'Sellable variants (JSON)', 'Each variant stores its own SKU, price, stock and optionValues.', 10],
                ['dimensions', 'Dimensions (JSON)', 'Example: {"length":10,"width":5,"height":3,"unit":"cm"}', 3],
                ['seo', 'SEO metadata (JSON)', 'Example: {"title":"Product title","description":"..."}', 3],
            ].map(([name, label, hint, rows]) => (
                <label className="admin-field admin-field-wide" key={name}>
                    <span>{label}</span>
                    <textarea
                        rows={rows}
                        value={values[name] || ''}
                        placeholder={hint}
                        onChange={(event) => update(name, event.target.value)}
                        spellCheck="false"
                    />
                    <small>{hint}</small>
                </label>
            ))}

            {/* Product Status */}
            {[
                'inStock',
                'isNew',
                'isBestSeller',
                'isExclusive',
                'featured',
            ].map((name) => (
                <label className="admin-field" key={name}>
                    <span>
                        {name === 'inStock'
                            ? 'In stock'
                            : name.replace('is', 'Is ')}
                    </span>

                    <select
                        value={String(values[name])}
                        onChange={(event) =>
                            update(
                                name,
                                event.target.value === 'true'
                            )
                        }
                    >
                        <option value="true">Yes</option>
                        <option value="false">No</option>
                    </select>
                </label>
            ))}
        </div>
    );
}