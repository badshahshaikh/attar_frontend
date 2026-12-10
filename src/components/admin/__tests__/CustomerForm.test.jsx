import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CustomerForm from '../CustomerForm';
import Modal from '../Modal';

const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    onSubmit: vi.fn(),
    submitting: false
};

const renderForm = (props = {}) => {
    const onSubmit = props.onSubmit ?? defaultProps.onSubmit;
    const submitting = props.submitting ?? defaultProps.submitting;
    const primaryLabel = props.initialValues?.id ? 'Save Customer' : 'Create Customer';
    const formRef = { current: null };
    return {
        ...render(
            <Modal isOpen title={primaryLabel} onClose={defaultProps.onClose} onPrimary={() => formRef.current?.requestSubmit()} primaryLabel={primaryLabel} submitting={submitting}>
                <CustomerForm ref={formRef} {...defaultProps} {...props} onSubmit={onSubmit} />
            </Modal>
        ),
        onSubmit,
        formRef
    };
};

describe('CustomerForm — validation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders all required fields with labels', () => {
        renderForm();

        expect(screen.getByLabelText('Full Name *')).toBeInTheDocument();
        expect(screen.getByLabelText('Email (optional)')).toBeInTheDocument();
        expect(screen.getByLabelText('Phone *')).toBeInTheDocument();
        expect(screen.getByLabelText('Password *')).toBeInTheDocument();
        expect(screen.getByLabelText('Confirm Password *')).toBeInTheDocument();
    });

    it('shows inline errors when required fields are empty on blur', async () => {
        renderForm();

        fireEvent.blur(screen.getByLabelText('Full Name *'));
        await waitFor(() => expect(screen.getByText('Full name is required')).toBeInTheDocument());

        fireEvent.blur(screen.getByLabelText('Phone *'));
        await waitFor(() => expect(screen.getByText('Phone number is required')).toBeInTheDocument());

        fireEvent.blur(screen.getByLabelText('Password *'));
        await waitFor(() => expect(screen.getByText('Password is required')).toBeInTheDocument());

        fireEvent.blur(screen.getByLabelText('Confirm Password *'));
        await waitFor(() => expect(screen.getByText('Passwords do not match')).toBeInTheDocument());
    });

    it('validates email format', async () => {
        renderForm();

        const emailInput = screen.getByLabelText('Email (optional)');
        fireEvent.change(emailInput, { target: { value: 'not-an-email' } });
        fireEvent.blur(emailInput);

        await waitFor(() => expect(screen.getByText('Enter a valid email address')).toBeInTheDocument());
    });

    it('validates phone format', async () => {
        renderForm();

        const phoneInput = screen.getByLabelText('Phone *');
        fireEvent.change(phoneInput, { target: { value: '123' } });
        fireEvent.blur(phoneInput);

        await waitFor(() => expect(screen.getByText('Enter a valid 10-digit phone number')).toBeInTheDocument());
    });

    it('accepts phone with +91 prefix', async () => {
        renderForm();

        const phoneInput = screen.getByLabelText('Phone *');
        fireEvent.change(phoneInput, { target: { value: '+91 98765 43210' } });
        fireEvent.blur(phoneInput);

        await waitFor(() => expect(screen.queryByText('Enter a valid 10-digit phone number')).not.toBeInTheDocument());
    });

    it('validates password minimum length', async () => {
        renderForm();

        const passwordInput = screen.getByLabelText('Password *');
        fireEvent.change(passwordInput, { target: { value: 'short1' } });
        fireEvent.blur(passwordInput);

        await waitFor(() => expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument());
    });

    it('validates password contains letter and number', async () => {
        renderForm();

        const passwordInput = screen.getByLabelText('Password *');
        fireEvent.change(passwordInput, { target: { value: 'passwordonly' } });
        fireEvent.blur(passwordInput);

        await waitFor(() => expect(screen.getByText('Password must contain at least one letter and one number')).toBeInTheDocument());

        fireEvent.change(passwordInput, { target: { value: '12345678' } });
        fireEvent.blur(passwordInput);

        await waitFor(() => expect(screen.getByText('Password must contain at least one letter and one number')).toBeInTheDocument());
    });

    it('validates password confirmation match', async () => {
        renderForm();

        const passwordInput = screen.getByLabelText('Password *');
        const confirmInput = screen.getByLabelText('Confirm Password *');

        fireEvent.change(passwordInput, { target: { value: 'password123' } });
        fireEvent.blur(passwordInput);

        fireEvent.change(confirmInput, { target: { value: 'different456' } });
        fireEvent.blur(confirmInput);

        await waitFor(() => expect(screen.getByText('Passwords do not match')).toBeInTheDocument());
    });

    it('hides password fields and clears errors when "Send invite later" is checked', async () => {
        renderForm();

        fireEvent.blur(screen.getByLabelText('Password *'));
        await waitFor(() => expect(screen.getByText('Password is required')).toBeInTheDocument());

        const checkbox = screen.getByRole('checkbox', { name: /Customer will set a password later/ });
        fireEvent.click(checkbox);

        expect(screen.queryByLabelText('Password *')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Confirm Password *')).not.toBeInTheDocument();

        await waitFor(() => expect(screen.queryByText('Password is required')).not.toBeInTheDocument());
        await waitFor(() => expect(screen.queryByText('Passwords do not match')).not.toBeInTheDocument());
    });

    it('submits form data when valid', async () => {
        const { onSubmit } = renderForm();

        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'ZZ Test New Customer' } });
        fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'zztest@example.com' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.change(screen.getByLabelText('Password *'), { target: { value: 'password123' } });
        fireEvent.change(screen.getByLabelText('Confirm Password *'), { target: { value: 'password123' } });

        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'ZZ Test New Customer',
                email: 'zztest@example.com',
                phone: '9876543210',
                password: 'password123'
            }));
        });
    });

    it('submits without password when "Send invite later" is checked', async () => {
        const { onSubmit } = renderForm();

        fireEvent.click(screen.getByRole('checkbox', { name: /Customer will set a password later/ }));
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'test@example.com' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });

        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'Test User',
                email: 'test@example.com',
                phone: '9876543210',
                password: undefined
            }));
        });
    });

    it('allows a customer without email or a password', async () => {
        const { onSubmit } = renderForm();

        fireEvent.click(screen.getByRole('checkbox', { name: /Customer will set a password later/ }));
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'No Email Customer' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'No Email Customer',
                email: '',
                phone: '9876543210',
                password: undefined
            }));
        });
    });

    it('requires complete address details when an optional address is started', async () => {
        const { onSubmit } = renderForm();

        fireEvent.click(screen.getByRole('checkbox', { name: /Customer will set a password later/ }));
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.change(screen.getByLabelText('Billing street address'), { target: { value: '12 Market Road' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        expect(await screen.findByText('Billing address requires street, city, state and postal code')).toBeInTheDocument();
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('edits an existing customer without requiring a password', async () => {
        const { onSubmit } = renderForm({
            initialValues: {
                id: 7,
                fullName: 'Existing Customer',
                email: '',
                phone: '9876543210',
                alternatePhone: '',
                notes: '',
                status: 'active',
                billingAddress: null,
                shippingAddress: null
            }
        });

        fireEvent.click(screen.getByRole('button', { name: 'Save Customer' }));
        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'Existing Customer',
                phone: '9876543210',
                status: 'active'
            }));
        });
    });

    it('disables submit button while submitting', async () => {
        renderForm({ submitting: true });

        expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    });

    it('does not call onSubmit when validation fails', async () => {
        const { onSubmit } = renderForm();

        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => expect(onSubmit).not.toHaveBeenCalled());
    });

    it('closes on cancel button', async () => {
        renderForm();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('closes on overlay click when not submitting', async () => {
        renderForm();

        fireEvent.click(document.querySelector('.admin-popup-backdrop'));
        expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('trims and lowercases email on submit', async () => {
        const { onSubmit } = renderForm();

        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: '  TEST@EXAMPLE.COM  ' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.change(screen.getByLabelText('Password *'), { target: { value: 'password123' } });
        fireEvent.change(screen.getByLabelText('Confirm Password *'), { target: { value: 'password123' } });

        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledWith(
                expect.objectContaining({ email: 'test@example.com' })
            );
        });
    });

    describe('"Same as billing"', () => {
        it('defaults shipping to billing and disables shipping fields', () => {
            renderForm();

            expect(screen.getByRole('checkbox', { name: /Shipping address same as billing/ })).toBeChecked();
            expect(screen.getByLabelText('Shipping street address')).toBeDisabled();
        });

        it('mirrors billing into shipping when "same as billing" is on', async () => {
            renderForm();

            expect(screen.getByRole('checkbox', { name: /Shipping address same as billing/ })).toBeChecked();
            expect(screen.getByLabelText('Shipping street address')).toBeDisabled();

            fireEvent.click(screen.getByRole('checkbox', { name: /Shipping address same as billing/ }));
            expect(screen.getByLabelText('Shipping street address')).not.toBeDisabled();

            fireEvent.click(screen.getByRole('checkbox', { name: /Shipping address same as billing/ }));
            expect(screen.getByLabelText('Shipping street address')).toBeDisabled();
        });
    });

    describe('server 409 errors', () => {
        it('shows EMAIL_TAKEN under the email field', async () => {
            renderForm({ submitError: 'A customer with this email already exists' });

            const emailField = screen.getByLabelText('Email (optional)');
            await waitFor(() =>
                expect(emailField.closest('.admin-field').querySelector('.admin-field-error')).toHaveTextContent('A customer with this email already exists')
            );
        });

        it('shows PHONE_TAKEN under the phone field', async () => {
            renderForm({ submitError: 'A customer with this phone number already exists' });

            const phoneField = screen.getByLabelText('Phone *');
            await waitFor(() =>
                expect(phoneField.closest('.admin-field').querySelector('.admin-field-error')).toHaveTextContent('A customer with this phone number already exists')
            );
        });
    });
});
