import React, { useState, useEffect } from 'react';

const PHONE_PATTERN = /^[6-9]\d{9}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;

export default function CustomerForm({
    isOpen,
    onClose,
    onSubmit,
    submitting,
    initialValues = {}
}) {
    const [formData, setFormData] = useState({
        fullName: '',
        email: '',
        phone: '',
        password: '',
        confirmPassword: '',
        sendInviteLater: false,
        ...initialValues
    });
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});

    useEffect(() => {
        if (isOpen) {
            setFormData({
                fullName: '',
                email: '',
                phone: '',
                password: '',
                confirmPassword: '',
                sendInviteLater: false,
                ...initialValues
            });
            setErrors({});
            setTouched({});
        }
    }, [isOpen, initialValues]);

    const validateField = (name, value) => {
        const trimmed = typeof value === 'string' ? value.trim() : value;

        switch (name) {
            case 'fullName':
                if (!trimmed) return 'Full name is required';
                if (trimmed.length > 120) return 'Full name is too long';
                return '';

            case 'email':
                if (!trimmed) return 'Email is required';
                if (!EMAIL_PATTERN.test(trimmed.toLowerCase())) return 'Enter a valid email address';
                return '';

            case 'phone':
                if (!trimmed) return 'Phone number is required';
                const digits = String(trimmed).replace(/\D/g, '');
                const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
                if (!PHONE_PATTERN.test(national)) return 'Enter a valid 10-digit phone number';
                return '';

            case 'password':
                if (formData.sendInviteLater) return '';
                if (!trimmed) return 'Password is required';
                if (trimmed.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
                if (!/[a-zA-Z]/.test(trimmed) || !/\d/.test(trimmed)) return 'Password must contain at least one letter and one number';
                return '';

            case 'confirmPassword':
                if (formData.sendInviteLater) return '';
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
            if (key === 'sendInviteLater') return;
            const error = validateField(key, formData[key]);
            if (error) {
                newErrors[key] = error;
                hasErrors = true;
            }
        });

        setErrors(newErrors);
        setTouched({
            fullName: true,
            email: true,
            phone: true,
            password: true,
            confirmPassword: true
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
            password: formData.sendInviteLater ? undefined : formData.password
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
                className="admin-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="customer-form-title"
                aria-describedby="customer-form-desc"
            >
                <div className="admin-modal-header">
                    <h2 id="customer-form-title">Add Customer</h2>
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
                    <p id="customer-form-desc" className="admin-modal-text">
                        Create a new customer account. The customer will be able to sign in and place orders.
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
                            <span>Email *</span>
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

                        <label className="admin-field admin-field-wide">
                            <span>
                                Password
                                <input
                                    type="checkbox"
                                    name="sendInviteLater"
                                    checked={formData.sendInviteLater}
                                    onChange={handleSendInviteToggle}
                                    disabled={submitting}
                                    style={{ marginLeft: '8px', verticalAlign: 'middle' }}
                                />
                                {' '}Send invite later (no password)
                            </span>
                        </label>

                        <label className="admin-field admin-field-wide">
                            <span>Password *</span>
                            <input
                                type="password"
                                name="password"
                                value={formData.password}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting || formData.sendInviteLater}
                                autoComplete="new-password"
                                placeholder={formData.sendInviteLater ? 'Customer will set password via invite' : 'Min 8 chars, letter + number'}
                            />
                            {touched.password && errors.password && <span className="admin-field-error">{errors.password}</span>}
                        </label>

                        <label className="admin-field admin-field-wide">
                            <span>Confirm Password *</span>
                            <input
                                type="password"
                                name="confirmPassword"
                                value={formData.confirmPassword}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                disabled={submitting || formData.sendInviteLater}
                                autoComplete="new-password"
                            />
                            {touched.confirmPassword && errors.confirmPassword && <span className="admin-field-error">{errors.confirmPassword}</span>}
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
                            {submitting ? 'Creating...' : 'Create Customer'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
