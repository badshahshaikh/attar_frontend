import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Minus, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { createManualOrder, fetchCustomerOrderAddresses } from '../../../services/adminOrderService';
import { createCustomer, fetchCustomers } from '../../../services/adminUserService';
import { fetchProductFacets, fetchProducts } from '../../../services/productService';
import Modal from '../../../components/admin/Modal';
import StatusBadge from '../../../components/admin/StatusBadge';
import { useToast } from '../../../components/admin/ToastContext';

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

const REQUIRED_ADDRESS_FIELDS = ['fullName', 'phone', 'line1', 'city', 'state', 'postalCode', 'country'];

const PHONE_PATTERN = /^[6-9]\d{9}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const LOW_STOCK_THRESHOLD = 5;

function money(value) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0));
}

function initials(name) {
    if (!name) return '?';
    return name
        .split(/\s+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase())
        .slice(0, 2)
        .join('');
}

function normalizePhone(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
}

function ManualOrderAddress({
    title,
    legend,
    prefix,
    address,
    onChange,
    errors = {},
    savedAddresses,
    selectedAddressId,
    onSavedSelect,
}) {
    return (
        <fieldset className="order-address">
            <legend>{legend || title}</legend>
            {savedAddresses.length > 0 && (
                <label className="order-field order-field--wide">
                    Use customer&apos;s saved address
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
            <div className="order-address-grid">
                {ADDRESS_FIELDS.map(([key, label]) => {
                    const errorKey = `${prefix}-${key}`;
                    const error = errors[errorKey];
                    return (
                        <label
                            key={key}
                            className={`order-field${key === 'line1' || key === 'line2' ? ' order-field--wide' : ''}`}
                            htmlFor={`field-${errorKey}`}
                        >
                            {label}
                            <input
                                id={`field-${errorKey}`}
                                value={address[key]}
                                onChange={event => onChange({ ...address, [key]: event.target.value })}
                                autoComplete={key === 'fullName' ? 'name' : key === 'phone' ? 'tel' : 'off'}
                                aria-invalid={error ? 'true' : undefined}
                                aria-describedby={error ? `error-${errorKey}` : undefined}
                            />
                            {error && (
                                <span className="order-field-error" id={`error-${errorKey}`}>{error}</span>
                            )}
                        </label>
                    );
                })}
            </div>
        </fieldset>
    );
}

export default function ManualOrderModal({ onClose, onCreated }) {
    const toast = useToast();
    const formRef = useRef(null);
    const [customerTab, setCustomerTab] = useState('existing');
    const [customerSearch, setCustomerSearch] = useState('');
    const [customers, setCustomers] = useState([]);
    const [customer, setCustomer] = useState(null);
    const [newCustomer, setNewCustomer] = useState({ fullName: '', email: '', phone: '' });
    const [newCustomerErrors, setNewCustomerErrors] = useState({});
    const [customerError, setCustomerError] = useState('');
    const [duplicateCustomer, setDuplicateCustomer] = useState(false);
    const [creatingCustomer, setCreatingCustomer] = useState(false);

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

    const [fieldErrors, setFieldErrors] = useState({});
    const [errorSummary, setErrorSummary] = useState([]);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [summaryOpen, setSummaryOpen] = useState(false);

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
                    inStockOnly: true,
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

    const inStockProducts = useMemo(
        () => products.filter(product => product.inStock !== false),
        [products]
    );

    const estimatedSubtotal = items.reduce((total, item) => total + item.unitPrice * item.quantity, 0);
    const discountValue = Number(discount || 0);
    const shippingValue = Number(shipping || 0);
    const taxValue = Number(tax || 0);
    const estimatedTotal = estimatedSubtotal - discountValue + shippingValue + taxValue;
    const itemCount = items.reduce((total, item) => total + item.quantity, 0);

    const dirty = useMemo(() => {
        if (customer || items.length > 0) return true;
        if (newCustomer.fullName || newCustomer.email || newCustomer.phone) return true;
        const addressTouched = [shippingAddress, billingAddress].some(address =>
            ADDRESS_FIELDS.some(([key]) => (
                address[key] && !(key === 'country' && address[key] === 'India')
            ))
        );
        if (addressTouched) return true;
        return Boolean(
            paymentReference || shippingMethod || notes || customerNote ||
            discountValue || shippingValue || taxValue
        );
    }, [
        customer, items, newCustomer, shippingAddress, billingAddress,
        paymentReference, shippingMethod, notes, customerNote,
        discountValue, shippingValue, taxValue,
    ]);

    const clearFieldError = (key) => {
        setFieldErrors(prev => (prev[key] ? { ...prev, [key]: '' } : prev));
    };

    const chooseCustomer = selected => {
        setCustomer(selected);
        setCustomerSearch(`${selected.fullName} · ${selected.phone}`);
        setCustomers([]);
        setCustomerError('');
        setDuplicateCustomer(false);
        setSavedAddresses([]);
        setShippingAddressSelection('');
        setBillingAddressSelection('');
        setFieldErrors(prev => {
            const next = { ...prev };
            ['shipping-fullName', 'shipping-phone'].forEach(key => { next[key] = ''; });
            return next;
        });
        setShippingAddress(address => ({
            ...address,
            fullName: selected.fullName || '',
            phone: selected.phone || '',
        }));
        fetchCustomerOrderAddresses(selected.id)
            .then(result => setSavedAddresses(result.addresses || []))
            .catch(() => setSavedAddresses([]));
    };

    const clearCustomer = () => {
        setCustomer(null);
        setCustomerSearch('');
        setCustomers([]);
        setSavedAddresses([]);
        setShippingAddressSelection('');
        setBillingAddressSelection('');
    };

    const applySavedAddress = (id, kind) => {
        const setter = kind === 'shipping' ? setShippingAddress : setBillingAddress;
        const setSelection = kind === 'shipping' ? setShippingAddressSelection : setBillingAddressSelection;
        setSelection(id);
        const saved = savedAddresses.find(address => String(address.id) === String(id));
        if (saved) {
            const snapshot = Object.fromEntries(
                Object.keys(EMPTY_ADDRESS).map(key => [key, saved[key] || (key === 'country' ? 'India' : '')])
            );
            setter(snapshot);
            setFieldErrors(prev => {
                const next = { ...prev };
                REQUIRED_ADDRESS_FIELDS.forEach(key => { next[`${kind}-${key}`] = ''; });
                return next;
            });
        }
    };

    const startNewCustomer = () => {
        setCustomerTab('new');
        setCustomer(null);
        setCustomers([]);
        setCustomerError('');
        setDuplicateCustomer(false);
        setNewCustomerErrors({});
    };

    const useExistingCustomer = () => {
        setCustomerTab('existing');
        setDuplicateCustomer(false);
        setNewCustomerErrors({});
        setCustomerSearch(newCustomer.email || newCustomer.phone || newCustomer.fullName);
    };

    const validateNewCustomer = () => {
        const errors = {};
        if (!newCustomer.fullName.trim()) errors.fullName = 'Full name is required';
        if (!newCustomer.phone.trim()) {
            errors.phone = 'Phone number is required';
        } else if (!PHONE_PATTERN.test(normalizePhone(newCustomer.phone))) {
            errors.phone = 'Enter a valid 10-digit phone number';
        }
        if (newCustomer.email.trim() && !EMAIL_PATTERN.test(newCustomer.email.trim().toLowerCase())) {
            errors.email = 'Enter a valid email address';
        }
        return errors;
    };

    const handleCreateCustomer = async () => {
        setCustomerError('');
        setDuplicateCustomer(false);
        const clientErrors = validateNewCustomer();
        if (Object.keys(clientErrors).length > 0) {
            setNewCustomerErrors(clientErrors);
            toast.error('Please fix the highlighted fields.');
            return;
        }

        setCreatingCustomer(true);
        try {
            const result = await createCustomer({
                fullName: newCustomer.fullName.trim(),
                phone: newCustomer.phone.trim(),
                ...(newCustomer.email.trim() ? { email: newCustomer.email.trim() } : {}),
            });
            chooseCustomer(result.customer);
            toast.success('Customer created successfully.');
            setNewCustomer({ fullName: '', email: '', phone: '' });
            setNewCustomerErrors({});
            setCustomerTab('existing');
        } catch (createError) {
            const message = createError.message || 'Unable to create customer.';
            toast.error(message);
            const lower = message.toLowerCase();
            if (lower.includes('email')) {
                setNewCustomerErrors({ email: message });
                setDuplicateCustomer(true);
            } else if (lower.includes('phone')) {
                setNewCustomerErrors({ phone: message });
                setDuplicateCustomer(true);
            } else {
                setCustomerError(message);
            }
        } finally {
            setCreatingCustomer(false);
        }
    };

    const addProduct = () => {
        if (!selectedProduct) return;
        const available = Number(selectedProduct.stockQuantity) || 0;
        if (selectedProduct.inStock === false || available < Number(quantity)) {
            const message = `Only ${available} unit(s) are currently available.`;
            setError(message);
            toast.error(message);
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
            stockQuantity: available,
        }]);
        setSelectedProduct(null);
        setVariant('');
        setQuantity(1);
        setError('');
    };

    const updateItemQuantity = (key, nextQuantity) => {
        setItems(current => current.map(item => {
            if (item.key !== key) return item;
            const cap = Math.max(item.stockQuantity || 1, 1);
            return {
                ...item,
                quantity: Math.min(Math.max(Number(nextQuantity) || 1, 1), cap),
            };
        }));
    };

    const removeItem = key => {
        setItems(current => current.filter(item => item.key !== key));
    };

    const validateForm = () => {
        const errors = {};
        const summary = [];

        if (!customer) {
            summary.push({ key: 'customer', message: 'Select or create a customer first.' });
        }
        if (items.length === 0) {
            summary.push({ key: 'items', message: 'Add at least one product to the order.' });
        }

        const checkAddress = (address, kind, label) => {
            REQUIRED_ADDRESS_FIELDS.forEach(key => {
                if (!String(address[key] || '').trim()) {
                    const fieldLabel = (ADDRESS_FIELDS.find(([field]) => field === key) || [])[1] || key;
                    const message = `${label}: ${fieldLabel} is required`;
                    errors[`${kind}-${key}`] = message;
                    summary.push({ key: `${kind}-${key}`, message });
                }
            });
        };

        checkAddress(shippingAddress, 'shipping', 'Shipping address');
        if (!sameBillingAddress) checkAddress(billingAddress, 'billing', 'Billing address');

        if (String(shippingAddress.phone || '').trim() && !PHONE_PATTERN.test(normalizePhone(shippingAddress.phone))) {
            const message = 'Enter a valid 10-digit phone number';
            errors['shipping-phone'] = message;
            summary.push({ key: 'shipping-phone', message: `Shipping address: ${message}` });
        }

        setFieldErrors(errors);
        setErrorSummary(summary);
        return summary.length === 0;
    };

    const handleSubmit = async event => {
        event.preventDefault();
        setError('');
        if (!validateForm()) {
            toast.error('Please fix the highlighted fields.');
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
            const message = createError.message || 'Unable to create the order.';
            setError(message);
            toast.error(message);
        } finally {
            setSaving(false);
        }
    };

    const stockForSelection = Number(selectedProduct?.stockQuantity) || 0;

    return (
        <Modal
            isOpen
            size="wide"
            title="Create manual order"
            onClose={onClose}
            dirty={dirty}
            submitting={saving}
            bodyClassName="order-popup-body"
            footer={null}
        >
            <form
                ref={formRef}
                onSubmit={handleSubmit}
                className="order-popup"
                aria-label="Create manual order form"
                noValidate
            >
                <div className="order-popup-main">
                    {errorSummary.length > 0 && (
                        <div className="order-error-summary" role="alert">
                            <p>Please fix the following before creating the order:</p>
                            <ul>
                                {errorSummary.map(entry => (
                                    <li key={entry.key}>
                                        <a href={`#field-${entry.key}`} onClick={event => {
                                            event.preventDefault();
                                            document.getElementById(`field-${entry.key}`)?.focus();
                                        }}>
                                            {entry.message}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <section className="order-card order-card--customer" aria-labelledby="order-section-customer">
                        <div className="order-card-head">
                            <span className="order-card-index" aria-hidden="true">1</span>
                            <div>
                                <span className="order-card-kicker">
                                    <UserRound size={14} strokeWidth={2} aria-hidden="true" />
                                    Customer
                                </span>
                                <h3 id="order-section-customer">Who is this order for?</h3>
                            </div>
                        </div>

                        <div className="order-segmented" role="tablist" aria-label="Customer type">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={customerTab === 'existing'}
                                className={customerTab === 'existing' ? 'is-active' : ''}
                                onClick={() => setCustomerTab('existing')}
                            >
                                Existing customer
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={customerTab === 'new'}
                                className={customerTab === 'new' ? 'is-active' : ''}
                                onClick={startNewCustomer}
                            >
                                New customer
                            </button>
                        </div>

                        {customerTab === 'existing' ? (
                            customer ? (
                                <div className="order-customer-chip">
                                    <span className="order-avatar" aria-hidden="true">{initials(customer.fullName)}</span>
                                    <div className="order-customer-chip-body">
                                        <strong>{customer.fullName}</strong>
                                        <span>{customer.phone}</span>
                                        <span>{customer.email}</span>
                                    </div>
                                    <button type="button" className="btn btn-outline btn-small" onClick={clearCustomer}>
                                        Change
                                    </button>
                                </div>
                            ) : (
                                <div className="order-customer-search">
                                    <label className="order-field" htmlFor="field-customer-search">
                                        Search by name, phone or email
                                        <span className="order-input-with-icon">
                                            <Search size={16} strokeWidth={2} aria-hidden="true" />
                                            <input
                                                id="field-customer-search"
                                                type="search"
                                                value={customerSearch}
                                                onChange={event => setCustomerSearch(event.target.value)}
                                                placeholder="Start typing a customer..."
                                                autoComplete="off"
                                            />
                                        </span>
                                    </label>
                                    {customers.length > 0 && (
                                        <div className="order-search-results" role="listbox" aria-label="Customer results">
                                            {customers.map(result => (
                                                <button
                                                    type="button"
                                                    role="option"
                                                    aria-selected="false"
                                                    key={result.id}
                                                    onClick={() => chooseCustomer(result)}
                                                >
                                                    <span className="order-avatar order-avatar--small" aria-hidden="true">
                                                        {initials(result.fullName)}
                                                    </span>
                                                    <span className="order-result-body">
                                                        <strong>{result.fullName}</strong>
                                                        <span>{result.phone}{result.email ? ` · ${result.email}` : ''}</span>
                                                    </span>
                                                    <StatusBadge status={result.status || 'active'} />
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )
                        ) : (
                            <div className="order-new-customer">
                                <div className="order-form-grid">
                                    <label className="order-field" htmlFor="field-new-fullName">
                                        Full name
                                        <input
                                            id="field-new-fullName"
                                            value={newCustomer.fullName}
                                            onChange={event => setNewCustomer(value => ({ ...value, fullName: event.target.value }))}
                                            aria-invalid={newCustomerErrors.fullName ? 'true' : undefined}
                                            aria-describedby={newCustomerErrors.fullName ? 'error-new-fullName' : undefined}
                                        />
                                        {newCustomerErrors.fullName && (
                                            <span className="order-field-error" id="error-new-fullName">{newCustomerErrors.fullName}</span>
                                        )}
                                    </label>
                                    <label className="order-field" htmlFor="field-new-phone">
                                        Phone
                                        <input
                                            id="field-new-phone"
                                            value={newCustomer.phone}
                                            onChange={event => setNewCustomer(value => ({ ...value, phone: event.target.value }))}
                                            aria-invalid={newCustomerErrors.phone ? 'true' : undefined}
                                            aria-describedby={newCustomerErrors.phone ? 'error-new-phone' : undefined}
                                        />
                                        {newCustomerErrors.phone && (
                                            <span className="order-field-error" id="error-new-phone">{newCustomerErrors.phone}</span>
                                        )}
                                    </label>
                                    <label className="order-field order-field--wide" htmlFor="field-new-email">
                                        Email (optional)
                                        <input
                                            id="field-new-email"
                                            type="email"
                                            value={newCustomer.email}
                                            onChange={event => setNewCustomer(value => ({ ...value, email: event.target.value }))}
                                            aria-invalid={newCustomerErrors.email ? 'true' : undefined}
                                            aria-describedby={newCustomerErrors.email ? 'error-new-email' : undefined}
                                        />
                                        {newCustomerErrors.email && (
                                            <span className="order-field-error" id="error-new-email">{newCustomerErrors.email}</span>
                                        )}
                                    </label>
                                </div>
                                {duplicateCustomer && (
                                    <p className="order-duplicate">
                                        A customer with these details already exists.
                                        <button type="button" className="btn btn-outline btn-small" onClick={useExistingCustomer}>
                                            Use existing customer
                                        </button>
                                    </p>
                                )}
                                <button
                                    type="button"
                                    className="btn btn-outline"
                                    onClick={handleCreateCustomer}
                                    disabled={creatingCustomer}
                                >
                                    {creatingCustomer ? 'Saving…' : 'Save customer'}
                                </button>
                            </div>
                        )}

                        {customerError && <p className="admin-alert" role="alert">{customerError}</p>}
                        {!customer && (
                            <p className="order-hint" id="field-customer">
                                Choose an existing customer or add a new one before creating the order.
                            </p>
                        )}
                    </section>

                    <section className="order-card" aria-labelledby="order-section-addresses">
                        <div className="order-card-head">
                            <span className="order-card-index" aria-hidden="true">2</span>
                            <div>
                                <span className="order-card-kicker">Addresses</span>
                                <h3 id="order-section-addresses">Where should it ship?</h3>
                            </div>
                        </div>

                        <ManualOrderAddress
                            title="Shipping address"
                            legend="Shipping address"
                            prefix="shipping"
                            address={shippingAddress}
                            errors={fieldErrors}
                            onChange={next => {
                                setShippingAddress(next);
                                Object.keys(fieldErrors).forEach(key => {
                                    if (key.startsWith('shipping-')) clearFieldError(key);
                                });
                            }}
                            savedAddresses={savedAddresses}
                            selectedAddressId={shippingAddressSelection}
                            onSavedSelect={id => applySavedAddress(id, 'shipping')}
                        />

                        <label className="order-checkbox">
                            <input
                                type="checkbox"
                                checked={sameBillingAddress}
                                onChange={event => setSameBillingAddress(event.target.checked)}
                            />
                            Billing same as shipping
                        </label>

                        {!sameBillingAddress && (
                            <ManualOrderAddress
                                title="Billing address"
                                legend="Billing address"
                                prefix="billing"
                                address={billingAddress}
                                errors={fieldErrors}
                                onChange={next => {
                                    setBillingAddress(next);
                                    Object.keys(fieldErrors).forEach(key => {
                                        if (key.startsWith('billing-')) clearFieldError(key);
                                    });
                                }}
                                savedAddresses={savedAddresses}
                                selectedAddressId={billingAddressSelection}
                                onSavedSelect={id => applySavedAddress(id, 'billing')}
                            />
                        )}
                    </section>

                    <section className="order-card" aria-labelledby="order-section-items">
                        <div className="order-card-head">
                            <span className="order-card-index" aria-hidden="true">3</span>
                            <div>
                                <span className="order-card-kicker">Items</span>
                                <h3 id="order-section-items">What are they buying?</h3>
                            </div>
                        </div>

                        <div className="order-product-search">
                            <label className="order-field" htmlFor="field-product-search">
                                Search products
                                <span className="order-input-with-icon">
                                    <Search size={16} strokeWidth={2} aria-hidden="true" />
                                    <input
                                        id="field-product-search"
                                        type="search"
                                        value={productSearch}
                                        onChange={event => setProductSearch(event.target.value)}
                                        placeholder="Product name or SKU..."
                                    />
                                </span>
                            </label>
                            <label className="order-field" htmlFor="field-product-category">
                                Category
                                <select
                                    id="field-product-category"
                                    value={category}
                                    onChange={event => setCategory(event.target.value)}
                                >
                                    <option value="">All categories</option>
                                    {categories.map(value => <option key={value} value={value}>{value}</option>)}
                                </select>
                            </label>
                        </div>

                        <div className="order-product-results" role="listbox" aria-label="In-stock products">
                            {inStockProducts.map(product => {
                                const stock = Number(product.stockQuantity) || 0;
                                const sizes = Array.isArray(product.sizes) && product.sizes.length
                                    ? product.sizes.join(', ')
                                    : Object.keys(product.sizePricing || {}).join(', ');
                                return (
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={selectedProduct?.id === product.id ? 'true' : 'false'}
                                        key={product.id}
                                        className={selectedProduct?.id === product.id ? 'is-selected' : ''}
                                        onClick={() => {
                                            setSelectedProduct(product);
                                            const nextVariants = product.sizes?.length
                                                ? product.sizes
                                                : Object.keys(product.sizePricing || {});
                                            setVariant(String(nextVariants[0] || ''));
                                            setQuantity(1);
                                        }}
                                    >
                                        <span className="order-result-body">
                                            <strong>{product.name}</strong>
                                            <span>{sizes || 'Standard'} · {money(product.price)}</span>
                                        </span>
                                        <span className={`order-stock-badge${stock < LOW_STOCK_THRESHOLD ? ' is-low' : ''}`}>
                                            {stock} in stock
                                        </span>
                                    </button>
                                );
                            })}
                            {inStockProducts.length === 0 && (
                                <p className="order-empty-inline">No in-stock products match this search.</p>
                            )}
                        </div>

                        {selectedProduct && (
                            <div className="order-add-product">
                                {availableVariants.length > 0 && (
                                    <label className="order-field" htmlFor="field-variant">
                                        Size
                                        <select id="field-variant" value={variant} onChange={event => setVariant(event.target.value)}>
                                            {availableVariants.map(value => (
                                                <option key={value} value={value}>
                                                    {value} · {money(selectedProduct.sizePricing?.[value] ?? selectedProduct.price)}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                <div className="order-field">
                                    <span id="quantity-label">Quantity</span>
                                    <div className="order-stepper" role="group" aria-labelledby="quantity-label">
                                        <button
                                            type="button"
                                            aria-label="Decrease quantity"
                                            onClick={() => setQuantity(value => Math.max(Number(value) - 1, 1))}
                                            disabled={Number(quantity) <= 1}
                                        >
                                            <Minus size={14} strokeWidth={2} aria-hidden="true" />
                                        </button>
                                        <input
                                            id="field-quantity"
                                            aria-label="Quantity"
                                            type="number"
                                            min="1"
                                            max={stockForSelection || 1}
                                            value={quantity}
                                            onChange={event => setQuantity(event.target.value)}
                                        />
                                        <button
                                            type="button"
                                            aria-label="Increase quantity"
                                            onClick={() => setQuantity(value => Math.min(Number(value) + 1, stockForSelection || 1))}
                                            disabled={Number(quantity) >= stockForSelection}
                                        >
                                            <Plus size={14} strokeWidth={2} aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <span className={`order-stock-note${stockForSelection < LOW_STOCK_THRESHOLD ? ' is-low' : ''}`}>
                                    {stockForSelection < LOW_STOCK_THRESHOLD ? 'Low stock: ' : 'Available: '}
                                    {stockForSelection}
                                </span>
                                <button type="button" className="btn btn-outline" onClick={addProduct}>
                                    Add product
                                </button>
                            </div>
                        )}

                        {error && (
                            <p className="order-field-error" role="alert">{error}</p>
                        )}

                        {items.length === 0 ? (
                            <div className="order-items-empty" id="field-items">
                                <p>No items yet</p>
                                <span>Search above and add products to build this order.</span>
                            </div>
                        ) : (
                            <div className="order-items-wrap">
                                <table className="order-items-table">
                                    <thead>
                                        <tr>
                                            <th scope="col">Product</th>
                                            <th scope="col">Size</th>
                                            <th scope="col">Qty</th>
                                            <th scope="col">Unit price</th>
                                            <th scope="col">Line total</th>
                                            <th scope="col"><span className="order-sr-only">Remove</span></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {items.map(item => (
                                            <tr key={item.key}>
                                                <td data-label="Product">{item.productName}</td>
                                                <td data-label="Size">{item.size}</td>
                                                <td data-label="Qty">
                                                    <div className="order-stepper order-stepper--small">
                                                        <button
                                                            type="button"
                                                            aria-label={`Decrease quantity for ${item.productName}`}
                                                            onClick={() => updateItemQuantity(item.key, item.quantity - 1)}
                                                            disabled={item.quantity <= 1}
                                                        >
                                                            <Minus size={12} strokeWidth={2} aria-hidden="true" />
                                                        </button>
                                                        <span aria-label={`Quantity for ${item.productName}`}>{item.quantity}</span>
                                                        <button
                                                            type="button"
                                                            aria-label={`Increase quantity for ${item.productName}`}
                                                            onClick={() => updateItemQuantity(item.key, item.quantity + 1)}
                                                            disabled={item.quantity >= (item.stockQuantity || 1)}
                                                        >
                                                            <Plus size={12} strokeWidth={2} aria-hidden="true" />
                                                        </button>
                                                    </div>
                                                </td>
                                                <td data-label="Unit price">{money(item.unitPrice)}</td>
                                                <td data-label="Line total">{money(item.unitPrice * item.quantity)}</td>
                                                <td data-label="Remove">
                                                    <button
                                                        type="button"
                                                        className="order-remove"
                                                        aria-label={`Remove ${item.productName}`}
                                                        onClick={() => removeItem(item.key)}
                                                    >
                                                        <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    <section className="order-card" aria-labelledby="order-section-payment">
                        <div className="order-card-head">
                            <span className="order-card-index" aria-hidden="true">4</span>
                            <div>
                                <span className="order-card-kicker">Payment and notes</span>
                                <h3 id="order-section-payment">How are they paying?</h3>
                            </div>
                        </div>

                        <div className="order-form-grid">
                            <label className="order-field" htmlFor="field-discount">
                                Discount
                                <span className="order-currency-input">
                                    <span aria-hidden="true">₹</span>
                                    <input id="field-discount" type="number" min="0" step="0.01" value={discount} onChange={event => setDiscount(event.target.value)} />
                                </span>
                            </label>
                            <label className="order-field" htmlFor="field-tax">
                                Tax
                                <span className="order-currency-input">
                                    <span aria-hidden="true">₹</span>
                                    <input id="field-tax" type="number" min="0" step="0.01" value={tax} onChange={event => setTax(event.target.value)} />
                                </span>
                            </label>
                            <label className="order-field" htmlFor="field-shipping">
                                Shipping
                                <span className="order-currency-input">
                                    <span aria-hidden="true">₹</span>
                                    <input id="field-shipping" type="number" min="0" step="0.01" value={shipping} onChange={event => setShipping(event.target.value)} />
                                </span>
                            </label>
                            <label className="order-field" htmlFor="field-payment-method">
                                Payment method
                                <select id="field-payment-method" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>
                                    <option value="cod">Cash on delivery</option>
                                    <option value="upi">UPI</option>
                                    <option value="bank_transfer">Bank transfer</option>
                                    <option value="online">Online payment</option>
                                    <option value="cash">Cash</option>
                                    <option value="other">Other</option>
                                </select>
                            </label>
                            <label className="order-field" htmlFor="field-payment-status">
                                Payment status
                                <select id="field-payment-status" value={paymentStatus} onChange={event => setPaymentStatus(event.target.value)}>
                                    <option value="unpaid">Unpaid</option>
                                    <option value="paid">Paid</option>
                                </select>
                            </label>
                            <label className="order-field" htmlFor="field-payment-reference">
                                Payment reference
                                <input id="field-payment-reference" value={paymentReference} onChange={event => setPaymentReference(event.target.value)} />
                            </label>
                            <label className="order-field" htmlFor="field-shipping-method">
                                Shipping method
                                <input id="field-shipping-method" value={shippingMethod} onChange={event => setShippingMethod(event.target.value)} />
                            </label>
                            <label className="order-field" htmlFor="field-order-status">
                                Order status
                                <select id="field-order-status" value={status} onChange={event => setStatus(event.target.value)}>
                                    {['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'].map(value => (
                                        <option key={value} value={value}>{value}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="order-field order-field--wide" htmlFor="field-customer-note">
                                Customer note
                                <textarea id="field-customer-note" rows={2} value={customerNote} onChange={event => setCustomerNote(event.target.value)} />
                            </label>
                            <label className="order-field order-field--wide" htmlFor="field-internal-notes">
                                Internal notes
                                <textarea id="field-internal-notes" rows={2} value={notes} onChange={event => setNotes(event.target.value)} />
                            </label>
                        </div>
                    </section>
                </div>

                <aside className={`order-summary${summaryOpen ? ' is-open' : ''}`} aria-label="Order summary">
                    <div className="order-summary-head">
                        <h3>Order summary</h3>
                        <button
                            type="button"
                            className="order-summary-toggle"
                            aria-expanded={summaryOpen}
                            onClick={() => setSummaryOpen(value => !value)}
                        >
                            Details
                            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                        </button>
                    </div>

                    <div className="order-summary-breakdown">
                        <div><span>Items</span><strong>{itemCount}</strong></div>
                        <div><span>Subtotal</span><strong>{money(estimatedSubtotal)}</strong></div>
                        <div><span>Discount</span><strong>− {money(discountValue)}</strong></div>
                        <div><span>Tax</span><strong>{money(taxValue)}</strong></div>
                        <div><span>Shipping</span><strong>{money(shippingValue)}</strong></div>
                    </div>

                    <div className="order-summary-total">
                        <span>Total</span>
                        <strong>{money(estimatedTotal)}</strong>
                    </div>

                    <div className="order-summary-status">
                        <span>Payment</span>
                        <StatusBadge
                            status={paymentStatus === 'paid' ? 'active' : 'inactive'}
                            label={paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                        />
                    </div>

                    <button
                        type="submit"
                        className="btn btn-primary order-summary-submit"
                        disabled={saving}
                    >
                        {saving ? 'Creating order…' : 'Create order'}
                    </button>

                    {error && <p className="order-field-error" role="alert">{error}</p>}

                    <p className="order-summary-note">
                        Prices, stock and totals are validated by the server.
                    </p>
                </aside>
            </form>
        </Modal>
    );
}
