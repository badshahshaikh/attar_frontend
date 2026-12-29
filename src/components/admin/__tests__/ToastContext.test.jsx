import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider, useToast } from '../ToastContext';

function Trigger() {
    const toast = useToast();
    return (
        <>
            <button type="button" onClick={() => toast.success('Saved successfully.')}>Save</button>
            <button type="button" onClick={() => toast.error('Save failed.')}>Fail</button>
        </>
    );
}

const renderToasts = () => render(
    <ToastProvider>
        <Trigger />
    </ToastProvider>
);

describe('ToastContext (admin pop-up feedback)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('shows a success toast with role="status" that can be dismissed', () => {
        renderToasts();
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        const entry = screen.getByTestId('admin-toast');
        expect(entry).toHaveTextContent('Saved successfully.');
        expect(entry).toHaveAttribute('role', 'status');

        fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
        expect(screen.queryByTestId('admin-toast')).not.toBeInTheDocument();
    });

    it('shows an error toast with role="alert"', () => {
        renderToasts();
        fireEvent.click(screen.getByRole('button', { name: 'Fail' }));

        const entry = screen.getByTestId('admin-toast');
        expect(entry).toHaveTextContent('Save failed.');
        expect(entry).toHaveAttribute('role', 'alert');
    });

    it('auto-dismisses success toasts after the timeout', () => {
        vi.useFakeTimers();
        renderToasts();
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(screen.getByTestId('admin-toast')).toBeInTheDocument();

        act(() => { vi.advanceTimersByTime(4000); });
        expect(screen.queryByTestId('admin-toast')).not.toBeInTheDocument();
    });

    it('is a no-op without a provider (standalone page renders stay safe)', () => {
        render(<Trigger />);
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(screen.queryByTestId('admin-toast')).not.toBeInTheDocument();
    });
});
