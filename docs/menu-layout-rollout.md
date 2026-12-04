# Menu rollout

Keep main unchanged. Keep demo enrollment limited to the class environment. A self-enrolled manager can publish shared changes.

## Database

Pause manager menu writes, preserve the previous web build and both Lambda packages, and back up TheBurgerLab before running the menu-layout migration once as owner. MySQL DDL commits independently. Stop on the first error and inspect actual tables before retrying. Verify zero missing assignments, six products at the December 3 baseline, one primary per product, category order and both revision rows. Check the catalog reader can read both new tables. The checkout writer already has schema-wide data access.

## API and web cutover

Keep legacy writes paused. Deploy the packaged catalog and checkout functions together during the cutover. Add JWT routes on the existing manager integration with matching Lambda invoke permissions. GET paths under /api/manager/menu are overview, items/{id}, images and ingredients. POST paths are items/{id}, order and categories. Retire the old menu POST. Verify unauthorized rejection, both public revision responses and the manager overview before publishing database-implementation with the current branch environment. Refresh existing browser tabs. Keep demo enrollment unchanged.

Verify independent All and category ordering, multiple memberships, hidden items, restored categories, unchanged open carts after display edits, stock checks and prior receipts. Compare two manager drafts and verify stale saves preserve the losing draft. Run approved mixed traffic at 6, 15 and 30 users and record calls, latency, throttles, concurrency, database connections and refresh delay. Restore test arrangements.

## Recovery

Pause writes again. Restore both Lambda builds, previous routes and previous web build together. Use menu-layout-rollback.sql to synchronize legacy primary labels and invalidate caches. Keep the additive tables. Reconcile any subsequent legacy edits before switching forward. Recover from the reviewed backup if the migration damaged original data, accounting for intervening orders.

## December 4, 2026 deployment

AWS login renewed and project 372684705982 confirmed. Verified the owner-applied migration against the live database. Six products have exactly one primary assignment each. Categories are Burgers, Fries, Drinks and Milkshakes in that order. Both catalog and presentation revisions exist.

Deployed catalog and checkout Lambda packages built from acad810. Both functions reported Successful and retain 512 MB. Previous packages are retained in the local temporary burgerlab-menu-rollback directory. Added seven JWT manager routes on the existing integration and scoped GET/POST Lambda invoke permissions to /api/manager/menu/*. Removed the two legacy menu routes after cutover.

Pushed acad810 to database-implementation. Amplify job 27 succeeded. Hosted menu shows six cards. An isolated temporary Cognito manager signed in through the hosted staff UI, opened every editor tab and saved Classic Cheeseburger unchanged. Desktop, tablet and phone screenshots at 1440, 820 and 390 pixels were inspected. No editor horizontal overflow was observed. Temporary Cognito users and their employee records were deleted after checks.

Live verification covered manager reads, anonymous API rejection, Cook denial through Lambda, reverse/restore All ordering, stale revision rejection, category create/rename/archive/restore, and a secondary product membership followed by restoration. Temporary categories were deleted and original memberships and ordering restored. Display-only changes preserved public_catalog revision 6.

Authenticated overview reads in staggered groups of 6, 15 and 30 all returned 200 (51 total). Client p95 was 476, 205 and 222 ms respectively.

Three-round mixed reads combined staff/orders, manager/menu/overview and public catalog/version, with five-second pauses between rounds and 120 ms staggering. Six clients made 42 requests with no errors (406 ms p95). Fifteen made 105 with no errors (225 ms p95). Thirty made 210 requests with three HTTP 429s without browser retries (165 ms p95 across all outcomes). These simulate concurrent clients using one temporary manager identity and do not establish long-duration capacity for 30 distinct users. They do not include checkout writes or reporting workload.

Available checkout Lambda metrics over the 15-minute rollout window ending 10:53 Pacific showed zero Errors and Throttles, with peak ConcurrentExecutions of 3. Metric publication can lag the final client test. Limits and memory were retained.

Uploads and Add / Delete Content remain future phases.

A repeat of the 30-client mixed run using the actual frontend apiFetch read-retry implementation completed all 210 reads successfully, with 324 ms client p95 including retry delays. The separate raw-request run above retains the observed burst-throttle evidence. The hosted unchanged-item save was rechecked, and the temporary identity was removed.
