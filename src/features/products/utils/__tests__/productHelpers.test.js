import { describe, expect, it } from 'vitest';
import { formToProductPayload, productToForm } from '../productHelpers';
import { EMPTY_PRODUCT } from '../../constants/productConstants';
import { validateProductForm } from '../../validators/productValidator';

describe('generic product form data', () => {
    it('round-trips category attributes, options and sellable variants', () => {
        const product = {
            ...EMPTY_PRODUCT,
            name: 'Cotton Shirt',
            brand: 'Example',
            price: 500,
            category: 'Clothing',
            attributes: { fabric: 'Cotton' },
            options: [{ name: 'Size', values: ['S', 'M'] }],
            variants: [{
                id: 'shirt-s-black',
                sku: 'SH-S-BLK',
                optionValues: { Size: 'S', Color: 'Black' },
                price: 500,
                stockQuantity: 3,
                status: 'active',
            }],
        };
        const form = productToForm(product, EMPTY_PRODUCT);
        const payload = formToProductPayload(form);

        expect(payload.attributes).toEqual({ fabric: 'Cotton' });
        expect(payload.options).toEqual([{ name: 'Size', values: ['S', 'M'] }]);
        expect(payload.variants[0]).toMatchObject({
            id: 'shirt-s-black',
            sku: 'SH-S-BLK',
            price: 500,
            stockQuantity: 3,
        });
        expect(validateProductForm(form).isValid).toBe(true);
    });

    it('rejects invalid generic JSON fields before submitting', () => {
        const result = validateProductForm({
            ...EMPTY_PRODUCT,
            name: 'Generic item',
            brand: 'Example',
            price: 10,
            attributes: '{bad',
        });
        expect(result.isValid).toBe(false);
        expect(result.errors.attributes).toMatch(/valid JSON/);
    });
});
