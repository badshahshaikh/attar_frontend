/**
 * productConstants.js - Product-related constants
 * 
 * Centralized constants to avoid duplication across components.
 */

export const SIZE_KEYS = ['3ml', '6ml', '12ml', '50ml', '100ml'];
export const FRAGRANCE_FAMILIES = ['Oud', 'Musk', 'Amber', 'Shamama', 'Floral', 'French', 'Khas', 'Dehn Al Oud'];
export const IMPORT_HEADERS = ['name', 'sku', 'brand', 'fragranceType', '3ml', '6ml', '12ml', '50ml', '100ml'];

export const EMPTY_PRODUCT = {
    name: '',
    sku: '',
    category: 'Attar',
    fragranceType: '',
    brand: '',
    price: '',
    originalPrice: '',
    stockQuantity: 0,
    longevity: '',
    rating: 0,
    reviews: 0,
    sizes: '',
    sizePricing: [],
    topNotes: '',
    heartNotes: '',
    baseNotes: '',
    description: '',
    fullDescription: '',
    sku: '',
    salePrice: '',
    status: 'active',
    weight: '',
    dimensions: '{}',
    seo: '{}',
    attributes: '{}',
    tags: '[]',
    options: '[]',
    variants: '[]',
    inStock: true,
    isNew: false,
    isBestSeller: false,
    isExclusive: false,
    featured: false,
    imageUrl: '',
    imageUrls: []
};
