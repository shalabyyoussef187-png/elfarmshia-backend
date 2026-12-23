# elfarmshia-backend

API for pharmashia.store.

## Order rules

- An order is rejected when any line's product has `isAvailable = false`
  ("المنتج ده مش متوفر حالياً"), even if the product still has stock.
- Stock is checked per line: `product.quantity >= requested quantity`.
- Both `POST /api/orders` and `POST /api/orders/cart` apply the same rules.
