import { describe, expect, it } from 'vitest';
import { cartReducer, initialState } from '../cartReducer';

describe('cart variant lines', () => {
    it('keeps variant combinations separate and refreshes their stock independently', () => {
        const shirt = {
            productId: 7,
            name: 'Cotton Shirt',
            size: '',
            quantity: 1,
            price: 500,
            inStock: true,
            stockQuantity: 4,
        };
        let state = cartReducer(initialState, {
            type: 'ADD_TO_CART',
            payload: { ...shirt, variantId: 'small-black' },
        });
        state = cartReducer(state, {
            type: 'ADD_TO_CART',
            payload: { ...shirt, variantId: 'medium-white' },
        });

        expect(state.items).toHaveLength(2);
        state = cartReducer(state, {
            type: 'REFRESH_STOCK',
            payload: [
                { productId: 7, variantId: 'small-black', inStock: true, stockQuantity: 0 },
                { productId: 7, variantId: 'medium-white', inStock: true, stockQuantity: 3 },
            ],
        });

        expect(state.items.map((item) => item.quantity)).toEqual([0, 1]);
        expect(state.items[1].inStock).toBe(true);
    });
});
