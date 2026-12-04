# Menu rollout

Keep main unchanged. Keep demo enrollment limited to the class environment. A self-enrolled manager can publish shared changes.

## Database

Pause manager menu writes, preserve the previous web build and both Lambda packages, and back up TheBurgerLab before running the menu-layout migration once as owner. MySQL DDL commits independently. Stop on the first error and inspect actual tables before retrying. Verify zero missing assignments, six products at the December 3 baseline, one primary per product, category order and both revision rows. Check the catalog reader can read both new tables. The checkout writer already has schema-wide data access.

## API and web cutover

Keep legacy writes paused. Deploy the packaged catalog and checkout functions together during the cutover. Add JWT routes on the existing manager integration with matching Lambda invoke permissions. GET paths under /api/manager/menu are overview, items/{id}, images and ingredients. POST paths are items/{id}, order and categories. Retire the old menu POST. Verify unauthorized rejection, both public revision responses and the manager overview before publishing database-implementation with the current branch environment. Refresh existing browser tabs. Keep demo enrollment unchanged.

Verify independent All and category ordering, multiple memberships, hidden items, restored categories, unchanged open carts after display edits, stock checks and prior receipts. Compare two manager drafts and verify stale saves preserve the losing draft. Run approved mixed traffic at 6, 15 and 30 users and record calls, latency, throttles, concurrency, database connections and refresh delay. Restore test arrangements.

## Recovery

Pause writes again. Restore both Lambda builds, previous routes and previous web build together. Use menu-layout-rollback.sql to synchronize legacy primary labels and invalidate caches. Keep the additive tables. Reconcile any subsequent legacy edits before switching forward. Recover from the reviewed backup if the migration damaged original data, accounting for intervening orders.
