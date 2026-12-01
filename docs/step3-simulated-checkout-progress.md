# Step 3: simulated checkout progress

Updated November 30, 2026. This records the current implementation boundary and the decisions used to avoid schema and payment assumptions.

Status: database migration, limited writer, Lambda/API, and isolated frontend rollout are live. Synthetic guest checkout acceptance passed. Signed-in checkout and interactive full-cart browser testing remain to be checked with a test customer session.

## Follow-up: account checkout and remembered sign-in

- The earlier checkout UI defaulted to guest even with an active Cognito session. The revised UI waits for session hydration, hides the guest choice when signed in, and submits through the JWT-protected account checkout endpoint. Signed-out visitors can still choose guest checkout or navigate to sign-in.
- The app previously put Cognito tokens in tab-scoped `sessionStorage`, which caused sign-in to disappear when that tab/browser session ended. It now uses Amplify's persistent browser storage. Cognito still issues and refreshes the tokens; the app does not implement its own password database or token issuer. The existing public client has a seven-day refresh-token lifetime. Signing out, clearing site data, private browsing, or token expiry will still require sign-in.
- This is a deliberate school-project convenience tradeoff: browser storage can be read by scripts running on the site, so a future production payment app would need a stronger session design and XSS controls. Existing tab-only sessions may require one sign-in after this storage change.

## Decisions and verified facts

- The class project uses only two fake card numbers in the browser: `0000 0000 0000 0001` approves and `0000 0000 0000 0002` declines. The browser sends only `SIM-APPROVE` or `SIM-DECLINE`; no card number, expiration, security code, or card name is sent or stored. There is no payment provider and no real charge.
- Keep the existing demo tax at 9% and preparation-time multiplier at 1.25. The backend calculates both; browser totals are never trusted.
- The live `TheBurgerLab` schema was read through the read-only schema auditor before writing the migration. MySQL has case-sensitive table names (`lower_case_table_names=0`). The exact live tables used here are `CUSTOMER`, `CUSTOMER_ORDER`, `ORDER_ITEM_LIST`, `CUSTOMIZATION_INDEX`, `PAYMENT`, and `CATALOG_VERSION`. The four order/payment ID columns do not auto-increment, so the migration adds `CHECKOUT_ID_ALLOCATOR` instead of changing foreign-key-backed keys.
- Guest orders use a random private receipt token. Only its SHA-256 hash is saved. A UUID request ID and payload hash make successful retries return the same order.
- An approved fake-card result writes the order, item and customization purchase snapshots, and `PAYMENT` row in one transaction. A declined result writes no sale. Inventory consumption and staff order-state controls remain later work.
- Preserve the existing UI layout. The new checkout is behind `VITE_ENABLE_SIMULATED_CHECKOUT=true`; the default remains `false` until the database and API are ready.

## Completed locally

- Added a server quote, fake-card checkout, guest receipt API, and frontend integration. Account checkout uses the existing Cognito JWT route and requires a matching `CUSTOMER.AuthSubjectID` profile.
- Added a migration proposal, least-privilege grant proposal, and read-only preflight query in `database/`.
- Backend tests, TypeScript build, frontend lint and build pass locally. These do not prove the live database migration or deployed API yet.
- Created encrypted RDS snapshot `burgerlab-step3-precheckout-20261130`. Confirm it is **available** before running the migration.

## Activation sequence

1. Confirm the snapshot is **available** in `us-east-2` for `isds454-burgerlab-db`.
2. In Workbench as the database admin, run `database/queries/step3-checkout-preflight.sql` and compare its exact output to the verified schema. Stop if the names, types, or keys differ.
3. Run `database/migrations/proposals/2026-11-30-simulated-checkout-foundation.sql` once. MySQL DDL commits implicitly. Check `SHOW CREATE TABLE CUSTOMER_ORDER;`, `SHOW CREATE TABLE CHECKOUT_ID_ALLOCATOR;`, and `SELECT * FROM CHECKOUT_ID_ALLOCATOR;` afterwards.
4. Replace `REPLACE_WITH_STRONG_UNIQUE_PASSWORD` locally in `database/migrations/proposals/2026-11-30-simulated-checkout-grants.sql`, then run it once as admin. Do not commit the substituted file or send the password in chat.
5. Create `burgerlab/checkout-writer` in Secrets Manager, selected Region `us-east-2`, with the same host/port/database as the existing schema-auditor secret and JSON keys `host`, `port`, `dbname`, `username`, `password`; username is `burgerlab_checkout_writer`. Keep the password only in Workbench and Secrets Manager.
6. Deploy the checkout Lambda with both the catalog-reader and checkout-writer secret permissions, add API Gateway quote, guest submit, account submit (JWT protected), and guest receipt routes, then verify CORS. Set `VITE_ENABLE_SIMULATED_CHECKOUT=true` only on the isolated Amplify branch after the API passes live tests.
7. Check approval, decline, idempotent retry, guest receipt access, account history, and database writes against the live system. Confirm a declined simulation leaves all sale tables unchanged.

## Live verification and deployment update

- The owner ran the preflight and migration. A fresh read-only auditor connection verified all three checkout columns, their two unique keys, and `CHECKOUT_ID_ALLOCATOR` exist in `TheBurgerLab` with exact expected casing. The RDS snapshot is available.
- Secrets Manager metadata confirms `burgerlab/checkout-writer` exists. The secret's non-password connection fields matched the intended endpoint and username. The first MySQL check showed only `USAGE`; the owner then applied the grant statements in Workbench. A fresh writer login verified all eight expected grants, four allocator rows, and zero-row reads on the permitted tables. No password was printed.
- Created `burgerlab-simulated-checkout-api` Lambda with its own role. It uses the existing VPC/subnets/security group and can read only the catalog reader and checkout writer secrets. API Gateway `z0l6941rtl` now routes quote, guest checkout, JWT-protected account checkout, and guest receipt to this Lambda. CORS permits the isolated frontend origin, `POST`, and the private receipt header. The temporary S3 deployment bucket was removed.
- Live public quote checks passed for a base burger ($6.49 + $0.58 tax = $7.07) and a permitted extra ($8.49 + $0.76 tax = $9.25). POST preflight returned 204; anonymous account checkout returned 401.
- The first approved API test returned 503. A local live-database reproduction showed `LAST_INSERT_ID()` arrives as a string with the configured MySQL client options. The allocator now converts and bounds-checks that result; a regression test covers string IDs. The local reproduction committed synthetic order **#1**. The redeployed API then passed decline (402), approval (200, synthetic order **#2**), same-request retry (same order), correct-token receipt (200), wrong-token receipt (404), and tampered-total rejection (409). Both test sales are for `Step3 Acceptance`, $9.25 each, with one added ingredient. The synthetic data remains for traceability.
- Commit `09a3006` was pushed to `database-implementation`; Amplify job 12 completed BUILD, DEPLOY, and VERIFY successfully. The branch now has `VITE_ENABLE_SIMULATED_CHECKOUT=true`, and a headless Edge load of its checkout route displayed the new simulated checkout empty-cart state. `main` was not changed.
- The hosted page was smoke-tested, but an interactive full-cart browser checkout and a signed-in account checkout have not yet been exercised end to end. The API guest flow, JWT rejection for anonymous account checkout, and account-path unit checks have passed. No real card number or card credentials were used.
