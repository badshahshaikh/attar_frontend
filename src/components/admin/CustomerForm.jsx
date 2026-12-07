import React, { useState } from 'react';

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

export default function CustomerForm({
    isOpen,
    onClose,
    onSubmit,
    submitting,
    submitError = '',
    initialValues = EMPTY_FORM
}) {
    const isEditing = Boolean(initialValues.id);
    const [formData, setFormData] = useState(() => ({
        ...EMPTY_FORM,
        ...initialValues
    }));
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});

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
        const newValue = type === 'checkbox' ? checked : value;

        setFormData(prev => ({ ...prev, [name]: newValue }));

        if (touched[name]) {
            const error = validateField(name, newValue);
            setErrors(prev => ({ ...prev, [name]: error }));
        }
    };

    const handleBlur = (event) => {
        const { name, value } = event.target;
        setTouched(prev => ({ ...prev, [name]: true }));
        const error = validateField(name, value);
        setErrors(prev => ({ ...prev, [name]: error }));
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
        for (const [type, address] of Object.entries({
            billingAddress: 'Billing',
            shippingAddress: 'Shipping'
        })) {
            const values = formData[type];
            const hasAddress = Object.entries(values || {}).some(([field, value]) => (
                field !== 'country' && String(value || '').trim()
            ));
            if (hasAddress && (!values.line1 || !values.city || !values.state || !values.postalCode)) {
                newErrors[type] = `${address} address requires street, city, state and postal code`;
                hasErrors = true;
            }
        }

        setErrors(newErrors);
        setTouched({
            fullName: true,
            email: true,
            phone: true,
            password: !isEditing,
            confirmPassword: !isEditing
        });

        return !hasErrors;
    };

    const handleSubmit = (event) => {
        event.preventDefault();

        if (!validateAll()) return;

        const submitData = {
            fullName: formData.fullName.trim(),
            email: formData.email.trim().toLowerCase(),
            phone: formData.phone.trim(),
            alternatePhone: formData.alternatePhone.trim(),
            notes: formData.notes.trim(),
            status: formData.status,
            billingAddress: formData.billingAddress,
            shippingAddress: formData.shippingAddress,
            ...(!isEditing ? { password: formData.sendInviteLater ? undefined : formData.password } : {})
        };

        onSubmit(submitData);
    };

    const handleSendInviteToggle = (event) => {
        const checked = event.target.checked;
        setFormData(prev => ({ ...prev, sendInviteLater: checked, password: '', confirmPassword: '' }));
        setErrors(prev => ({ ...prev, password: '', confirmPassword: '' }));
    };

    if (!isOpen) return null;

    return (
        <div
            className="admin-modal-overlay"
            onClick={event => {
                if (event.target === event.currentTarget && !submitting) onClose();
            }}
        >
            <div
                className="admin-modal customer-form-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="customer-form-title"
                aria-describedby="customer-form-desc"
            >
                <div className="admin-modal-header">
                    <h2 id="customer-form-title">{isEditing ? 'Edit Customer' : 'Add Customer'}</h2>
                    <button
                        type="button"
                        className="admin-modal-close"
                        onClick={onClose}
                        disabled={submitting}
                        aria-label="Close"
                    >
                        ×
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="admin-form">
                    {submitError && <div className="admin-alert" role="alert">{submitError}</div>}
                    <p id="customer-form-desc" className="admin-modal-text">
                        {isEditing ? 'Update customer information and addresses.' : 'Create a customer record for online or manual orders.'}
                    </p>

                    <div className="admin-form-grid">
                        <label className="admin-field admin-field-wide">
                            <span>Full Name *</span>
                            <input
                                type="text"
                                name="fullName"
                                value={formData.fullName}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting}
                                autoComplete="name"
                                autoFocus
                            />
                            {touched.fullName && errors.fullName && <span className="admin-field-error">{errors.fullName}</span>}
                        </label>

                        <label className="admin-field admin-field-wide">
                            <span>Email (optional)</span>
                            <input
                                type="email"
                                name="email"
                                value={formData.email}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting}
                                autoComplete="email"
                            />
                            {touched.email && errors.email && <span className="admin-field-error">{errors.email}</span>}
                        </label>

                        <label className="admin-field admin-field-wide">
                            <span>Phone *</span>
                            <input
                                type="tel"
                                name="phone"
                                value={formData.phone}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting}
                                autoComplete="tel"
                                placeholder="+91 98765 43210"
                            />
                            {touched.phone && errors.phone && <span className="admin-field-error">{errors.phone}</span>}
                        </label>

                        <label className="admin-field">
                            <span>Alternate phone</span>
                            <input type="tel" name="alternatePhone" value={formData.alternatePhone} onChange={handleChange} onBlur={handleBlur} disabled={submitting} />
                            {touched.alternatePhone && errors.alternatePhone && <span className="admin-field-error">{errors.alternatePhone}</span>}
                        </label>

                        <label className="admin-field">
                            <span>Status</span>
                            <select name="status" value={formData.status} onChange={handleChange} disabled={submitting}>
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                            </select>
                        </label>

                        {!isEditing && (
                            <>
                                <label className="admin-field admin-field-wide">
                                    <span>
                                        <input
                                            type="checkbox"
                                            name="sendInviteLater"
                                            checked={formData.sendInviteLater}
                                            onChange={handleSendInviteToggle}
                                            disabled={submitting}
                                            style={{ marginRight: '8px', verticalAlign: 'middle' }}
                                        />
                                        Customer will set a password later
                                    </span>
                                </label>
                                {!formData.sendInviteLater && (
                                    <>
                                        <label className="admin-field">
                                            <span>Password *</span>
                                            <input type="password" name="password" value={formData.password} onChange={handleChange} onBlur={handleBlur} disabled={submitting} autoComplete="new-password" />
                                            {touched.password && errors.password && <span className="admin-field-error">{errors.password}</span>}
                                        </label>
                                        <label className="admin-field">
                                            <span>Confirm Password *</span>
                                            <input type="password" name="confirmPassword" value={formData.confirmPassword} onChange={handleChange} onBlur={handleBlur} disabled={submitting} autoComplete="new-password" />
                                            {touched.confirmPassword && errors.confirmPassword && <span className="admin-field-error">{errors.confirmPassword}</span>}
                                        </label>
                                    </>
                                )}
                            </>
                        )}

                        {['billingAddress', 'shippingAddress'].map((type) => (
                            <fieldset className="admin-field admin-field-wide" key={type}>
                                <legend>{type === 'billingAddress' ? 'Billing address (optional)' : 'Shipping address (optional)'}</legend>
                                <div className="admin-form-grid">
                                    {[
                                        ['line1', 'Street address'],
                                        ['line2', 'Address line 2'],
                                        ['city', 'City'],
                                        ['state', 'State'],
                                        ['postalCode', 'Postal/PIN code'],
                                        ['country', 'Country']
                                    ].map(([field, label]) => (
                                        <label className="admin-field" key={field}>
                                            <span>{label}{['line1', 'city', 'state', 'postalCode'].includes(field) ? ' *' : ''}</span>
                                            <input
                                                value={formData[type]?.[field] || ''}
                                                aria-label={`${type === 'billingAddress' ? 'Billing' : 'Shipping'} ${label.toLowerCase()}`}
                                                onChange={(event) => setFormData((previous) => ({
                                                    ...previous,
                                                    [type]: { ...previous[type], [field]: event.target.value }
                                                }))}
                                                maxLength={field === 'postalCode' ? 10 : field === 'country' ? 50 : undefined}
                                                disabled={submitting}
                                                autoComplete={field === 'postalCode' ? 'postal-code' : undefined}
                                            />
                                        </label>
                                    ))}
                                </div>
                                {errors[type] && <span className="admin-field-error">{errors[type]}</span>}
                            </fieldset>
                        ))}

                        <label className="admin-field admin-field-wide">
                            <span>Customer notes</span>
                            <textarea name="notes" value={formData.notes} onChange={handleChange} disabled={submitting} rows={3} maxLength={2000} />
                        </label>
                    </div>

                    <div className="admin-modal-actions">
                        <button
                            type="button"
                            className="btn btn-outline"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={submitting}
                        >
                            {submitting ? (isEditing ? 'Saving...' : 'Creating...') : (isEditing ? 'Save Customer' : 'Create Customer')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
