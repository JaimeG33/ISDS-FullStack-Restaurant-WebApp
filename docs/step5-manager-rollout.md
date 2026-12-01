# Step 5 rollout and acceptance

The manager screens and application API are implemented locally. No migration or Step 5 deployment has been applied yet.

## Live prerequisites

Verify the live manager role, table identifiers and decimals, catalog revision, inventory allocator, scheduler event definer and status, and service grants. The existing checkout writer requires employee, catalog, stock, ledger, order and payment query access for manager routes. Verify that the existing records labeled in the migration correspond to the documented test purchases. Apply the reviewed proposal as database owner. Verify that the event is still enabled after its body is updated and that the kitchen principal can write ReadyAt. Orders with a historical manual Ready event are backfilled from that evidence.

Publish the checkout Lambda, then add JWT routes targeting its existing integration and scoped Lambda permissions for GET /api/manager/session, GET and POST /api/manager/menu, GET and POST /api/manager/inventory, and POST /api/manager/sales. Enable VITE_ENABLE_MANAGER on database-implementation after API checks. Deploy the branch and verify the hosted bundle. Leave main under the separate release decision.

## Live-write acceptance to approve

Use one labeled Classic Cheeseburger order and one documented temporary variant price edit, then restore the price through the manager UI. Restock one usage-unit equivalent of the selected recipe ingredient and enter an audited correction to reverse the adjustment after verifying the balance. Capture the order ID and approved stock impact before executing the test. Tag the order as a test before reconciling the Include test orders control. Verify manager and cook permissions, explicit conflict on stale catalog edit, duplicate inventory request, and previous receipts retaining purchased prices. Exercise preparing, hold, resume, Ready and pickup in independent browsers. Reconcile order, tax, payment, CSV and inventory. Use a separate approved stock fixture for the concurrent last-stock check.

## Requirements closure

- Existing live evidence covers catalog browsing, guest and account checkout, simulated payments, private history and receipts, the shared staff queue, timers, hold and resume, customer pickup, cancellation and stock reconciliation.
- Manager menu and inventory operations, reports, CSV reconciliation and interactive browser acceptance await deployment and verification.
- The approved capstone supports always-open ordering with in-app tracking. Whole-order kitchen progression supersedes item checkoffs for this release. Per-item completion timestamps and publication to main are separate follow-up decisions.
