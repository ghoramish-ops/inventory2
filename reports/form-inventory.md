# Form Inventory

| Form | Route / Modal | Fields & Validation | API Endpoint | Status |
| --- | --- | --- | --- | --- |
| New product | Quick add / `/products` | SKU, name, category, brand, supplier, cost, retail, initial qty | `POST /api/products` | Verified |
| Edit product | `/products` modal | Name, cost, retail, reorder point | `PATCH /api/products/:id` | Verified |
| New category | `/categories` modal | Name, description, color | `POST /api/categories` | Verified |
| New brand | `/brands` modal | Name, country, since year | `POST /api/brands` | Verified |
| New variant / edit qty | `/variants` modal | Family, SKU, size, colour, qty | `POST /api/variants`, `PATCH /api/variants/:id` | Verified |
| Stock transfer | Quick add / `/movements` | Product, from WH, to WH, qty >= 1 | `POST /api/movements/transfer` | Verified |
| Count & adjust | `/movements` tab | Product, WH, new qty, note | `POST /api/movements/adjust` | Verified |
| POS checkout | `/pos` ticket panel | Warehouse, customer, items, discount, charge | `POST /api/sales` | Verified |
| New customer | Quick add / `/customers` | Name, valid email, account type, city | `POST /api/customers` | Verified |
| New quote | Quick add / `/quotes` | Customer name, description, total | `POST /api/quotes` | Verified |
| New return | `/returns` modal | Customer, product, warehouse, qty, reason | `POST /api/returns` | Verified |
| New purchase order | Quick add / `/purchases` | Supplier, warehouse, items summary, units, cost | `POST /api/purchases` | Verified |
| New supplier | Quick add / `/suppliers` | Name, contact, email, city, lead time | `POST /api/suppliers` | Verified |
| Settings Profile | `/settings` | Full name, role, work email | `PATCH /api/settings` | Verified |
| Settings Company | `/settings` | Company name, tax rate, threshold days | `PATCH /api/settings` | Verified |
| Settings Notifications | `/settings` | 3 boolean toggles | `PATCH /api/settings` | Verified |
| Login / Registration | Removed | Must not exist | None | Verified |
