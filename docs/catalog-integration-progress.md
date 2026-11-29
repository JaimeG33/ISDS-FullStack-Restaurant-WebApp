# Catalog integration progress

## Current checkpoint — November 29, 2026

Step 1, database-backed catalog integration, is implemented on the isolated `database-implementation` branch. The connection and catalog API are deployed to AWS; frontend source changes are complete locally and awaiting commit/push so Amplify can build the isolated test branch. `main` and the database were not changed. This file records implementation decisions and verification so later account/payment work can build on evidence instead of inferred schema details.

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

### Next action / current state

1. Re-run frontend build/lint, backend tests/build, and browser scenario against the final tree.
2. Inspect git diff and commit/push only `database-implementation`; the push triggers the test branch Amplify build. Preserve `main`.
3. Wait for the new Amplify job to succeed, then browser-check hosted menu, real API request, customizations, cart, stale/outage states where practical, and mobile width.
4. Once hosted acceptance passes, set only the test branch's `VITE_SHOW_CONNECTION_TEST=false` and rebuild to remove the now-redundant connection diagnostic panel. Keep `/api/catalog` and the menu's own user-facing loading/error states.
5. Mark Step 1 complete only after the new hosted build and acceptance checks pass. Do not move to Step 2 until the user asks.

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
