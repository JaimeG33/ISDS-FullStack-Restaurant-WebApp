# Inventory update — December 4, 2026

Deployment target: existing checkout Lambda and database-implementation Amplify branch. Preserve main. No schema, seed, or resource configuration changes.

Correction now sets an absolute balance in usage units, including zero. The ledger records the signed difference. The client sends expectedBalance; the server rejects stale counts and preserves idempotent retries after subsequent stock consumption. Restock continues to convert purchase units. Deploy the backend before the web client; an older client cannot submit a Correction without expectedBalance and receives a validation error.

Balances use a responsive card grid and omit unnecessary trailing decimal zeros. Movement history uses server-side pagination (10/25/50/100, default 25), stable date/name/method sorting, and method filtering across the full ledger. Lambda forwards raw query parameters to the manager inventory reader. Customer-linked cancellation returns are grouped with customer orders and also show the employee when present.

Verification before rollout: 49 backend tests, frontend and backend builds, frontend lint, and desktop/mobile browser fixture checks passed. No live inventory adjustment is required for deployment verification.

Rollback: backend/dist/inventory-rollback/checkout-api.zip holds the previous live package. Restore the previous web release and backend together if needed; the new client relies on the new backend response and Correction contract. Existing ledger entries remain valid signed movements.

Deployment completed: checkout Lambda reported Successful with package SHA-256 PX0lGNZlS9XLXKoE1kDeth53/i9Ee+Ahc2p/hy7kyHM=. Amplify job 30 built, deployed, and verified commit 4b75b6e successfully on database-implementation.

Read-only direct Lambda invocations using an existing manager mapping returned 200 for default paging, page 2, name sorting, method sorting, and employee/customer filters, and 400 for an unsupported page size. The default response contained 25 of 118 movements and 17 ingredient balances at verification time. No stock writes were performed. The private temporary S3 deployment object was removed.

A fresh hosted browser loaded /assets/index-vs4cTHSH.js with the new inventory UI, rendered all six customer menu cards without page errors, and redirected anonymous inventory access to Staff sign-in. Interactive signed-in hosted inventory acceptance and a live correction write were not exercised; the correction transaction and UI behavior were covered by the automated tests and browser fixtures recorded above. Main was not changed.


## Local optimization follow-up

Implemented after job 30; deployment verification for this follow-up is recorded below. No schema, seed, infrastructure configuration, or live stock changes.

- Existing GET /api/manager/inventory accepts section=all (default, compatible combined response), section=balances, or section=movements. Balance-only reads perform one data query; movement-only reads perform count plus page queries. Server manager authorization still precedes every request.
- POST returns movementId plus the confirmed ingredient balance and recorded movement from the same transaction. Duplicate-request recovery returns the existing movement and balance observed during recovery. Deploy backend before the new web client because the client uses this expanded response.
- A bounded memory cache reuses balances and up to 24 history pages for 30 seconds. It is keyed by the stable signed-in accountRequest object (which is tied to identity/environment), survives recreated manager workspace wrappers, and clears on explicit sign-out and manager 401/403 responses. Requests for the initial balance/history load share one transport. Individual subscribers can cancel without interrupting another subscriber; obsolete responses cannot repopulate invalidated entries.
- Paging, sorting, and filtering request movement data only. Refresh balances requests balances only. Saving updates the affected balance immediately, invalidates history and cached stock-dependent menu overview/ingredient reads, and revalidates the active history page. Unrelated image caches remain intact.
- Balance and history loading/error states are independent. Stale data can remain visible with a refresh error. Last-refreshed time describes the full balance snapshot, not an individual saved row. Focus/visibility events refresh sections older than 30 seconds without continuous polling.
- Corrections freeze expectedBalance when the ingredient/action is selected. Refreshes preserve quantity/reason and warn if that baseline changed. Use refreshed balance is an explicit review action; retries keep their original request ID and payload unless the user changes the adjustment. The server retains conflict and transaction protections.

Local verification: 58 backend/cache tests and three read/retry tests passed; frontend/backend builds, lint, and diff whitespace checks passed. A desktop/mobile StrictMode browser fixture checked one cold inventory request, zero additional reads for recent page/tab returns (including recreated workspace wrappers), targeted balance/history requests, cancellation on rapid sort changes, independent history failure, stale correction review, and ambiguous-save retry with intervening consumption. No browser errors or mobile page overflow were observed. These fixture results demonstrate request reductions; they do not establish live capacity under mixed customer/staff load. Query-plan/index analysis and live mixed-traffic testing remain deferred.


## Optimization deployment completed

Amplify job 31 built, deployed, and verified commit 0955d43 successfully on database-implementation. The existing checkout Lambda was updated first and reported Successful with package SHA-256 f9Ave9iSd4hQ8HCKrwmjTMeVgssA8AGUg8Hs/rEZfsY=. The previous job-30 backend package is retained at backend/dist/inventory-optimization-rollback/checkout-api.zip. Restore that package and the job-30 site together if rollback is needed; retain all inventory and ledger records.

Read-only direct invocations using an existing manager mapping verified the combined default response, balance-only response without history/count fields, movement-only response without ingredients, pagination, sorting and method filters. Invalid section/page-size values returned 400. At verification, the default response contained 25 of 119 movements and 17 ingredients. An anonymous HTTP inventory read returned 401. No stock writes were performed.

A fresh hosted browser verified /assets/index-Bj-JcpGL.js contains the optimization interface, rendered all six menu cards with no page errors, and redirected anonymous Inventory navigation to Staff sign-in. The 30-second cache, scoped request sharing, independent errors, draft preservation, cancellation and save/retry behavior are covered by the previously recorded unit and browser-fixture checks. Interactive authenticated hosted inventory acceptance and live mixed-traffic capacity testing were not performed.

Removed the temporary private S3 package upload. No schema, seed, infrastructure settings, or main-branch changes were made. The remote main commit remained abcec07f68baa2add1b0819f51f566ee497c88e3.
