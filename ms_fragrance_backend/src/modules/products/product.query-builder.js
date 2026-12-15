
import { QueryBuilder } from '../../shared/database/query-builder.js';

export function buildProductWhere(filters, storeId) {
    const builder = new QueryBuilder();

    // Tenant scope first (P0-05): when the repository passes a store id it
    // becomes $1 and shifts every later placeholder by one. Omitted (legacy
    // direct callers/tests) keeps the previous where/values exactly.
    if (storeId !== undefined) {
        builder.add('store_id = ?', storeId);
    }

    if (filters.includeInactive !== true) {
        builder.addRaw("status = 'active'");
    }

    // Search
    builder.addSearch(
        [
            'name',
            'sku',
            'description',
            'brand',
            'fragrance_type',
            'category'
        ],
        filters.search
    );

    builder.addIn('brand', filters.brands);

    // Multi-select filters
    builder.addIn('category', filters.categories);
    builder.addIn('fragrance_type', filters.fragranceFamily);

    // Boolean filters
    builder.addBoolean('is_best_seller', filters.isBestSeller);
    builder.addBoolean('is_exclusive', filters.isExclusive);
    builder.addBoolean('featured', filters.featured);

    // In-stock-only
    if (filters.inStockOnly === true) {
        builder.addRaw('in_stock = TRUE');
    }

    // Price range
    builder.addRange(
        'price',
        filters.minPrice,
        filters.maxPrice
    );

    // Sizes stored as PostgreSQL JSONB array
    if (filters.sizes?.length) {
        builder.addJsonbArrayOverlap('sizes', filters.sizes);
    }

    return builder.build();
}