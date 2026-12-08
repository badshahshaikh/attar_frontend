# Admin analytics

The admin dashboard reads aggregates from the protected `/api/analytics/*`
endpoints. These endpoints use the existing `orders`, `order_items`, `users`,
`products`, `returns`, and `return_refunds` tables; analytics are not calculated
by downloading order records to the browser.

## Metric definitions

- A revenue-qualifying order has `payment_status = 'paid'` and is not cancelled.
- Gross revenue sums `orders.total` for qualifying orders. The stored total
  reflects subtotal, discounts, shipping, and tax.
- Net revenue subtracts refunds recorded in the selected window (by
  `return_refunds.refunded_at`) from gross revenue for the window. A refund may
  therefore be reported in a different period than the original sale.
- Average order value is gross qualifying revenue divided by the number of
  qualifying orders. Items sold, product/category sales, and revenue trend use
  the same qualifying-order rule.
- Order status counts include all orders created in the selected window.
  New orders count the placed state. Pending fulfilment counts paid orders in
  placed, confirmed, or packed states; processing counts confirmed and packed
  states; awaiting payment counts unpaid, non-cancelled orders. Status chart
  buckets are the raw order statuses.
- Returned orders count distinct orders with returns in received, refund-pending,
  or refunded states, based on the return's creation date. Refund amount/count
  use the refund recording date.
- New customers are customer accounts created in the period. First-time and
  repeat buyers only include registered customers with qualifying orders;
  guest orders cannot be attributed to an account.
- Registered customer and catalog product cards are current totals. Inventory
  alerts are also current-state values; they are not historical snapshots.
- Comparisons use the immediately preceding window of the same duration.
  Daily/weekly/monthly/yearly series choose a granularity based on the selected
  span. Custom reporting windows are limited to 3,660 days.

## Data-source gaps and future visitor analytics

There is no visitor, traffic-source, conversion, or cart-abandonment event data
in the application database, and no analytics-provider integration is currently
configured. These metrics should remain out of the admin dashboard until an
approved source (for example, a GA4 property and server-side reporting
credentials) is configured. A follow-up integration should define event
consent/retention, attribution windows, timezone, and aggregation rules before
exposing these metrics through an admin-only API.
