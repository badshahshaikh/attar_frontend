import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useToast } from './ToastContext';

const PHONE_PATTERN = /^[6-9]\d{9}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;
const EMPTY_ADDRESS = {
    fullName: '',
    phone: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India'
};
const EMPTY_FORM = {
    fullName: '',
    email: '',
    phone: '',
    alternatePhone: '',
    password: '',
    confirmPassword: '',
    sendInviteLater: false,
    status: 'active',
    notes: '',
    billingAddress: { ...EMPTY_ADDRESS },
    shippingAddress: { ...EMPTY_ADDRESS }
};

const ADDRESS_FIELDS = [
    ['line1', 'Street address'],
    ['line2', 'Address line 2'],
    ['city', 'City'],
    ['state', 'State'],
    ['postalCode', 'Postal/PIN code'],
    ['country', 'Country']
];

const FORM_FIELDS = [
    'fullName', 'email', 'phone', 'alternatePhone', 'status', 'notes',
    'billingAddress', 'shippingAddress'
];

function isAddressPartiallyFilled(address) {
    return Object.entries(address || {}).some(([field, value]) => (
        field !== 'country' && String(value || '').trim()
    ));
}

function computeDirty(current, initial) {
    if (!current || !initial) return false;
    for (const field of FORM_FIELDS) {
        if (JSON.stringify(current[field]) !== JSON.stringify(initial[field])) return true;
    }
    return false;
}

const FIELD_ID = (prefix, field) => `${prefix}-${field}`;

const CustomerForm = React.forwardRef(function CustomerForm({
    isOpen = true,
    onClose: _onClose,
    onSubmit,
    submitting = false,
    submitError = '',
    initialValues = EMPTY_FORM,
    onDirtyChange
}, ref) {
    const toast = useToast();
    const isEditing = Boolean(initialValues.id);
    const formRef = useRef(null);
    const [formData, setFormData] = useState(() => ({
        ...EMPTY_FORM,
        ...initialValues
    }));
    const [sameAsBilling, setSameAsBilling] = useState(true);
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});
    const dirtyRef = useRef(false);

    useImperativeHandle(ref, () => ({
        requestSubmit: () => formRef.current?.requestSubmit()
    }));

    const dirty = useMemo(() => computeDirty(formData, initialValues), [formData, initialValues]);

    useEffect(() => {
        if (dirty === dirtyRef.current) return;
        dirtyRef.current = dirty;
        if (typeof onDirtyChange === 'function') onDirtyChange(dirty);
    }, [dirty, onDirtyChange]);

    // Map server 409s (EMAIL_TAKEN / PHONE_TAKEN) onto the correct field.
    useEffect(() => {
        if (!submitError) return;
        const lower = String(submitError).toLowerCase();
        if (lower.includes('email')) {
            setErrors(prev => ({ ...prev, email: submitError }));
            setTouched(prev => ({ ...prev, email: true }));
        } else if (lower.includes('phone')) {
            setErrors(prev => ({ ...prev, phone: submitError }));
            setTouched(prev => ({ ...prev, phone: true }));
        }
    }, [submitError]);

    useEffect(() => {
        if (sameAsBilling) {
            setFormData(prev => ({ ...prev, shippingAddress: { ...prev.billingAddress } }));
        }
    }, [sameAsBilling]);

    const validateField = (name, value) => {
        const trimmed = typeof value === 'string' ? value.trim() : value;

        switch (name) {
            case 'fullName':
                if (!trimmed) return 'Full name is required';
                if (trimmed.length > 120) return 'Full name is too long';
                return '';

            case 'email':
                if (!trimmed) return '';
                if (!EMAIL_PATTERN.test(trimmed.toLowerCase())) return 'Enter a valid email address';
                return '';

            case 'phone':
                if (!trimmed) return 'Phone number is required';
                const digits = String(trimmed).replace(/\D/g, '');
                const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
                if (!PHONE_PATTERN.test(national)) return 'Enter a valid 10-digit phone number';
                return '';

            case 'alternatePhone':
                if (!trimmed) return '';
                if (!PHONE_PATTERN.test(String(trimmed).replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''))) {
                    return 'Enter a valid 10-digit phone number';
                }
                return '';

            case 'password':
                if (isEditing || formData.sendInviteLater) return '';
                if (!trimmed) return 'Password is required';
                if (trimmed.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
                if (!/[a-zA-Z]/.test(trimmed) || !/\d/.test(trimmed)) return 'Password must contain at least one letter and one number';
                return '';

            case 'confirmPassword':
                if (isEditing || formData.sendInviteLater) return '';
                if (!trimmed) return 'Passwords do not match';
                if (trimmed !== formData.password) return 'Passwords do not match';
                return '';

            default:
                return '';
        }
    };

    const handleChange = (event) => {
        const { name, value, type, checked } = event.target;
        if (!name) return;
        const newValue = type === 'checkbox' ? checked : value;

        setFormData(prev => ({ ...prev, [name]: newValue }));

        if (touched[name]) {
            const error = validateField(name, newValue);
            setErrors(prev => ({ ...prev, [name]: error }));
        }
    };

    const handleBlur = (event) => {
        const { name, value } = event.target;
        if (!name) return;
        setTouched(prev => ({ ...prev, [name]: true }));
        const error = validateField(name, value);
        setErrors(prev => ({ ...prev, [name]: error }));
    };

    const handleToggleStatus = (event) => {
        setFormData(prev => ({ ...prev, status: event.target.checked ? 'active' : 'inactive' }));
    };

    const handleSendInviteToggle = (event) => {
        const checked = event.target.checked;
        setFormData(prev => ({ ...prev, sendInviteLater: checked, password: '', confirmPassword: '' }));
        setErrors(prev => ({ ...prev, password: '', confirmPassword: '' }));
    };

    const handleBillingChange = (field, event) => {
        setFormData(prev => {
            const next = { ...prev, billingAddress: { ...prev.billingAddress, [field]: event.target.value } };
            if (sameAsBilling) next.shippingAddress = { ...next.billingAddress };
            return next;
        });
        if (touched.billingAddress) {
            const error = validateBilling();
            setErrors(prev => ({ ...prev, billingAddress: error }));
        }
    };

    const handleShippingChange = (field, event) => {
        setFormData(prev => ({ ...prev, shippingAddress: { ...prev.shippingAddress, [field]: event.target.value } }));
        if (touched.shippingAddress) {
            const error = validateShipping();
            setErrors(prev => ({ ...prev, shippingAddress: error }));
        }
    };

    const validateBilling = () => {
        const values = formData.billingAddress;
        if (!isAddressPartiallyFilled(values)) return '';
        if (!values.line1 || !values.city || !values.state || !values.postalCode) {
            return 'Billing address requires street, city, state and postal code';
        }
        return '';
    };

    const validateShipping = () => {
        const values = formData.shippingAddress;
        if (!isAddressPartiallyFilled(values)) return '';
        if (!values.line1 || !values.city || !values.state || !values.postalCode) {
            return 'Shipping address requires street, city, state and postal code';
        }
        return '';
    };

    const validateAll = () => {
        const newErrors = {};
        let hasErrors = false;

        Object.keys(formData).forEach(key => {
            if (['sendInviteLater', 'billingAddress', 'shippingAddress'].includes(key)) return;
            const error = validateField(key, formData[key]);
            if (error) {
                newErrors[key] = error;
                hasErrors = true;
            }
        });
        if (!isEditing && !formData.sendInviteLater && !formData.password) {
            newErrors.password = 'Password is required';
            hasErrors = true;
        }
        if (!sameAsBilling && isAddressPartiallyFilled(formData.shippingAddress)) {
            const error = validateShipping();
            if (error) { newErrors.shippingAddress = error; hasErrors = true; }
        }
        if (isAddressPartiallyFilled(formData.billingAddress)) {
            const error = validateBilling();
            if (error) { newErrors.billingAddress = error; hasErrors = true; }
        }

        setErrors(newErrors);
        setTouched({
            fullName: true,
            email: true,
            phone: true,
            password: !isEditing,
            confirmPassword: !isEditing,
            billingAddress: true,
            shippingAddress: !sameAsBilling
        });

        return !hasErrors;
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        if (!validateAll()) {
            toast.error('Please fix the highlighted fields.');
            return;
        }

        const submitData = {
            fullName: formData.fullName.trim(),
            email: formData.email.trim().toLowerCase(),
            phone: formData.phone.trim(),
            alternatePhone: formData.alternatePhone.trim(),
            notes: formData.notes.trim(),
            status: formData.status,
            billingAddress: formData.billingAddress,
            shippingAddress: sameAsBilling ? { ...formData.billingAddress } : formData.shippingAddress,
            ...(!isEditing ? { password: formData.sendInviteLater ? undefined : formData.password } : {})
        };

        onSubmit(submitData);
    };

    const fieldError = (name) => touched[name] && errors[name] ? errors[name] : null;

    if (!isOpen) return null;

    return (
        <form ref={formRef} onSubmit={handleSubmit} className="admin-form admin-form--plain admin-customer-form">
            {submitError && <div className="admin-alert" role="alert">{submitError}</div>}

            <div className="admin-form-section-grid admin-customer-form-grid">
                <section className="admin-form-section admin-form-section--wide" aria-labelledby="customer-section-basic">
                    <div className="admin-form-section-head">
                        <span className="admin-form-section-index" aria-hidden="true">1</span>
                        <h3 id="customer-section-basic">Basic details</h3>
                    </div>
                    <div className="admin-form-section-grid">
                        <div className="admin-field admin-field-wide">
                            <label htmlFor={FIELD_ID('customer', 'fullName')}><span>Full Name *</span></label>
                            <input
                                id={FIELD_ID('customer', 'fullName')}
                                type="text"
                                name="fullName"
                                value={formData.fullName}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting}
                                autoComplete="name"
                                aria-describedby={fieldError('fullName') ? FIELD_ID('customer', 'fullName-error') : undefined}
                            />
                            {touched.fullName && errors.fullName && (
                                <span id={FIELD_ID('customer', 'fullName-error')} className="admin-field-error">{errors.fullName}</span>
                            )}
                        </div>

                        <div className="admin-field">
                            <label htmlFor={FIELD_ID('customer', 'phone')}><span>Phone *</span></label>
                            <input
                                id={FIELD_ID('customer', 'phone')}
                                type="tel"
                                name="phone"
                                value={formData.phone}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting}
                                autoComplete="tel"
                                placeholder="+91 98765 43210"
                                aria-describedby={fieldError('phone') ? FIELD_ID('customer', 'phone-error') : undefined}
                            />
                            {touched.phone && errors.phone && (
                                <span id={FIELD_ID('customer', 'phone-error')} className="admin-field-error">{errors.phone}</span>
                            )}
                        </div>

                        <div className="admin-field">
                            <label htmlFor={FIELD_ID('customer', 'email')}><span>Email (optional)</span></label>
                            <input
                                id={FIELD_ID('customer', 'email')}
                                type="email"
                                name="email"
                                value={formData.email}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting}
                                autoComplete="email"
                                aria-describedby={fieldError('email') ? FIELD_ID('customer', 'email-error') : undefined}
                            />
                            {touched.email && errors.email && (
                                <span id={FIELD_ID('customer', 'email-error')} className="admin-field-error">{errors.email}</span>
                            )}
                        </div>

                        <div className="admin-field">
                            <label htmlFor={FIELD_ID('customer', 'alternatePhone')}><span>Alternate phone</span></label>
                            <input
                                id={FIELD_ID('customer', 'alternatePhone')}
                                type="tel"
                                name="alternatePhone"
                                value={formData.alternatePhone}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting}
                                aria-describedby={fieldError('alternatePhone') ? FIELD_ID('customer', 'alternatePhone-error') : undefined}
                            />
                            {touched.alternatePhone && errors.alternatePhone && (
                                <span id={FIELD_ID('customer', 'alternatePhone-error')} className="admin-field-error">{errors.alternatePhone}</span>
                            )}
                        </div>

                        <label className="admin-field admin-switch-field">
                            <span className="admin-switch-field__label">Status</span>
                            <span className="admin-switch-row">
                                <input
                                    type="checkbox"
                                    role="switch"
                                    aria-checked={formData.status === 'active'}
                                    checked={formData.status === 'active'}
                                    onChange={handleToggleStatus}
                                    disabled={submitting}
                                />
                                <span>{formData.status === 'active' ? 'Active' : 'Inactive'}</span>
                            </span>
                        </label>

                        {!isEditing && (
                            <>
                                <label className="admin-field admin-field-wide admin-checkbox-field">
                                    <span>
                                        <input
                                            type="checkbox"
                                            name="sendInviteLater"
                                            checked={formData.sendInviteLater}
                                            onChange={handleSendInviteToggle}
                                            disabled={submitting}
                                        />
                                        Customer will set a password later
                                    </span>
                                </label>
                                {!formData.sendInviteLater && (
                                    <>
                                        <div className="admin-field">
                                            <label htmlFor={FIELD_ID('customer', 'password')}><span>Password *</span></label>
                                            <input
                                                id={FIELD_ID('customer', 'password')}
                                                type="password"
                                                name="password"
                                                value={formData.password}
                                                onChange={handleChange}
                                                onBlur={handleBlur}
                                                disabled={submitting}
                                                autoComplete="new-password"
                                                aria-describedby={fieldError('password') ? FIELD_ID('customer', 'password-error') : undefined}
                                            />
                                            {touched.password && errors.password && (
                                                <span id={FIELD_ID('customer', 'password-error')} className="admin-field-error">{errors.password}</span>
                                            )}
                                        </div>
                                        <div className="admin-field">
                                            <label htmlFor={FIELD_ID('customer', 'confirmPassword')}><span>Confirm Password *</span></label>
                                            <input
                                                id={FIELD_ID('customer', 'confirmPassword')}
                                                type="password"
                                                name="confirmPassword"
                                                value={formData.confirmPassword}
                                                onChange={handleChange}
                                                onBlur={handleBlur}
                                                disabled={submitting}
                                                autoComplete="new-password"
                                                aria-describedby={fieldError('confirmPassword') ? FIELD_ID('customer', 'confirmPassword-error') : undefined}
                                            />
                                            {touched.confirmPassword && errors.confirmPassword && (
                                                <span id={FIELD_ID('customer', 'confirmPassword-error')} className="admin-field-error">{errors.confirmPassword}</span>
                                            )}
                                        </div>
                                    </>
                                )}
                            </>
                        )}
                    </div>
                </section>

                <section className="admin-form-section admin-form-section--wide" aria-labelledby="customer-section-billing">
                    <div className="admin-form-section-head">
                        <span className="admin-form-section-index" aria-hidden="true">2</span>
                        <h3 id="customer-section-billing">Billing address</h3>
                        <span className="admin-field-hint">Optional</span>
                    </div>
                    <div className="admin-form-section-grid">
                        {ADDRESS_FIELDS.map(([field, label]) => (
                            <label key={field} htmlFor={FIELD_ID('billing', field)}>
                                <span>{label}{['line1', 'city', 'state', 'postalCode'].includes(field) ? ' *' : ''}</span>
                                <input
                                    id={FIELD_ID('billing', field)}
                                    value={formData.billingAddress?.[field] || ''}
                                    aria-label={`Billing ${label.toLowerCase()}`}
                                    onChange={event => handleBillingChange(field, event)}
                                    maxLength={field === 'postalCode' ? 10 : field === 'country' ? 50 : undefined}
                                    disabled={submitting}
                                    autoComplete={field === 'postalCode' ? 'postal-code' : undefined}
                                />
                            </label>
                        ))}
                    </div>
                    {touched.billingAddress && errors.billingAddress && (
                        <span className="admin-field-error">{errors.billingAddress}</span>
                    )}
                </section>

                <section className="admin-form-section admin-form-section--wide" aria-labelledby="customer-section-shipping">
                    <div className="admin-form-section-head">
                        <span className="admin-form-section-index" aria-hidden="true">3</span>
                        <h3 id="customer-section-shipping">Shipping address</h3>
                        <label className="admin-checkbox-inline admin-form-section-head__toggle">
                            <input
                                type="checkbox"
                                checked={sameAsBilling}
                                onChange={event => setSameAsBilling(event.target.checked)}
                                disabled={submitting}
                            />
                            Same as billing
                        </label>
                    </div>
                    <div className="admin-form-section-grid">
                        {ADDRESS_FIELDS.map(([field, label]) => (
                            <label key={field} htmlFor={FIELD_ID('shipping', field)}>
                                <span>{label}{['line1', 'city', 'state', 'postalCode'].includes(field) ? ' *' : ''}</span>
                                <input
                                    id={FIELD_ID('shipping', field)}
                                    value={sameAsBilling ? formData.billingAddress?.[field] || '' : formData.shippingAddress?.[field] || ''}
                                    aria-label={`Shipping ${label.toLowerCase()}`}
                                    onChange={event => handleShippingChange(field, event)}
                                    disabled={submitting || sameAsBilling}
                                    autoComplete={field === 'postalCode' ? 'postal-code' : undefined}
                                />
                            </label>
                        ))}
                    </div>
                    {!sameAsBilling && touched.shippingAddress && errors.shippingAddress && (
                        <span className="admin-field-error">{errors.shippingAddress}</span>
                    )}
                </section>

                <section className="admin-form-section admin-form-section--wide" aria-labelledby="customer-section-notes">
                    <div className="admin-form-section-head">
                        <span className="admin-form-section-index" aria-hidden="true">4</span>
                        <h3 id="customer-section-notes">Notes</h3>
                        <span className="admin-field-hint">Visible to the team only</span>
                    </div>
                    <div className="admin-field">
                        <label htmlFor={FIELD_ID('customer', 'notes')}><span>Customer notes</span></label>
                        <textarea
                            id={FIELD_ID('customer', 'notes')}
                            name="notes"
                            value={formData.notes}
                            onChange={handleChange}
                            disabled={submitting}
                            rows={3}
                            maxLength={2000}
                        />
                    </div>
                </section>
            </div>
        </form>
    );
});

CustomerForm.displayName = 'CustomerForm';
export default CustomerForm;
