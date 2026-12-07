# Generic product architecture

## Current contract

The catalog is stored in `products`; category is currently a text value and
fragrance-specific fields (`fragrance_type`, notes, `sizes`, and
`size_pricing`) coexist with common product data. The product API uses
camelCase JSON at `GET/POST /api/products` and `GET/PUT /api/products/:id`.
The storefront reads those products, selects a legacy size, and submits only
product ID, size, and quantity to checkout. The backend recalculates prices and
reserves stock before inserting order items. Order items already snapshot the
product name and unit price.

## Target model

Keep the existing product row and legacy fragrance fields as a compatibility
surface. Add common SKU/sale-price/status/logistics/SEO fields, a JSON object
for category-specific attributes, and configurable product options and
variants. A variant is a sellable option combination with its own identifier,
SKU, prices, stock, barcode, weight, images, and status. Products without
variants continue using product-level price and stock; legacy fragrance sizes
continue using `sizes` and `size_pricing`.

Categories remain managed through the existing catalog API. Attribute and
option definitions are product data rather than application-wide
category-specific conditions, so new categories can be added without
changing product persistence or checkout logic.

## Safe rollout

1. Apply `ms_fragrance_backend/migrations/002_generic_products.sql`. It is
   additive and idempotent: existing product/order identifiers and legacy
   columns are unchanged, existing orders receive empty variant snapshots, and
   existing products retain their data.
2. Deploy API and admin changes. Existing clients can continue sending legacy
   fields; omitted generic fields receive defaults.
3. Enable generic options/variants in the storefront. Checkout still verifies
   variant identifier, price, status, and inventory from the database, and
   snapshots selected variant details on each new order.
4. Migrate catalog data incrementally by editing products. Do not rewrite
   existing order lines or infer variants for historical orders.

Rollback is safe before any new variants are sold: old code ignores the new
columns. After variant orders exist, retain the additive columns and order
snapshots even if the UI is rolled back, so historical order details remain
available.

## API additions

Product payloads may include `sku`, `salePrice`, `status`, `weight`,
`dimensions`, `seo`, `attributes`, `options`, and `variants`. `attributes` is
an arbitrary JSON object; `options` is an array of `{name, values}`; and
`variants` is an array of sellable variant objects. Checkout accepts an
optional `variantId` alongside the existing legacy `size` and `quantity`.
Public product lists and product-detail reads expose only active products;
admin catalog browsing uses the authenticated `/api/products/admin` routes so
inactive and draft products remain manageable.
