# Inventory update — December 4, 2026

Deployment target: existing checkout Lambda and database-implementation Amplify branch. Preserve main. No schema, seed, or resource configuration changes.

Correction now sets an absolute balance in usage units, including zero. The ledger records the signed difference. The client sends expectedBalance; the server rejects stale counts and preserves idempotent retries after subsequent stock consumption. Restock continues to convert purchase units. Deploy the backend before the web client; an older client cannot submit a Correction without expectedBalance and receives a validation error.

Balances use a responsive card grid and omit unnecessary trailing decimal zeros. Movement history uses server-side pagination (10/25/50/100, default 25), stable date/name/method sorting, and method filtering across the full ledger. Lambda forwards raw query parameters to the manager inventory reader. Customer-linked cancellation returns are grouped with customer orders and also show the employee when present.

Verification before rollout: 49 backend tests, frontend and backend builds, frontend lint, and desktop/mobile browser fixture checks passed. No live inventory adjustment is required for deployment verification.

Rollback: backend/dist/inventory-rollback/checkout-api.zip holds the previous live package. Restore the previous web release and backend together if needed; the new client relies on the new backend response and Correction contract. Existing ledger entries remain valid signed movements.

Deployment completed: checkout Lambda reported Successful with package SHA-256 PX0lGNZlS9XLXKoE1kDeth53/i9Ee+Ahc2p/hy7kyHM=. Amplify job 30 built, deployed, and verified commit 4b75b6e successfully on database-implementation.

Read-only direct Lambda invocations using an existing manager mapping returned 200 for default paging, page 2, name sorting, method sorting, and employee/customer filters, and 400 for an unsupported page size. The default response contained 25 of 118 movements and 17 ingredient balances at verification time. No stock writes were performed. The private temporary S3 deployment object was removed.

A fresh hosted browser loaded /assets/index-vs4cTHSH.js with the new inventory UI, rendered all six customer menu cards without page errors, and redirected anonymous inventory access to Staff sign-in. Interactive signed-in hosted inventory acceptance and a live correction write were not exercised; the correction transaction and UI behavior were covered by the automated tests and browser fixtures recorded above. Main was not changed.
