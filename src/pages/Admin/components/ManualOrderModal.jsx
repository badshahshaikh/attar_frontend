import React, { useEffect, useMemo, useState } from 'react';
import { createManualOrder, fetchCustomerOrderAddresses } from '../../../services/adminOrderService';
import { createCustomer, fetchCustomers } from '../../../services/adminUserService';
import { fetchProductFacets, fetchProducts } from '../../../services/productService';

const EMPTY_ADDRESS = {
    fullName: '',
    phone: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
};

const ADDRESS_FIELDS = [
    ['fullName', 'Full name'],
    ['phone', 'Phone'],
    ['line1', 'Address line 1'],
    ['line2', 'Address line 2'],
    ['city', 'City'],
    ['state', 'State'],
    ['postalCode', 'PIN code'],
    ['country', 'Country'],
];

function ManualOrderAddress({ title, address, onChange, savedAddresses, selectedAddressId, onSavedSelect }) {
    return (
        <fieldset className="manual-order-address">
            <legend>{title}</legend>
            {savedAddresses.length > 0 && (
                <label className="manual-order-saved-address">
                    Choose saved address
                    <select value={selectedAddressId} onChange={event => onSavedSelect(event.target.value)}>
                        <option value="">Enter address manually</option>
                        {savedAddresses.map(saved => (
                            <option key={saved.id} value={saved.id}>
                                {saved.label || saved.fullName} · {saved.city} · {saved.postalCode}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <div className="manual-order-fields">
                {ADDRESS_FIELDS.map(([key, label]) => (
                    <label key={key} className={key === 'line1' || key === 'line2' ? 'manual-order-wide' : ''}>
                        {label}
                        <input
                            required={key !== 'line2'}
                            value={address[key]}
                            onChange={event => onChange({ ...address, [key]: event.target.value })}
                            autoComplete={key === 'fullName' ? 'name' : key === 'phone' ? 'tel' : 'off'}
                        />
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

function money(value) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0));
}

export default function ManualOrderModal({ onClose, onCreated }) {
    const [customerSearch, setCustomerSearch] = useState('');
    const [customers, setCustomers] = useState([]);
    const [customer, setCustomer] = useState(null);
    const [showNewCustomer, setShowNewCustomer] = useState(false);
    const [newCustomer, setNewCustomer] = useState({ fullName: '', email: '', phone: '' });
    const [customerError, setCustomerError] = useState('');
    const [shippingAddress, setShippingAddress] = useState(EMPTY_ADDRESS);
    const [billingAddress, setBillingAddress] = useState(EMPTY_ADDRESS);
    const [savedAddresses, setSavedAddresses] = useState([]);
    const [shippingAddressSelection, setShippingAddressSelection] = useState('');
    const [billingAddressSelection, setBillingAddressSelection] = useState('');
    const [sameBillingAddress, setSameBillingAddress] = useState(true);

    const [productSearch, setProductSearch] = useState('');
    const [category, setCategory] = useState('');
    const [categories, setCategories] = useState([]);
    const [products, setProducts] = useState([]);
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [variant, setVariant] = useState('');
    const [quantity, setQuantity] = useState(1);
    const [items, setItems] = useState([]);

    const [discount, setDiscount] = useState('0');
    const [shipping, setShipping] = useState('0');
    const [tax, setTax] = useState('0');
    const [status, setStatus] = useState('placed');
    const [paymentStatus, setPaymentStatus] = useState('unpaid');
    const [paymentMethod, setPaymentMethod] = useState('cod');
    const [paymentReference, setPaymentReference] = useState('');
    const [shippingMethod, setShippingMethod] = useState('');
    const [notes, setNotes] = useState('');
    const [customerNote, setCustomerNote] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let active = true;
        const timer = setTimeout(async () => {
            if (customerSearch.trim().length < 2) {
                setCustomers([]);
                return;
            }
            try {
                const result = await fetchCustomers({ page: 1, limit: 10, search: customerSearch.trim() });
                if (active) setCustomers(result.customers || []);
            } catch {
                if (active) setCustomerError('Unable to search customers.');
            }
        }, 250);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [customerSearch]);

    useEffect(() => {
        let active = true;
        fetchProductFacets()
            .then(facets => {
                if (active) {
                    setCategories((facets.categories || []).map(item =>
                        typeof item === 'string' ? item : item.name
                    ).filter(Boolean));
                }
            })
            .catch(() => {});
        return () => { active = false; };
    }, []);

    useEffect(() => {
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const result = await fetchProducts({
                    page: 1,
                    limit: 30,
                    search: productSearch.trim(),
                    categories: category ? [category] : undefined,
                });
                if (active) setProducts(result.products || []);
            } catch {
                if (active) setProducts([]);
            }
        }, 200);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [productSearch, category]);

    const availableVariants = useMemo(() => {
        if (!selectedProduct) return [];
        const sizes = Array.isArray(selectedProduct.sizes) ? selectedProduct.sizes : [];
        return (sizes.length ? sizes : Object.keys(selectedProduct.sizePricing || {})).map(String);
    }, [selectedProduct]);

    const estimatedSubtotal = items.reduce((total, item) => total + item.unitPrice * item.quantity, 0);

    const chooseCustomer = selected => {
        setCustomer(selected);
        setCustomerSearch(`${selected.fullName} · ${selected.phone}`);
        setCustomers([]);
        setCustomerError('');
        setSavedAddresses([]);
        setShippingAddressSelection('');
        setBillingAddressSelection('');
        setShippingAddress(address => ({
            ...address,
            fullName: selected.fullName || '',
            phone: selected.phone || '',
        }));
        fetchCustomerOrderAddresses(selected.id)
            .then(result => setSavedAddresses(result.addresses || []))
            .catch(() => setSavedAddresses([]));
    };

    const applySavedAddress = (id, setter) => {
        setter(id);
        const saved = savedAddresses.find(address => String(address.id) === String(id));
        if (saved) {
            const snapshot = Object.fromEntries(
                Object.keys(EMPTY_ADDRESS).map(key => [key, saved[key] || (key === 'country' ? 'India' : '')])
            );
            if (setter === setShippingAddressSelection) setShippingAddress(snapshot);
            else setBillingAddress(snapshot);
        }
    };

    const addProduct = () => {
        if (!selectedProduct) return;
        if (!selectedProduct.inStock || Number(selectedProduct.stockQuantity) < Number(quantity)) {
            setError(`Only ${Number(selectedProduct.stockQuantity) || 0} unit(s) are currently available.`);
            return;
        }
        const chosenVariant = variant || availableVariants[0] || 'Standard';
        const unitPrice = Number(selectedProduct.sizePricing?.[chosenVariant] ?? selectedProduct.price);
        setItems(current => [...current, {
            key: `${selectedProduct.id}-${chosenVariant}-${Date.now()}`,
            productId: selectedProduct.id,
            productName: selectedProduct.name,
            size: chosenVariant,
            quantity: Number(quantity),
            unitPrice,
            stockQuantity: Number(selectedProduct.stockQuantity) || 0,
        }]);
        setSelectedProduct(null);
        setVariant('');
        setQuantity(1);
        setError('');
    };

    const handleCreateCustomer = async () => {
        setCustomerError('');
        try {
            const result = await createCustomer(newCustomer);
            chooseCustomer(result.customer);
            setShowNewCustomer(false);
            setNewCustomer({ fullName: '', email: '', phone: '' });
        } catch (createError) {
            setCustomerError(createError.message || 'Unable to create customer.');
        }
    };

    const handleSubmit = async event => {
        event.preventDefault();
        setError('');
        if (!customer) {
            setError('Select or create a customer first.');
            return;
        }
        if (items.length === 0) {
            setError('Add at least one product to the order.');
            return;
        }

        setSaving(true);
        try {
            const result = await createManualOrder({
                customerId: customer.id,
                shippingAddress,
                billingAddress: sameBillingAddress ? shippingAddress : billingAddress,
                items: items.map(({ productId, size, quantity: itemQuantity }) => ({
                    productId,
                    size,
                    quantity: itemQuantity,
                })),
                discount: Number(discount),
                shipping: Number(shipping),
                tax: Number(tax),
                status,
                paymentStatus,
                paymentMethod,
                paymentReference,
                shippingMethod,
                notes,
                customerNote,
            });
            onCreated(result.order);
        } catch (createError) {
            setError(createError.message || 'Unable to create the order.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="order-modal-overlay" onClick={event => event.target === event.currentTarget && onClose()}>
            <form className="order-modal manual-order-modal" onSubmit={handleSubmit} role="dialog" aria-modal="true" aria-label="Create manual order">
                <div className="order-modal-header">
                    <div>
                        <p className="order-modal-eyebrow">Orders</p>
                        <h2>Create order</h2>
                    </div>
                    <button type="button" className="order-modal-close" onClick={onClose} aria-label="Close create order">×</button>
                </div>

                <section className="manual-order-section">
                    <h3>Customer</h3>
                    <label>
                        Search by name, phone or email
                        <input
                            value={customerSearch}
                            onChange={event => {
                                setCustomerSearch(event.target.value);
                                setCustomer(null);
                            }}
                            placeholder="Start typing a customer..."
                        />
                    </label>
                    {customers.length > 0 && (
                        <div className="manual-order-results" role="listbox" aria-label="Customer results">
                            {customers.map(result => (
                                <button type="button" key={result.id} onClick={() => chooseCustomer(result)}>
                                    <strong>{result.fullName}</strong>
                                    <span>{result.email} · {result.phone}</span>
                                </button>
                            ))}
                        </div>
                    )}
                    {customer && <p className="manual-order-selected">Selected: {customer.fullName} · {customer.email} · {customer.phone}</p>}
                    <button type="button" className="btn btn-outline btn-small" onClick={() => setShowNewCustomer(value => !value)}>
                        {showNewCustomer ? 'Cancel new customer' : 'Create new customer'}
                    </button>
                    {showNewCustomer && (
                        <div className="manual-order-fields manual-order-new-customer">
                            {[
                                ['fullName', 'Full name'],
                                ['email', 'Email'],
                                ['phone', 'Phone'],
                            ].map(([field, label]) => (
                                <label key={field}>
                                    {label}
                                    <input
                                        required
                                        value={newCustomer[field]}
                                        onChange={event => setNewCustomer(value => ({ ...value, [field]: event.target.value }))}
                                    />
                                </label>
                            ))}
                            <button type="button" className="btn btn-outline" onClick={handleCreateCustomer}>Save customer</button>
                        </div>
                    )}
                    {customerError && <p className="admin-alert">{customerError}</p>}
                </section>

                <section className="manual-order-section">
                    <h3>Addresses</h3>
                    <ManualOrderAddress
                        title="Shipping address"
                        address={shippingAddress}
                        onChange={setShippingAddress}
                        savedAddresses={savedAddresses}
                        selectedAddressId={shippingAddressSelection}
                        onSavedSelect={id => applySavedAddress(id, setShippingAddressSelection)}
                    />
                    <label className="manual-order-checkbox">
                        <input type="checkbox" checked={sameBillingAddress} onChange={event => setSameBillingAddress(event.target.checked)} />
                        Billing address is the same as shipping
                    </label>
                    {!sameBillingAddress && (
                        <ManualOrderAddress
                            title="Billing address"
                            address={billingAddress}
                            onChange={setBillingAddress}
                            savedAddresses={savedAddresses}
                            selectedAddressId={billingAddressSelection}
                            onSavedSelect={id => applySavedAddress(id, setBillingAddressSelection)}
                        />
                    )}
                </section>

                <section className="manual-order-section">
                    <h3>Products</h3>
                    <div className="manual-order-product-search">
                        <label>
                            Search products by name or SKU
                            <input value={productSearch} onChange={event => setProductSearch(event.target.value)} placeholder="Product name or SKU..." />
                        </label>
                        <label>
                            Category
                            <select value={category} onChange={event => setCategory(event.target.value)}>
                                <option value="">All categories</option>
                                {categories.map(value => <option key={value} value={value}>{value}</option>)}
                            </select>
                        </label>
                    </div>
                    <div className="manual-order-product-results">
                        {products.map(product => (
                            <button
                                type="button"
                                key={product.id}
                                className={selectedProduct?.id === product.id ? 'is-selected' : ''}
                                onClick={() => {
                                    setSelectedProduct(product);
                                    const nextVariants = product.sizes?.length ? product.sizes : Object.keys(product.sizePricing || {});
                                    setVariant(String(nextVariants[0] || ''));
                                }}
                            >
                                <strong>{product.name}</strong>
                                <span>{money(product.price)} · {Number(product.stockQuantity) || 0} in stock</span>
                            </button>
                        ))}
                    </div>
                    {selectedProduct && (
                        <div className="manual-order-add-product">
                            {availableVariants.length > 0 && (
                                <label>
                                    Variant
                                    <select value={variant} onChange={event => setVariant(event.target.value)}>
                                        {availableVariants.map(value => (
                                            <option key={value} value={value}>
                                                {value} · {money(selectedProduct.sizePricing?.[value] ?? selectedProduct.price)}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            <label>
                                Quantity
                                <input type="number" min="1" max="99" value={quantity} onChange={event => setQuantity(event.target.value)} />
                            </label>
                            <span>Available: {Number(selectedProduct.stockQuantity) || 0}</span>
                            <button type="button" className="btn btn-outline" onClick={addProduct}>Add product</button>
                        </div>
                    )}
                    {items.length > 0 && (
                        <div className="admin-table-wrap">
                            <table className="admin-table order-items-table">
                                <thead><tr><th>Product</th><th>Variant</th><th>Qty</th><th>Price</th><th /></tr></thead>
                                <tbody>
                                    {items.map(item => (
                                        <tr key={item.key}>
                                            <td>{item.productName}</td>
                                            <td>{item.size}</td>
                                            <td>{item.quantity}</td>
                                            <td>{money(item.unitPrice)}</td>
                                            <td>
                                                <button type="button" className="btn btn-outline btn-small" onClick={() => setItems(current => current.filter(row => row.key !== item.key))}>
                                                    Remove
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>

                <section className="manual-order-section">
                    <h3>Payment and totals</h3>
                    <div className="manual-order-fields">
                        <label>Order status
                            <select value={status} onChange={event => setStatus(event.target.value)}>
                                {['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'].map(value => <option key={value}>{value}</option>)}
                            </select>
                        </label>
                        <label>Payment status
                            <select value={paymentStatus} onChange={event => setPaymentStatus(event.target.value)}>
                                <option value="unpaid">Unpaid</option><option value="paid">Paid</option>
                            </select>
                        </label>
                        <label>Payment method
                            <select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>
                                <option value="cod">Cash on delivery</option><option value="upi">UPI</option>
                                <option value="bank_transfer">Bank transfer</option><option value="online">Online payment</option>
                                <option value="cash">Cash</option><option value="other">Other</option>
                            </select>
                        </label>
                        <label>Payment reference<input value={paymentReference} onChange={event => setPaymentReference(event.target.value)} /></label>
                        <label>Discount (₹)<input type="number" min="0" step="0.01" value={discount} onChange={event => setDiscount(event.target.value)} /></label>
                        <label>Shipping (₹)<input type="number" min="0" step="0.01" value={shipping} onChange={event => setShipping(event.target.value)} /></label>
                        <label>Tax (₹)<input type="number" min="0" step="0.01" value={tax} onChange={event => setTax(event.target.value)} /></label>
                        <label>Shipping method<input value={shippingMethod} onChange={event => setShippingMethod(event.target.value)} /></label>
                        <label>Internal notes<input value={notes} onChange={event => setNotes(event.target.value)} /></label>
                        <label>Customer note<input value={customerNote} onChange={event => setCustomerNote(event.target.value)} /></label>
                    </div>
                    <div className="manual-order-summary">
                        <span>Estimated subtotal: {money(estimatedSubtotal)}</span>
                        <strong>Estimated total: {money(estimatedSubtotal - Number(discount || 0) + Number(shipping || 0) + Number(tax || 0))}</strong>
                        <small>Final prices, stock and order totals are validated by the server.</small>
                    </div>
                </section>

                {error && <div className="admin-alert" role="alert">{error}</div>}
                <div className="manual-order-actions">
                    <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create order'}</button>
                </div>
            </form>
        </div>
    );
}
