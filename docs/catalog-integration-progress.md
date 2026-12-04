# Catalog integration progress

## Current checkpoint — November 29, 2026

Step 1, database-backed catalog integration, is implemented and accepted on the isolated `database-implementation` branch. The connection and catalog API are deployed to AWS; frontend source is committed and hosted on the test branch. `main` and the database were not changed. This file records implementation decisions and verification so later account/payment work can build on evidence instead of inferred schema details.

### Implemented

- Added fixed, explicitly named read-only catalog queries in `backend/src/full-catalog.ts`, using a repeatable-read consistent snapshot and exact `public_catalog` key. No migrations, writes, seed, table/column renames, or schema sync.
- Wired `GET /api/catalog` into the API handler, Lambda and local server; retained the existing health and connection-test routes. The route returns no-store responses and sanitized failures. It excludes associations for inactive products.
- Deployed the Lambda package and explicit API Gateway route to the existing AWS test infrastructure. Route: `GET /api/catalog`; HTTP API ID `z0l6941rtl`; Lambda `burgerlab-catalog-api`. Existing routes were preserved.
- Added a runtime-validated frontend adapter and one shared catalog fetch. Home/menu and customization now use RDS catalog data and deployed `/images/...` assets. Cart lines retain real product/variant IDs, catalog version and selection snapshots; stale, unavailable, malformed and out-of-range selections block checkout for review.
- Kept customer UI layout and styling, except for truthful loading/error states and removing simulated card entry/payment claims. The local demo receipt says “Demo order created”; checkout collects no card data and explicitly says it does not save to the database. Provider test-mode checkout remains a later step.
- Kept the old demo/cart fixtures isolated from the catalog-backed cart. No live order, account, payment or inventory writes were implemented.
- Captured live schema evidence under `database/reference/`. These files are audit evidence, not migration inputs.

### Verification completed

- AWS session was active and confirmed against account `372684705982`; no new login was needed.
- Live RDS was inspected read-only immediately before implementation: MySQL 8.4.11, `lower_case_table_names=0`, nine catalog tables, 53 columns, eight foreign keys, 18 index-column records and zero CHECK constraints. Exact DDL/metadata are captured. The reader's limited grants do not prove the wider order/account/payment schema.
- Live catalog reader returned version `1`, six products, ten variants, 17 ingredients, 27 recipes, 18 modification rules, seven image assets, six product-image links and one UI image assignment.
- AWS Lambda code hash verified at deployment as `+URwRGmLviM630JakYdmn4rQnc9NIKx2ZplSPXGr4qk=` with successful update. Unauthenticated public `GET /api/catalog` returned HTTP 200, `catalogVersion: "1"`, six products and ten variants. The route is intentionally public because the catalog is public; CORS is not authentication.
- `npm run build`, `npm run lint`, all 11 backend tests, backend bundle build, and `git diff --check` passed locally before the final checkout copy edits. Re-run before pushing those edits.
- Browser scenario previously passed removal/extras, cart persistence, changed-price blocking, outage/retry, recovery, simulated receipt and mobile overflow. Re-run after the final checkout copy edits.
- Amplify `database-implementation` job 3 (commit `99b3963`) succeeded, but predates these unpushed source changes. It is not acceptance of the current code.
- Commit `3857f0b4f1c5290bc3d6d3b116f2d3ae61793cbf` (`Implement database-backed catalog for test branch`) was pushed only to `database-implementation`. Amplify job 4 for that commit completed BUILD, DEPLOY and VERIFY successfully.
- Hosted Edge browser check passed against `https://database-implementation.d3hphetax4mmzy.amplifyapp.com`: six products, vanilla milkshake visible, fries Medium `$3.49`, Large `$3.99` in cart, `/api/catalog` HTTP 200 with `cache-control: no-store`, no page errors and no overflow at 390px.
- Local Edge browser scenario passed: extra/removal rules, cart persistence with database IDs, changed-price blocking, API outage/retry/recovery, demo order creation, and no payment card fields. Mobile 390px width passed.
- After hosted acceptance, changed only the `database-implementation` Amplify branch's `VITE_SHOW_CONNECTION_TEST` from `true` to `false`; preserved `AMPLIFY_MONOREPO_APP_ROOT`, `VITE_API_BASE_URL`, auto-build and all main-branch settings. This change is included in the next test-branch build triggered by the decision-record commit.
- Decision-record commit `fe18007191a6272d4f42d55f37e129432a09d6bc` triggered Amplify job 5; BUILD, DEPLOY and VERIFY all succeeded with the test-branch diagnostic flag false. The hosted browser acceptance check was repeated after this deploy and passed with the same six-product catalog, `$3.49` Medium / `$3.99` Large fries prices, API 200/no-store, and mobile width checks.

### Result and handoff

Step 1 is complete: the customer catalog/menu/cart/checkout recap reads from the live database via the deployed backend, with ID-based versioned carts and truthful unavailable/stale states. The isolated hosted test branch passed its browser acceptance check. Existing demo account, staff queue and simulated order records remain local prototype data; checkout creates only a local demo order and captures no card data. No order/account/payment/inventory API was added. These are the explicit boundaries for Step 2 (accounts and order foundation) and the later test-mode payment milestone.

The branch-only `VITE_SHOW_CONNECTION_TEST=false` update followed the accepted job 4 and is confirmed in job 5. The earlier `backend-integration-plan.md` is an interrupted draft; this record and the prior reviewed plan supersede its pending-verification wording, guest-first release recommendation, and ambiguous remove/extra interaction.

### Completed verification

Reconfirmed AWS identity in project 372684705982. Reconnected to the actual TheBurgerLab database using the existing catalog reader and verified TLS. Executed read-only SHOW CREATE TABLE and information_schema queries again immediately before implementation.

Confirmed MySQL 8.4.11, lower_case_table_names=0, nine catalog tables, 53 columns, eight foreign-key relationships, 18 index-column records, and no CHECK constraints. The 19 key-column records are not 19 foreign keys. Captured evidence is in database/reference/catalog-ddl-2026-11-29.json and catalog-metadata-2026-11-29.json. These are reference evidence, not migrations. Reader visibility does not establish the current wider order/account/payment schema.

### Approved decisions

- Preserve existing UI layouts, styles and imagery; replace shared mock dependencies coherently across Home, Menu, customization, cart and checkout recap.
- First milestone: GET /api/catalog, read-only consistent catalog snapshot, real-ID versioned cart, honest loading/error/empty/stale states, stable public image paths, tests and isolated branch validation.
- Preserve exact SQL identifiers and public_catalog key. No renames, reseeding, automatic schema synchronization or schema migration in this milestone.
- One shared in-memory catalog; no persistent caching or polling initially.
- Small starting prices and Medium defaults are distinct. Keep unavailable milkshake visible with ordering disabled.
- Removal clears/disables that ingredient's extras; restoring uses recipe baseline with zero extras. Save one signed delta per ingredient and enforce final quantity limits.
- Missing allergen information remains unknown. Do not present mock dietary claims as verified database data.
- Isolate legacy demo storage and demo orders. Simulated checkout remains explicitly labeled until the payment milestone.
- Provider test-mode payments are required later; customer accounts and private history are required for the initial finished capstone. Inventory consumption follows confirmed payment with durable duplicate-processing protection.
- Preserve main, existing credentials and reader permissions. Git pushes deploy Amplify frontend only; Lambda remains separately packaged/deployed.

The earlier `backend-integration-plan.md` is an interrupted draft. This record and the prior reviewed plan supersede its pending-verification wording, guest-first release recommendation, and ambiguous remove/extra interaction.

## December 4 staff menu rollout

The staff Menu redesign and relational categories are deployed on database-implementation in commit acad810, Amplify job 27. Public responses now include menu_presentation separately from checkout-sensitive public_catalog. Customer cards use database category memberships and independent All/category ordering. See docs/menu-layout-rollout.md for live verification, test limitations and rollback.

## December 4 menu options and photo uploads

Deployed the owner-applied size/type/photo schema extension, configuration editing and creation, assigned photo pools, S3 uploads and CloudFront delivery. Existing variant IDs and purchase snapshots remain intact. Calories/descriptions remain optional and employee-only. Menu quantities accept whole units while Inventory precision is unchanged. See docs/menu-options-media-rollout.md for the database structure, AWS resources, deployment evidence, verification and rollback.


## December 4 inventory deployment

Deployed counted-balance corrections, the wider balance card grid, and server-paginated stock history on database-implementation in Amplify job 30 (commit 4b75b6e). The existing checkout Lambda was updated first; no schema or seed changes were made. Read-only live inventory queries and hosted bundle/menu/sign-in checks passed. Main remains unchanged. See docs/inventory-rollout.md for verification scope and rollback.


## December 4 inventory optimization deployment

Amplify job 31 deployed commit 0955d43 on database-implementation after the checkout Lambda update. Section-specific inventory reads, bounded 30-second session caching, shared/cancellable requests, independent refresh states, targeted save results and frozen correction baselines are live. Read-only API and hosted bundle/menu/sign-in checks passed. No stock, schema or infrastructure settings were changed. See docs/inventory-rollout.md for verification limits and rollback.
