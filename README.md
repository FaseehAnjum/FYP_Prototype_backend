# Prototype Backend

Lightweight Express + MongoDB API for the barcode-based logistics tracking prototype.

## Setup

```bash
cd prototype/backend
npm install
copy .env.example .env        # Windows;  on macOS/Linux: cp .env.example .env
# Edit .env if needed (defaults already point to the demo Atlas DB and ImgBB key).
node seedAdmin.js             # creates admin@proto.local / admin123
npm run dev                   # http://localhost:4000
```

## API quick reference

| Method | Endpoint | Who | Description |
|---|---|---|---|
| POST | `/api/auth/register` | public | `{name,email,password,role}` → `{token,user}` |
| POST | `/api/auth/login` | public | `{email,password}` → `{token,user}` |
| GET  | `/api/auth/me` | user | current user |
| GET  | `/api/users?role=...` | user | list users (filter by role for dropdowns) |
| POST | `/api/products` | user | multipart: `image`, `productName`, `route` (JSON array of user ids), `baseCodAmount` |
| GET  | `/api/products/mine` | user | products I'm involved in |
| GET  | `/api/products/:idOrCode` | user | by `tempId` or `barcode` |
| POST | `/api/products/:idOrCode/receive` | next hop | intermediate hop accepts custody |
| POST | `/api/products/:idOrCode/deliver` | final receiver | `{otp}` → marks paid + creates receipt |
| GET  | `/api/receipts/mine` | user | my receipts |
| GET  | `/api/receipts/:id` | user | one receipt |

## Roles

`admin`, `distributor`, `subDistributor`, `endUser`.

Self-register is allowed for any role in this prototype (kept simple for the demo).

## Barcode rule

- Every product gets a `tempId` like `TMP-2026-XXXXXX` at creation.
- The first time a **distributor** takes custody, the system generates the official `barcode` (`PRD-2026-XXXXXX`).
- Subsequent distributors **cannot** overwrite the barcode.
- Lookups accept either `tempId` or `barcode`.

## Payment rule

`finalCodAmount = baseCodAmount × max(1, numberOfSubDistributorHops)`
