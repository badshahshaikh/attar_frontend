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
                            processingOrders: 3,
                            shippedOrders: 4,
                            completedOrders: 5,
                            cancelledOrders: 6,
                            awaitingPaymentOrders: 7,
                            returnedOrders: 2,
                            refunds: 800,
                            refundedReturns: 3,
                            customers: 50,
                            products: 20,
                            itemsSold: 35,
                            newCustomers: 4,
                            newOrders: 1,
                        },
                        change: {
                            netRevenue: 10,
                            totalOrders: 20,
                            averageOrderValue: 5,
                            pendingOrders: -10,
                            itemsSold: 25,
                            newCustomers: 100,
                            newOrders: 100,
                            processingOrders: 50,
                            shippedOrders: 20,
                            completedOrders: 25,
                            cancelledOrders: -10,
                            awaitingPaymentOrders: 75,
                            returnedOrders: 100,
                            refunds: 20,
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
        expect(screen.getByText('New orders').parentElement.parentElement).toHaveTextContent('1');
        expect(screen.getByText('Processing orders').parentElement.parentElement).toHaveTextContent('3');
        expect(screen.getByText('Shipped orders').parentElement.parentElement).toHaveTextContent('4');
        expect(screen.getByText('Delivered orders').parentElement.parentElement).toHaveTextContent('5');
        expect(screen.getByText('Cancelled orders').parentElement.parentElement).toHaveTextContent('6');
        expect(screen.getByText('Awaiting payment').parentElement.parentElement).toHaveTextContent('7');
        expect(screen.getByText('Returned orders').parentElement.parentElement).toHaveTextContent('2');
        expect(screen.getByText('Refunds issued').parentElement.parentElement).toHaveTextContent('3 refunds');
        expect(screen.getAllByText('+25% vs previous').length).toBeGreaterThan(0);
        expect(screen.getAllByText('+100% vs previous').length).toBeGreaterThan(0);
    });
});
