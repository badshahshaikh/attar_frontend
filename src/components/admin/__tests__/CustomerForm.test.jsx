import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CustomerForm from '../CustomerForm';

const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    onSubmit: vi.fn(),
    submitting: false
};

describe('CustomerForm — validation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const renderForm = (props = {}) => render(<CustomerForm {...defaultProps} {...props} />);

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

        // Full Name
        fireEvent.blur(screen.getByLabelText('Full Name *'));
        await waitFor(() => expect(screen.getByText('Full name is required')).toBeInTheDocument());

        // Phone
        fireEvent.blur(screen.getByLabelText('Phone *'));
        await waitFor(() => expect(screen.getByText('Phone number is required')).toBeInTheDocument());

        // Password
        fireEvent.blur(screen.getByLabelText('Password *'));
        await waitFor(() => expect(screen.getByText('Password is required')).toBeInTheDocument());

        // Confirm Password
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

        // First trigger password errors
        fireEvent.blur(screen.getByLabelText('Password *'));
        await waitFor(() => expect(screen.getByText('Password is required')).toBeInTheDocument());

        // Check the checkbox
        const checkbox = screen.getByRole('checkbox', { name: /Customer will set a password later/ });
        fireEvent.click(checkbox);

        // Password fields should be hidden
        expect(screen.queryByLabelText('Password *')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Confirm Password *')).not.toBeInTheDocument();

        // Errors should be cleared
        await waitFor(() => expect(screen.queryByText('Password is required')).not.toBeInTheDocument());
        await waitFor(() => expect(screen.queryByText('Passwords do not match')).not.toBeInTheDocument());
    });

    it('submits form data when valid', async () => {
        renderForm();

        // Fill valid data
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'test@example.com' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.change(screen.getByLabelText('Password *'), { target: { value: 'password123' } });
        fireEvent.change(screen.getByLabelText('Confirm Password *'), { target: { value: 'password123' } });

        // Submit
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(defaultProps.onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'Test User',
                email: 'test@example.com',
                phone: '9876543210',
                password: 'password123'
            }));
        });
    });

    it('submits without password when "Send invite later" is checked', async () => {
        renderForm();

        // Check the checkbox first
        fireEvent.click(screen.getByRole('checkbox', { name: /Customer will set a password later/ }));

        // Fill valid data (no password)
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'test@example.com' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });

        // Submit
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(defaultProps.onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'Test User',
                email: 'test@example.com',
                phone: '9876543210',
                password: undefined
            }));
        });
    });

    it('allows a customer without email or a password', async () => {
        renderForm();
        fireEvent.click(screen.getByRole('checkbox', { name: /Customer will set a password later/ }));
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'No Email Customer' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(defaultProps.onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'No Email Customer',
                email: '',
                phone: '9876543210',
                password: undefined
            }));
        });
    });

    it('requires complete address details when an optional address is started', async () => {
        renderForm();
        fireEvent.click(screen.getByRole('checkbox', { name: /Customer will set a password later/ }));
        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.change(screen.getByLabelText('Billing street address'), { target: { value: '12 Market Road' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        expect(await screen.findByText('Billing address requires street, city, state and postal code')).toBeInTheDocument();
        expect(defaultProps.onSubmit).not.toHaveBeenCalled();
    });

    it('edits an existing customer without requiring a password', async () => {
        renderForm({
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
            expect(defaultProps.onSubmit).toHaveBeenCalledWith(expect.objectContaining({
                fullName: 'Existing Customer',
                phone: '9876543210',
                status: 'active'
            }));
        });
    });

    it('disables submit button while submitting', async () => {
        renderForm({ submitting: true });

        expect(screen.getByRole('button', { name: 'Creating...' })).toBeDisabled();
    });

    it('does not call onSubmit when validation fails', async () => {
        renderForm();

        // Submit without filling anything
        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => expect(defaultProps.onSubmit).not.toHaveBeenCalled());
    });

    it('closes on cancel button', async () => {
        renderForm();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('closes on overlay click when not submitting', async () => {
        renderForm();

        fireEvent.click(document.querySelector('.admin-modal-overlay'));
        expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('trims and lowercases email on submit', async () => {
        renderForm();

        fireEvent.change(screen.getByLabelText('Full Name *'), { target: { value: 'Test User' } });
        fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: '  TEST@EXAMPLE.COM  ' } });
        fireEvent.change(screen.getByLabelText('Phone *'), { target: { value: '9876543210' } });
        fireEvent.change(screen.getByLabelText('Password *'), { target: { value: 'password123' } });
        fireEvent.change(screen.getByLabelText('Confirm Password *'), { target: { value: 'password123' } });

        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

        await waitFor(() => {
            expect(defaultProps.onSubmit).toHaveBeenCalledWith(
                expect.objectContaining({ email: 'test@example.com' })
            );
        });
    });
});
