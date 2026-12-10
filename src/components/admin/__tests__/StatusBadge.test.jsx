import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import StatusBadge from '../StatusBadge';

describe('StatusBadge', () => {
    it('renders active status with token styling', () => {
        render(<StatusBadge status="active" />);

        const badge = screen.getByText('Active');
        expect(badge).toBeInTheDocument();
        expect(badge.closest('.status-badge--active')).toBeInTheDocument();
    });

    it('renders inactive status with token styling', () => {
        render(<StatusBadge status="inactive" />);

        const badge = screen.getByText('Inactive');
        expect(badge).toBeInTheDocument();
        expect(badge.closest('.status-badge--inactive')).toBeInTheDocument();
    });

    it('falls back to default variant for unknown statuses', () => {
        render(<StatusBadge status="pending" />);

        expect(screen.getByText('Pending')).toBeInTheDocument();
        expect(document.querySelector('.status-badge--default')).toBeInTheDocument();
    });

    it('accepts a custom label', () => {
        render(<StatusBadge status="active" label="Verified" />);

        expect(screen.getByText('Verified')).toBeInTheDocument();
    });
});
