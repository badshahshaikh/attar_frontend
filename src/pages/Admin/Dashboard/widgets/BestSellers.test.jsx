import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import BestSellers from './BestSellers';

describe('BestSellers', () => {
    it('can show lowest-selling products, including products with zero sales', () => {
        render(
            <BestSellers
                resource={{
                    data: {
                        best: [{ productId: 1, name: 'Popular product', quantity: 5, revenue: 500 }],
                        worst: [{ productId: 2, name: 'Unsold product', quantity: 0, revenue: 0 }],
                    },
                    loading: false,
                    error: '',
                }}
            />
        );

        fireEvent.change(screen.getByRole('combobox', { name: 'Product sales ranking' }), {
            target: { value: 'worst' },
        });

        expect(screen.getByRole('heading', { name: 'Lowest-selling products' })).toBeInTheDocument();
        expect(screen.getAllByText('Unsold product').length).toBeGreaterThan(0);
        expect(screen.queryByText('Popular product')).not.toBeInTheDocument();
    });
});
