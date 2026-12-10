import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import Modal from '../Modal';

describe('Modal (shared pop-up pattern)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const renderModal = (props = {}) => render(<Modal title="Add Customer" onClose={props.onClose ?? vi.fn()} {...props} />);

    it('renders a labelled, modal dialog', () => {
        renderModal();

        const dialog = screen.getByRole('dialog', { name: 'Add Customer' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(screen.getByRole('button', { name: 'Close dialog' })).toBeInTheDocument();
    });

    it('calls onClose on close button, Escape and backdrop click', () => {
        const onClose = vi.fn();
        const { unmount: unmount1 } = renderModal({ onClose });

        fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        unmount1();

        const { unmount: unmount2 } = renderModal({ onClose });
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(2);
        unmount2();

        const { unmount: unmount3 } = renderModal({ onClose });
        fireEvent.click(screen.getByTestId('modal-backdrop'));
        expect(onClose).toHaveBeenCalledTimes(3);
        unmount3();
    });

    it('moves focus into the dialog on open', () => {
        renderModal();

        const dialog = screen.getByRole('dialog');
        expect(dialog.contains(document.activeElement)).toBe(true);
    });

    it('traps focus inside the dialog with Tab', () => {
        renderModal();

        const dialog = screen.getByRole('dialog');
        const focusables = Array.from(dialog.querySelectorAll('button, [href], input, select, textarea'));
        if (!focusables.length) return;
        focusables[0].focus();
        focusables[focusables.length - 1].focus();
        fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: false });
        expect(document.activeElement).toBe(focusables[0]);

        focusables[0].focus();
        fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(focusables[focusables.length - 1]);
    });

    it('restores focus to the previously focused element on close', () => {
        const host = document.createElement('button');
        host.type = 'button';
        document.body.appendChild(host);
        host.focus();

        const { unmount } = renderModal();
        act(() => unmount());

        expect(document.activeElement).toBe(host);
        document.body.removeChild(host);
    });

    it('locks body scroll while open and restores it on close', () => {
        const { unmount } = renderModal();

        expect(document.documentElement.style.overflow).toBe('hidden');
        expect(document.body.style.overflow).toBe('hidden');

        act(() => unmount());

        expect(document.documentElement.style.overflow).toBe('');
        expect(document.body.style.overflow).toBe('');
    });

    it('disables the primary button while submitting', () => {
        renderModal({ submitting: true, primaryLabel: 'Create Customer' });

        const primary = screen.getByRole('button', { name: 'Saving…' });
        expect(primary).toBeDisabled();
    });

    it('calls onPrimary when the primary button is clicked', () => {
        const onPrimary = vi.fn();
        renderModal({ onPrimary, primaryLabel: 'Create Customer' });

        fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));
        expect(onPrimary).toHaveBeenCalledTimes(1);
    });

    describe('unsaved-changes confirm (dirty)', () => {
        it('does not close on close button when dirty; shows confirm pane', () => {
            const onClose = vi.fn();
            renderModal({ dirty: true, onClose });

            fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
            expect(onClose).not.toHaveBeenCalled();
            expect(screen.getByText('You have unsaved changes. Discard them?')).toBeInTheDocument();
        });

        it('does not close on Escape when dirty', () => {
            const onClose = vi.fn();
            renderModal({ dirty: true, onClose });

            fireEvent.keyDown(document, { key: 'Escape' });
            expect(onClose).not.toHaveBeenCalled();
        });

        it('closes on "Discard changes" and stays open on "Keep editing"', () => {
            const onClose = vi.fn();
            renderModal({ dirty: true, onClose });

            fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
            fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
            expect(onClose).not.toHaveBeenCalled();
            expect(screen.queryByText('You have unsaved changes. Discard them?')).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
            fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
            expect(onClose).toHaveBeenCalledTimes(1);
        });
    });
});
