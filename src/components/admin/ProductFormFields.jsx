import React, { useState, useEffect } from 'react';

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
     * { "3ml": 180, "6ml": 350 }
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

    const renderTextField = (name, label, { required = false, wide = false } = {}) => (
        <label
            key={name}
            className={wide ? 'admin-field admin-field-wide' : 'admin-field'}
        >
            <span>
                {label}
                {required ? ' *' : ''}
            </span>
            <input
                value={values[name] || ''}
                onChange={(event) => update(name, event.target.value)}
                required={required}
            />
        </label>
    );

    const renderDescriptionField = (name, label, rows) => (
        <label key={name} className="admin-field admin-field-wide">
            <span>{label}</span>
            <textarea
                rows={rows}
                value={values[name] || ''}
                onChange={(event) => update(name, event.target.value)}
            />
        </label>
    );

    const renderNumberField = (name, label, { required = false, min = '0', step = '1', max } = {}) => (
        <label key={name} className="admin-field">
            <span>
                {label}
                {required ? ' *' : ''}
            </span>
            <input
                type="number"
                min={min}
                step={step}
                max={max}
                value={values[name] ?? ''}
                onChange={(event) => update(name, event.target.value)}
                required={required}
            />
        </label>
    );

    return (
        <>
            {/* ── Basic details ── */}
            <section className="admin-form-section product-form-section product-form-section--basic" aria-labelledby="product-section-basic">
                <div className="admin-form-section-head">
                    <span className="admin-form-section-index" aria-hidden="true" />
                    <h3 id="product-section-basic">Basic details</h3>
                </div>
                <div className="admin-form-section-grid">
                    {renderTextField('name', 'Product name', { required: true, wide: true })}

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
                </div>
            </section>

            {/* ── Pricing & stock ── */}
            <section className="admin-form-section product-form-section product-form-section--pricing" aria-labelledby="product-section-pricing">
                <div className="admin-form-section-head">
                    <span className="admin-form-section-index" aria-hidden="true" />
                    <h3 id="product-section-pricing">Pricing &amp; stock</h3>
                </div>
                <div className="admin-form-section-grid">
                    {renderNumberField('price', 'Price (Rs.)', { required: true, step: '0.01' })}
                    {renderNumberField('originalPrice', 'Original price (Rs.)', { step: '0.01' })}
                    {renderNumberField('salePrice', 'Sale price (Rs.)', { step: '0.01' })}
                    {renderNumberField('stockQuantity', 'Stock quantity', { step: '1' })}
                    {renderNumberField('weight', 'Weight (kg)', { step: '0.001' })}
                    {renderTextField('sku', 'SKU')}
                </div>
            </section>

            {/* ── Description ── */}
            <section className="admin-form-section product-form-section product-form-section--description" aria-labelledby="product-section-description">
                <div className="admin-form-section-head">
                    <span className="admin-form-section-index" aria-hidden="true" />
                    <h3 id="product-section-description">Description</h3>
                </div>
                <div className="admin-form-section-grid">
                    {isFragranceCategory && renderTextField('fragranceType', 'Fragrance family')}
                    {isFragranceCategory && renderTextField('longevity', 'Longevity')}
                    {renderDescriptionField('description', 'Short description', 3)}
                    {renderDescriptionField('fullDescription', 'Full description', 5)}
                </div>
            </section>

            {isFragranceCategory && (
                <section className="admin-form-section product-form-section product-form-section--fragrance" aria-labelledby="product-section-fragrance">
                    <div className="admin-form-section-head">
                        <span className="admin-form-section-index" aria-hidden="true" />
                        <h3 id="product-section-fragrance">Fragrance &amp; sizes</h3>
                    </div>
                    <div className="admin-form-section-grid">
                        <div className="admin-field admin-field-wide">
                            <div className="admin-field-header">
                                <span>Available Sizes &amp; Pricing</span>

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

                        {[
                            ['topNotes', 'Top notes', 'Rose, Saffron'],
                            ['heartNotes', 'Heart notes', 'Jasmine, Oud'],
                            ['baseNotes', 'Base notes', 'Musk, Amber'],
                        ].map(([name, label, placeholder]) => (
                            <label key={name} className="admin-field">
                                <span>{label}</span>
                                <input
                                    value={values[name] || ''}
                                    onChange={(event) => update(name, event.target.value)}
                                    placeholder={placeholder}
                                />
                            </label>
                        ))}
                    </div>
                </section>
            )}

            {/* ── Visibility ── */}
            <section className="admin-form-section product-form-section product-form-section--visibility" aria-labelledby="product-section-visibility">
                <div className="admin-form-section-head">
                    <span className="admin-form-section-index" aria-hidden="true" />
                    <h3 id="product-section-visibility">Visibility</h3>
                </div>
                <div className="admin-form-section-grid">
                    <label className="admin-field">
                        <span>Product status</span>
                        <select value={values.status || 'active'} onChange={(event) => update('status', event.target.value)}>
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                            <option value="draft">Draft</option>
                        </select>
                    </label>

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

                    {renderNumberField('rating', 'Rating', { step: '0.1', max: '5' })}
                    {renderNumberField('reviews', 'Review count', { step: '1' })}
                </div>
            </section>

            {/* ── Advanced JSON ── */}
            <section className="admin-form-section product-form-section product-form-section--advanced" aria-labelledby="product-section-advanced">
                <div className="admin-form-section-head">
                    <span className="admin-form-section-index" aria-hidden="true" />
                    <h3 id="product-section-advanced">Advanced</h3>
                    <span className="admin-field-hint">JSON fields — usually safe to leave empty</span>
                </div>
                <div className="admin-form-section-grid">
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
                </div>
            </section>
        </>
    );
}
