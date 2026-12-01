# BurgerLab backend integration plan

Prepared November 29, 2026 (America/Los_Angeles). Status: implementation authorized. See catalog-integration-progress.md for current decisions and verification; this document retains original planning detail. The user requested a plan that preserves the existing UI and confirmed payment-provider **test mode** as the checkout target.

## Recommendation

Keep the existing React/TypeScript/Vite frontend on Amplify, API Gateway HTTP API, TypeScript Lambda backend, Secrets Manager, and RDS MySQL database. Replace prototype data and actions in small, testable stages. Preserve layouts, typography, colors, routes, photos, cards, filters, modal structure, cart controls, and staff screen structure wherever their behavior remains accurate.

The first implementation milestone should deliver a coherent database-backed customer catalog: Home, Menu, customization, and cart use the same verified catalog and real IDs. Checkout writes, authentication, staff operations, and reporting follow after their own contracts are settled. An isolated menu-page replacement would leave the rest of the application looking up old mock IDs and prices.

No table renames, capitalization changes, reseeding, automatic schema synchronization, paid upgrades, or main deployment are part of the catalog milestone. Future schema changes must be explicit, justified migrations against a captured baseline.

## Evidence and authority

Use evidence according to what it can establish:

1. Current live database metadata establishes actual SQL identifiers and constraints; current queried rows establish current data. A reader's limited metadata visibility must be recorded.
2. The November 10 catalog handoff contains historical verbatim DDL for nine catalog tables. The November 9 handoff contains historical metadata for the wider 17-table model. Neither is automatically a fresh live audit.
3. The seed script establishes intended inserts, not today's contents. Its no-op duplicate-key handling can preserve previously existing values. The audit SQL file contains queries, not results.
4. The project requirements and reviewed ERD rationale establish intent. They do not override observed DDL. Older proposed names and cache key `public_menu` are superseded where the deployed schema differs.
5. Current source establishes existing UI/prototype behavior. Comments describing future tables are not schema evidence.

The pasted handoff and repository checkpoints supply prior-chat context; this review does not claim to have retrieved every earlier conversation.

| Source | Use |
| --- | --- |
| [Current connection acceptance](api-connection-progress.md) and [menu handoff](menu-integration-handoff.md) | Completed milestone and working agreements |
| [Project requirements](https://docs.google.com/document/d/1ClRAzyKLbWYpFuG0QotdLC1Ad-Z2JoXFoOvrJS6EZqA/edit) | Customer ordering, historical receipts, staff permissions, menu, inventory, reporting, and accounts |
| [Reviewed ERD rationale](<C:/Users/Jaime/Downloads/ISDS_454_Restaurant_ERD_Design_Rationale_FINAL_Reviewed (1).docx>) | Guest-first ordering, variants, signed ingredient changes, stock ledger, image delivery, and intended workflows; conceptual names may be historical |
| [November 10 catalog snapshot](C:/Users/Jaime/Downloads/BurgerLab_Codex_Database_Handoff_2026-11-10.md) | Nine exact table definitions and catalog mapping issues |
| [November 9 wider metadata](C:/Users/Jaime/Downloads/BurgerLab_Active_Database_Schema_Codex_Handoff.md) | Historical 17-table, 110-column, 19-FK inventory |
| [Seed reference](C:/Users/Jaime/Downloads/burgerlab_frontend_seed_2026_11_10.sql) | Intended catalog IDs and values; do not rerun |
| [Audit query reference](C:/Users/Jaime/Downloads/BurgerLab_FullSchema_ReadOnly_Audit.sql) | Candidate read-only metadata queries; not captured evidence |
| [Earlier architecture handoff](C:/Users/Jaime/Downloads/Burger_Lab_Codex_Tech_Stack_and_Implementation_Handoff.md) | Historical design decisions and unresolved provider choices |

Local Downloads references work only on this computer. Future implementation should place sanitized schema evidence and the agreed mappings in the repository so another session does not depend on inaccessible attachments.

### Review checkpoint

- Working branch is `database-implementation`, HEAD `a3005cb12dc463d5d028041007ad29d8bbb2d802` at review start.
- Pre-existing changes in `docs/api-connection-progress.md` and untracked `docs/menu-integration-handoff.md` are preserved.
- AWS login was renewed with explicit user permission. STS confirmed project/account `372684705982`, `AccountFullAccessRole`, using `isds454_burgerlab`; selected resource Region remains `us-east-2`.
- Fresh public requests returned health 200 and catalog-test 200: product `101`, Classic Cheeseburger; variant `201`, Standard; price `6.49`; `public_catalog` version `1`. This proves that sampled connection, not the complete catalog.
- Cloud control-plane and direct SQL findings are recorded below when inspection completes. No application, database, or cloud resource changes are authorized by this planning document.

## Current application gaps

| Area | Current source behavior | Planned replacement |
| --- | --- | --- |
| Home and Menu | Static menu, slug-based favorites, source-imported photos | Shared catalog loading and adapter; preserve cards and image appearance |
| Customize modal | Static S/M/L sizes, string modifier IDs, fixed removal labels and extra limits | Real variants, recipe baselines and item-specific modification rules |
| Cart | LocalStorage demo format; totals depend on static lookups; unknown items can price at zero | Versioned local selections with actual IDs and explicit invalid/stale-line handling |
| Checkout | Browser totals, 900-ms simulated payment, browser-created order ID | Server quote, test-mode provider integration, durable order/payment workflow |
| Receipt and order tracking | Local orders, timer-derived stages, prices reconstructed from today's mock menu | Authorized order reads, purchase-time snapshots and stored status/estimate |
| Staff sign-in | Bundled demo PINs and browser-stored role | Verified identity and server-enforced permissions |
| Kitchen queue | Local status changes; displayed stock use is a simulation | Shared persisted orders, controlled transitions and inventory workflow |
| Menu management | Local drafts; Save displays a message; one price per product | Persisted product/variant/recipe/rule edits with atomic catalog version update |
| Inventory | In-memory rows, name matching, negative balances clamped to zero | ID-based balances, validated units and atomic movement history |
| Sales and reports | Synthetic data; some period selections do not affect results | Date-bounded queries over persisted sales, payments and order snapshots |

Relevant source: [menu data](../frontend/src/data/menu.ts), [Home](../frontend/src/pages/Home.tsx), [Menu](../frontend/src/pages/Menu.tsx), [CustomizeModal](../frontend/src/components/CustomizeModal.tsx), [order helpers](../frontend/src/lib/order.ts), [StoreProvider](../frontend/src/state/StoreProvider.tsx), [Checkout](../frontend/src/pages/Checkout.tsx), [OrderStatus](../frontend/src/pages/OrderStatus.tsx), and [staff pages](../frontend/src/pages/staff/).

## Preventing schema naming drift

The November 10 handoff records failed queries against `RECIPE` and `RECIPE_RULE`. Those names still appear in prototype source comments. This establishes a naming mismatch; it does not establish who renamed anything or that a rename actually occurred.

Use `TheBurgerLab` for the MySQL schema and `public_catalog` for the catalog key. Preserve these exact catalog table names:

| Exact table | Role and important identifiers |
| --- | --- |
| `MENU_ITEM` | `MenuItemID`, `Name`, `Description`, `Category`, `Status` |
| `MENU_ITEM_VARIANT` | `VariantID`, `MenuItemID`, `VariantName`, `Price`, `BasePrepSeconds`, `IsDefault`, `IsAvailable`, `DisplayOrder` |
| `INGREDIENT` | `IngredientID`, `Name`, `UsageUnit`, `AllergenInfo`, `IsActive`; purchase conversion fields stay server-side unless an authorized staff feature needs them |
| `RECIPE_INGREDIENT` | `RecipeIngredientID`, `VariantID`, `IngredientID`, `QuantityRequired` |
| `MENU_ITEM_ALLOWED_MODIFICATION` | `RuleID`, `MenuItemID`, `IngredientID`, `CanAdd`, `CanRemove`, `MinFinalQty`, `MaxFinalQty`, `AddPricePerUnit`, `RemovePricePerUnit`, `AddedPrepSecPerUnit`, `RemovedPrepSecPerUnit`, `IsAvailable` |
| `IMAGE_ASSET` | `ImageID`, `AssetPath`, `AltText`, `MimeType`, dimensions/file metadata, `IsActive` |
| `MENU_ITEM_IMAGE` | Composite PK `MenuItemID` + `ImageID`, `IsPrimary`, `DisplayOrder` |
| `UI_IMAGE_ASSIGNMENT` | `ImageRole`, `ImageID`; seed role is `home_hero` |
| `CATALOG_VERSION` | `CatalogKey`, `Version`, `UpdatedAt` |

These identifiers are grounded in the supplied DDL; record fresh verification status separately. Product price/prep time belong to the variant, and recipes reference variants. Do not invent `MENU_ITEM.Price`, `RECIPE`, `RECIPE_RULE`, or `MENU_ITEM_INGREDIENT`.

For later writes, historical metadata specifically uses `CUSTOMER_ORDER.Stat`, `CUSTOMER_ORDER.SubTotal`, `EMPLOYEE.Position`, `PAYMENT.PaymentRef`, and `CUSTOMIZATION_INDEX.PriceAdjAtPurchase`. A JSON property such as `status` is an explicit API alias for `Stat`, not permission to change the SQL column.

Proposed controls:

1. Capture a dated, sanitized metadata baseline with schema name, server version, `@@lower_case_table_names`, exact tables/columns/types/defaults/indexes/FKs, and `SHOW CREATE TABLE` where permitted. Record the principal's visibility limits. Do not collect customer, staff, or payment records for this purpose.
2. Keep the captured evidence separate from executable migrations/seeds. Record observation time and source; never present proposed SQL as deployed DDL.
3. Document exact database field → API field → UI field mappings. Centralize SQL in backend data-access modules and use parameterized values. Review explicit columns rather than relying on `SELECT *` contracts.
4. Compare the required subset of metadata before implementation and deployment. Unexpected differences produce a report and stop the affected change; they never trigger automatic schema repair.
5. Do not use ORM auto-sync, guessed pluralization/capitalization, or seed re-execution to fix an application query. Preserve the database spelling even if a development machine tolerates different case. MySQL's table/database case behavior depends on its platform and `lower_case_table_names`; inspect it rather than assuming from Windows. [MySQL documentation](https://dev.mysql.com/doc/refman/8.0/en/identifier-case-sensitivity.html)
6. During implementation, correct obsolete prototype comments and the stale `database/README.md` statement that no database is connected. Preserve historical checkpoints as history instead of silently rewriting them.

## Proposed milestone 1 — full public catalog and customer UI

### Backend contract

Add **proposed** `GET /api/catalog` to the existing backend and API Gateway. Keep health and the existing diagnostic route available for verification. The new route needs matching API Gateway routing and narrowly scoped Lambda invocation permission; source changes alone do not deploy it.

Return a typed public catalog containing:

- Envelope: response-format version, `catalogKey`, decimal-safe string `catalogVersion`, catalog data, and request ID.
- Products: actual `menuItemId`, name, nullable description, category, product active state, selected image, and nested variants and allowed modifications.
- Variants: actual `variantId`, name, decimal-string price, base prep seconds, default/availability/order flags, and recipe entries with ingredient IDs and decimal-string quantities.
- Public ingredients: ID, name, usage unit, nullable allergen information, and active state. Omit supplier/purchase conversion details and stock balances from the public response.
- Modification rules: rule/ingredient IDs, add/remove flags, final quantity limits, price adjustments, time adjustments and availability.
- Images: public asset paths/alt text and applicable UI image assignments. Keep database credentials and private operational data out of the response.

Use a small fixed set of explicit SELECT queries within a consistent read-only transaction/snapshot and assemble by actual IDs, avoiding per-product queries and join multiplication. Read the catalog version in the same consistent view as the data. Do not mutate data on reads. Validate duplicate logical recipes/rules, missing references, invalid prices, and ambiguous defaults before returning an orderable item. Diagnose malformed configuration without silently fabricating values.

Only `Status='Active'` products are customer-visible; include their unavailable variants so existing sold-out presentation remains possible. Ingredient/rule activity must be respected. Missing required recipe ingredients or contradictory configuration makes the affected selection non-orderable with a diagnostic, rather than silently changing the recipe. An empty catalog is a successful empty state; unavailable database access is a retryable error, never a static-data fallback.

Keep prices as decimal strings across the API. Use decimal-safe or scaled-integer calculations with a documented rounding policy; do not expose arbitrary floating-point results as money. Catalog previews remain advisory until the later server quote/checkout exists.

### UI adapter and cart

Introduce a shared catalog client/provider and an explicit adapter to the current component presentation model. Use one in-flight request/shared result rather than separate requests from each card, modal, and cart row. Change data plumbing first and retain existing JSX/CSS wherever practical.

| Current control | Proposed rule |
| --- | --- |
| Category tabs and cards | Use database names/descriptions/categories; preserve current tab order for the four existing categories, with an explicit policy for any newly encountered category |
| Starting price | For an orderable product, lowest available variant price; retain “From” where appropriate. For an entirely sold-out product, a reference variant price may remain visible with the sold-out label and ordering disabled |
| Initial size | Select the unique available database default. If it is unavailable, select the first available by `DisplayOrder`, then `VariantID`; report malformed multiple/missing default configuration during validation |
| Fries and soda | Historical seed has Medium default but Small starting price; preserve that deliberate distinction rather than forcing one generic product price |
| Milkshake | Historical seed has an active product and an unavailable variant. Keep the card visibly sold out and disable ordering |
| Removal switches | Derive a negative delta from the selected variant's recipe quantity and verify `CanRemove` and the final-quantity lower bound. A partial minimum cannot be represented as “remove all” |
| Extra steppers | Derive remaining permitted quantity from `MaxFinalQty - recipe quantity`, with supported quantity increments. Limits are final quantities, not extra counts |
| Modifier labels | Use actual per-rule price/time effects; preserve control styling. Handle empty lists safely and do not use the first rule's maximum for all rules |
| Home favorites | Use an explicit presentation mapping to verified product IDs; missing/inactive selections must not crash the page |
| Images | Deploy the existing photos at verified `/images/menu/...` and `/images/ui/...` paths and use the database assignments; validate HTTP status and image content type, not only a successful SPA fallback response |

Bacon Deluxe's seeded permissions differ from the customer mock: extra pickles and removal of bacon/cheddar are examples. The intended behavior is to display the verified permitted choices with the existing controls. Do not edit database rules merely to reproduce old mock assumptions.

Persist cart lines using actual product, variant and ingredient IDs, quantity, signed ingredient deltas, cart-format version and observed catalog version. Different variants/configurations remain different lines; identical configurations can merge. Changing variant revalidates modifiers against its recipe.

Handle `burger-lab-demo-v1` deliberately. Do not guess that a demo slug is a real ID. Keep the old demo payload isolated; start a separately versioned real cart with a clear one-time notice unless an explicit, validated migration is agreed. Retain safe display snapshots for unresolved lines, flag them and require correction/removal. Never turn an unknown item into a zero-priced line or discard it silently.

Home, Menu, modal, Cart, Checkout recap and shared arithmetic must transition coherently. Until real checkout lands, keep the payment simulation explicitly identified, separate demo order/staff fixtures from real catalog state, and use immutable demo receipt snapshots if demo orders remain navigable. Do not relabel local demo orders as persisted purchases. Remove misleading “prices rechecked”/SMS promises until those functions exist.

### Data quality and permitted visual changes

The supplied seed has all `AllergenInfo=NULL`; it does not substantiate the current allergen/dietary claims. Preserve the badge area styling, but display unknown/unprovided information honestly or obtain reviewed data. Marketing-only presentation labels can remain in an explicit UI configuration, but must not imply database-backed dietary or ingredient facts.

Necessary visible changes are limited to loading, empty, error/Retry and stale-cart messages; actual database content/options; accurate price/availability labels; and correcting unsupported claims. The core design remains the reference for visual comparison.

### Caching

First release: shared in-memory catalog for the active session, one initial fetch and explicit retry/refresh, no polling and no silent persistent stale fallback. Serve the new catalog without persistent HTTP caching initially. The diagnostic route retains its intentional `no-store` behavior.

Follow-up in the same catalog workstream: add **proposed** `GET /api/catalog/version` and a versioned public-only browser cache. Validate on a new visit; replace cached data on version change or incompatible response format. Storage failure falls back to a normal fetch. A version mismatch refreshes the catalog and revalidates the cart. This optimization does not precede correctness, and does not establish real-time inventory availability. Once staff catalog writes exist, each catalog-affecting edit must increment `public_catalog` in the same transaction.

### Acceptance and rollout

Before changing UI data sources, record representative desktop/mobile screens. Compare Home, Menu/category, burger/size modals, cart and checkout recap after integration; account only for expected content and state differences.

Meaningful tests should cover exact schema/DTO mapping, decimal values, variant-parent consistency, Small vs Medium pricing, unavailable milkshake, product-specific limits, empty options, missing image, malformed data, legacy/stale cart, distinct line merging, API 503/429, and no secret exposure. Test database errors through mocks/interception or an isolated test database, never by damaging RDS. Capture a case-sensitive test schema from the verified baseline where practical.

Run the repository frontend lint/build and backend tests/build. Verify the deployed GET route and then real-browser behavior locally and on the isolated Amplify branch. Deploy backend compatibility first, then the frontend consumer. Git pushes rebuild Amplify but do not deploy Lambda. Hide the diagnostic panel only after catalog acceptance. Keep `main` untouched; rollback uses the previous frontend build/backend package without schema rollback because this milestone makes no schema changes.

Completion means the real catalog drives the complete customer selection/cart path, UI comparisons pass, and displayed values/options match independently queried data. It does not mean real checkout or staff operations are finished.

## Remaining architecture roadmap

The following stages describe the full project path. They are proposed work, not deployed endpoints or evidence that the existing schema already supports every required guarantee.

| Stage | Deliverable | Dependency and completion evidence |
| --- | --- | --- |
| 0. Verified baseline | Sanitized schema/resource record, exact field mappings, catalog data checks and UI screenshots | Resolve unexpected metadata/data differences before depending on them |
| 1. Customer catalog | Full catalog, variants/customization, stable images and real-ID cart; cache optimization follows correctness | Existing customer experience works from RDS on the test branch |
| 2. Write and identity foundation | Server authorization, writer permissions, transaction boundaries, safe ID generation, durable retries and schema-gap proposals | A reviewed design exists for each write; unauthenticated/unauthorized direct requests are rejected |
| 3. Guest checkout with simulated payments | Server quote, order and purchase snapshots, fake-card approval/decline, retry recovery, private guest receipt/status access | Tampered totals rejected; retries create one purchase; declined simulation creates no sale; snapshots survive catalog edits |
| 4. Kitchen and inventory processing | Shared staff queue, persisted transitions, estimate, agreed stock-consumption event, atomic inventory movements | Two browsers observe the same status; no double deduction, negative clamp or time-based false completion |
| 5. Staff management and reporting | Variant-aware catalog editing, recipe/rule management, restock/correction history, actual sales/date-filtered reports | Saved edits survive sessions; catalog revision increments atomically; reports reconcile with purchases/payments |
| 6. Requirement closure and release | Decide customer accounts/history, notifications, operating hours, remaining error/accessibility behavior and production capacity | Explicit requirement-by-requirement acceptance, followed by a separate main release decision |

### Write foundation and exact-schema gaps

Keep the public catalog's MySQL principal read-only. Introduce narrowly scoped write access for the operations backend; a separate operations Lambda/role/secret behind the same API is the recommended isolation boundary when writes are implemented. Share TypeScript validation/domain modules rather than creating an unrelated second codebase. The exact resource changes will be reviewed with that milestone.

The November 29, 2026 live audit now supersedes the historical wider-schema DDL for the seven inspected order/account tables; exact output is preserved in [the dated audit snapshot](../database/reference/order-foundation-ddl-2026-11-29.json). It confirms that none of those seven primary keys is `AUTO_INCREMENT`; `CUSTOMER` lacks an identity-subject field and unique email; `EMPLOYEE.AuthSubjectID` exists but is nullable/non-unique; and the audited order/payment tables contain no durable request-idempotency key or unique `PAYMENT.PaymentRef`. `CUSTOMER_ORDER.CustomerID` is nullable, and `ORDER_ITEM_LIST` has separate menu-item and variant foreign keys without a database constraint tying the variant to that menu item. Preserve exact observed casing and enforce this cross-table ownership invariant in server logic. These findings justify proposing additive identity/key/idempotency changes, not running them automatically.

The November 9 team schema export is historical and is not a live-schema source. Its earlier ID/reference observations must be rechecked against live DDL before later writes. The November 29 audit covers only seven of the 17 visible tables; the exact audited DDL and table list are in [`database/reference/order-foundation-ddl-2026-11-29.json`](../database/reference/order-foundation-ddl-2026-11-29.json). Do not use browser IDs or unprotected `MAX(id)+1` allocation for any write.

Before writes, inspect live DDL and propose the smallest justified migrations if needed: safe generated IDs, durable idempotency/provider-event constraints, identity mapping, and purchase-processing snapshots/state. Any new storage or constraint is a proposal, not an existing schema fact. Catalog reads do not need these migrations.

Other historical limitations to verify: `EMPLOYEE.Email` is `VARCHAR(15)`; `CUSTOMER_ORDER` requires `FName` and `LName` while the UI accepts one full-name field; ingredient recipe/rule precision is three decimals while purchased customization delta precision is two. Define an explicit name/phone mapping and supported quantity precision; do not silently truncate, split ambiguously, or round purchases differently from recipes.

### Checkout and payment responsibilities

The user chose test-mode payments. A provider has not been selected or provisioned. Select one and validate its current test-mode/server integration before implementation. Preserve the checkout page's surrounding layout; provider-controlled payment inputs may need to replace its mock card fields. The API should receive provider tokens/references and verified events, never raw card data.

The server must re-read selected IDs, validate product/variant ownership and availability, enforce ingredient rules/quantity bounds, and calculate the authoritative amount. Tax and preparation policies become explicit server configuration; the current 9% tax and 1.25 busy multiplier are prototype constants, not confirmed real policies. A changed price/selection requires a clear revised quote before payment.

Use `CUSTOMER_ORDER`, `ORDER_ITEM_LIST`, `CUSTOMIZATION_INDEX`, and `PAYMENT` only after their live definitions are checked. Preserve purchase-time names, variants, quantities, unit/line prices and modifier charges. Payment-provider work and MySQL are separate systems; do not hold a database transaction open across an external provider call. Design pending/paid/failed/recovery transitions, amount/currency checks, signature verification and durable idempotency before calling the first payment successful.

Guest status access needs a server-verified opaque/signed capability or equivalent ownership check; numeric order ID and phone alone are not the access boundary. Staff identity comes from verified tokens and server permissions; browser-stored Manager/Cook values are not authorization. Customer Cognito User Pool, public client, and HTTP API JWT authorizer now exist in `us-east-2`; the authorizer is not yet attached to the account routes. Staff identity remains a separate workflow.

An external payment call also needs a verified network path. Do not assume the existing VPC Lambda can reach a public provider merely because it can reach RDS and Secrets Manager. Determine outbound connectivity and compare a narrowly scoped non-VPC payment component with managed egress if needed, including project-plan availability and cost. This decision precedes checkout implementation.

### Kitchen, inventory, and history

Keep estimated-ready time separate from actual kitchen completion. Store the estimate and the multiplier used; use explicit permitted status transitions for real preparation/ready/completed states. Define how current UI labels map to exact values in `CUSTOMER_ORDER.Stat`; do not assume a status-event table exists. Begin with bounded, backoff-aware refresh sized for the existing API limits; real-time infrastructure is optional, not a prerequisite.

The requirements say inventory reduces for completed orders, while the reviewed rationale describes post-payment consumption. Recommendation: define the initial consumption point as successful, confirmed test-payment acceptance, with a documented cancellation/reversal policy, and review that choice with the team. A decision about reservation versus payment-before-final-stock-check is required to prevent two simultaneous purchases consuming the same stock or leaving an unrecoverable paid-but-unfulfillable order. That state design belongs before the checkout milestone is accepted, even if the staff inventory screen ships later.

Use the validated purchase-time recipe plus signed deltas, multiplied by line quantity, to calculate ingredient usage. Historical seed fries/soda recipes are placeholders that consume the same generic unit for every size. Confirm real units/recipes before treating inventory results as accurate. Preserve validated consumption requirements through delayed provider callbacks so a later recipe edit cannot change an earlier purchase's stock usage.

Write `INVENTORY_MOVEMENT` and its corresponding `INVENTORY` balance changes atomically with concurrency controls and a durable one-time processing guard. Never clamp an insufficient balance to zero. Restocks/corrections also create attributed movement history and validated purchase-to-usage conversions.

Catalog management needs a variant selector inside the existing editor because price/prep/availability belong to variants. Use deactivation for referenced products, preserve historical purchase snapshots, and commit catalog changes and version increments together. Reports read historical snapshots and actual payment/status outcomes with explicit business timezone and date bounds; do not mix seed/demo sales into real totals.

## Decisions and requirements to reconcile

| Topic | Current recommendation or status |
| --- | --- |
| UI preservation | Required by the user; retain design and make only necessary behavioral/content corrections |
| Payment mode | Superseded November 30: user chose fake-card simulation for the class project, without a provider or real charges; see `step3-simulated-checkout-progress.md` |
| Next implementation boundary | Recommend baseline plus full customer catalog/customization/cart; no order writes in this first milestone |
| Customer accounts | User confirmed Cognito User Pools on November 29, 2026. Implement customer accounts and private history using immutable token-subject mapping; never link legacy orders by email. |
| Inventory event | Reconcile completed-order wording with paid-order design before checkout is considered complete |
| Allergens and recipes | Require reviewed data or honest unknown states; do not derive missing food facts from names/photos |
| Marketing/favorites | Retain harmless display configuration with verified product references; distinguish it from database business rules |
| Tax, currency and prep estimate | Define server-side prototype policies before charging test payments; do not infer tax policy from a frontend constant |
| SMS/notifications | No verified delivery path; remove/adjust the promise until implemented, or plan an explicit notification integration |
| Operating hours and scale | Present in requirements but not validated by the connection milestone; define demo acceptance and operating behavior before final release |
| Deployment | Test branch first, manual backend package path retained, main release and any paid upgrades handled separately |

## Resume instructions

Read this plan together with `menu-integration-handoff.md` and the latest top-of-file connection outcome. Inspect Git status and fresh state before applying changes. Preserve the user's existing changes. Implement only the milestone subsequently authorized, update dated evidence/checkpoints, and record deviations explicitly. Never treat a proposed endpoint, migration, provider, or status value in this plan as an already deployed resource.
