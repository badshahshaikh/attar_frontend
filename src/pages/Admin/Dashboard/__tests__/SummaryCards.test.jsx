import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import SummaryCards from '../SummaryCards';

describe('SummaryCards', () => {
    it('shows the business-wide customer, product, and sales KPIs', () => {
        render(
            <SummaryCards
                compare
                resource={{
                    data: {
                        range: { from: '2026-01-01T00:00:00.000Z', to: '2026-02-01T00:00:00.000Z' },
                        current: {
                            netRevenue: 1200,
                            totalOrders: 12,
                            averageOrderValue: 100,
                            pendingOrders: 2,
                            customers: 50,
                            products: 20,
                            itemsSold: 35,
                            newCustomers: 4,
                        },
                        change: {
                            netRevenue: 10,
                            totalOrders: 20,
                            averageOrderValue: 5,
                            pendingOrders: -10,
                            itemsSold: 25,
                            newCustomers: 100,
                        },
                    },
                    loading: false,
                    error: '',
                }}
            />
        );

        expect(screen.getByText('Registered customers').parentElement.parentElement).toHaveTextContent('50');
        expect(screen.getByText('Products').parentElement.parentElement).toHaveTextContent('20');
        expect(screen.getByText('Items sold').parentElement.parentElement).toHaveTextContent('35');
        expect(screen.getByText('New customers').parentElement.parentElement).toHaveTextContent('4');
        expect(screen.getByText('+25% vs previous')).toBeInTheDocument();
        expect(screen.getByText('+100% vs previous')).toBeInTheDocument();
    });
});
