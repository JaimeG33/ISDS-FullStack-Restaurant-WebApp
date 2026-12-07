# Reports: inventory usage, sales reports and CSV exports

Branch: `reports-enhancements` (from `database-implementation`). No schema, seed, grant, or API Gateway changes.

## What changed

| File | Change |
| --- | --- |
| `backend/src/manager.ts` | Added `inventoryUsage()` behind the existing `GET /api/manager/inventory` route when `section=usage`. Extracted the shared Pacific date range logic from `sales()` into `businessRange()` and moved `sqlTime` to module scope. `sales()` behavior is unchanged. |
| `backend/test/inventory-usage.test.ts` | New tests: Pacific to UTC range conversion, daylight saving boundary, and rejection of missing, reversed, invalid, or oversized ranges without querying. |
| `frontend/src/pages/staff/InventoryUsageReport.tsx` | New report card with From and Through dates, an activity filter, Refresh, and CSV export. |
| `frontend/src/pages/staff/ManagerSales.tsx` | Renders the new cards on the Reports section only. Sales summary CSV now includes every summary line plus sales by day. Best sellers and Most requested changes each have an Export CSV. `Sale` type exported with `placedAt` (already returned by the sales API). |
| `frontend/src/pages/staff/SalesReports.tsx` | New frontend only reports, each with Export CSV: Item sales, Cancelled orders, Sales by hour, and Open orders aging (loads its own past year of orders so stuck orders always show). |
| `frontend/src/lib/csv.ts` | Shared CSV download helper that quotes commas, quotes and line breaks. |

## Request

`GET /api/manager/inventory?section=usage&start=YYYY-MM-DD&end=YYYY-MM-DD`

Dates are inclusive Pacific business dates, up to one year. The response lists each active ingredient (and any inactive ingredient with movements in the range) with current balance and totals of `CheckoutConsumption`, `CancellationReturn`, `Restock`, `Correction`, any other movement type, and the net change. The query reads only tables and columns the manager inventory listing already reads.

## Deployment order

The sales reports and CSV changes are frontend only. Only the Inventory usage card depends on the Lambda update below.


1. Package and publish the checkout Lambda (`npm run package:checkout`). Until then, the current Lambda rejects `section=usage` with "Invalid inventory section." and the new card shows that message.
2. Merge to `database-implementation` so Amplify rebuilds the site.

Verification before rollout: 67 backend tests, frontend lint, frontend and backend builds, and the API fetch script tests passed locally.
