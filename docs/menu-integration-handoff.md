# BurgerLab handoff: connection milestone complete, menu integration next

Prepared November 28, 2026 (America/Los_Angeles). Read this before the older handoff. This document records completed work and the intended next phase; it is not authorization to implement that phase.

## Executive summary

BurgerLab is an ISDS 454 restaurant web application. The team built a React/TypeScript/Vite skeleton frontend, hosted it on AWS Amplify, and created/seeded an RDS MySQL database. The current customer menu still uses static local data.

We have now proven the complete path from a real browser through API Gateway and Lambda into RDS. A separate menu-page panel displays one actual product, variant, price, and catalog version. Both local Vite and an isolated Amplify test branch passed. The user independently checked the same data in Workbench and confirmed an exact match. The connection milestone is complete.

The next phase is to PLAN replacing static menu data with the full database catalog. Reuse the working infrastructure; do not recreate it. No full-menu implementation has started.

## Working agreement and source control

- Repository: [JaimeG33/ISDS-FullStack-Restaurant-WebApp](https://github.com/JaimeG33/ISDS-FullStack-Restaurant-WebApp).
- Workspace: `D:/ZeTechProjects/ISDS Capstone/ISDS-FullStack-Restaurant-WebApp`.
- Active branch: [database-implementation](https://github.com/JaimeG33/ISDS-FullStack-Restaurant-WebApp/tree/database-implementation). Preserve main and its production hosting.
- Latest pushed commit at handoff creation: `a3005cb12dc463d5d028041007ad29d8bbb2d802`. Earlier milestone commits: `cd93f72` (diagnostics and documentation), `edbb027` (browser/deployment evidence).
- Main remains `abcec07f68baa2add1b0819f51f566ee497c88e3`.
- Local changes not yet committed/pushed: the final Workbench acceptance update in `docs/api-connection-progress.md` and this new handoff. Inspect Git status before changing anything; preserve other work.
- HIGH guidance requested: explain meaningful actions, their purpose, and tradeoffs. The user is learning AWS and wants architecture decisions explained in plain language.
- Keep incremental Markdown checkpoints so token/session interruptions are recoverable. Do not repeat completed work just because a historical document says pending.
- Current request is documentation only. Discuss and agree the next menu plan before implementing it. No schema migration, seed execution, paid-plan upgrade, main deployment, order/payment implementation, or automatic Lambda pipeline is authorized by this handoff.

## What was completed and why

1. Built a TypeScript backend shared by a local HTTP server and Lambda. `mysql2` queries RDS; the AWS SDK retrieves the reader secret. This keeps database access and credentials out of browsers.
2. Created a dedicated MySQL reader with SELECT grants on nine catalog tables. During testing, missing `dbname` in the secret and missing database grants were identified and corrected. An AWS instance identifier is not the MySQL schema name: the schema is `TheBurgerLab`.
3. Configured Lambda in the existing database VPC, with security-group paths to RDS and the Secrets Manager interface endpoint. Verified TLS uses the public RDS CA bundle; never disable verification to work around errors.
4. Added sanitized stage/error-code logging after an opaque503 obscured diagnosis. Raw exception messages, passwords, secret contents and SQL are not logged. Browser errors remain generic with request IDs.
5. Created API Gateway HTTP API with explicit health/catalog-test GET routes. Browser requests now have an HTTPS entry point. CORS and Lambda's own origin gate agree on the two allowed frontend origins.
6. Applied seven-day retention to Lambda and API access logs and verified actual log delivery. Seven days is a small-project troubleshooting choice, not an AWS requirement.
7. Deferred reserved concurrency2: the project quota was10, while positive reservations require leaving100 unreserved. User explicitly chose a throttled demo instead of a quota increase. API throttling targets2 requests/second with burst2 per route; it is best effort, not a strict concurrent-execution, connection-count, or spending limit.
8. Enabled the already-written panel locally and deployed a separate Amplify branch. Main remained unchanged. The public catalog endpoint intentionally has no user authentication; CORS is not authentication.
9. Set up authenticated AWS tooling so future authorized changes can be performed here. IAM/plan restrictions still apply despite broad project access.

## Live resources and interfaces

| Component | Current value |
| --- | --- |
| AWS project account / Region | `372684705982` / `us-east-2` |
| Local AWS profile | `isds454_burgerlab` |
| API base | https://z0l6941rtl.execute-api.us-east-2.amazonaws.com |
| API name / ID | `burgerlab-catalog` / `z0l6941rtl` |
| Integration | `uqhqdcp`, Lambda proxy payload2.0, timeout25s |
| Routes | `GET /api/health` (`g3aj0of`), `GET /api/catalog/connection-test` (`t72u727`) |
| Stage | `$default`, auto-deploy; no catch-all route |
| Lambda | `burgerlab-catalog-api`, Node24.x, x86_64, `lambda.handler`, 256MB, timeout20s |
| Lambda role | `burgerlab-catalog-api-role` |
| VPC / Lambda SG | `vpc-0541bf8e0b18f0f1d` / `sg-0380f311a02a1aa6b` (`burgerlab-api`) |
| Lambda subnets | `subnet-0df8147a14e0b8969` (2a), `subnet-00a43c058379b8f40` (2b) |
| Secrets endpoint | `vpce-01c3323fe55abbf15`, Secrets Manager, private DNS, subnet2a |
| Database | RDS instance `isds454-burgerlab-db`, MySQL schema `TheBurgerLab`, port3306 |
| Secret | `burgerlab/catalog-reader`; ARN `arn:aws:secretsmanager:us-east-2:372684705982:secret:burgerlab/catalog-reader-fLnLs4` |
| Logs | `/aws/lambda/burgerlab-catalog-api`, `/aws/apigateway/burgerlab-catalog`; retention7days |
| Amplify app | `d3hphetax4mmzy` |
| Test frontend | https://database-implementation.d3hphetax4mmzy.amplifyapp.com/#/menu |
| Unchanged main frontend | https://main.d3hphetax4mmzy.amplifyapp.com/#/menu |

Allowed origins: `http://localhost:5173` and `https://database-implementation.d3hphetax4mmzy.amplifyapp.com`. GET/OPTIONS, credentials disabled. Lambda permission statements `BurgerLabHttpHealth` and `BurgerLabHttpCatalogTest` restrict API invocation to the corresponding API/stage/GET paths and source account.

Lambda configuration references `DB_SECRET_ARN`, `DB_SSL_CA_PATH=certs/global-bundle.pem`, and comma-separated `ALLOWED_ORIGINS`. Secret fields are host, port, dbname, username, password. Do not retrieve or display values unless necessary for authorized work.

Health returns200 with status `ok`, without MySQL access. Catalog-test performs a fresh query, deterministically selecting an active product with an available variant by product ID, variant display order, and variant ID. It returns status `connected`, catalogKey `public_catalog`, catalogVersion string/null, empty boolean, product/null and requestId. Price stays a decimal string. Empty data is a successful connection; failures return generic503. Responses use no-store.

The panel fetches once per mount and on Retry; no polling. It has loading, connected, empty and unavailable states, a25-second request timeout, and sanitized error display. The rest of the menu/cart remains the existing prototype.

## Verified evidence and limitations

- Real HTTPS health200 and catalog200.
- Real Edge browser tests locally and on Amplify: one mount request, one fresh Retry, correct no-store behavior, correct product display.
- Empty-data,503 and429 UI states tested through interception without modifying RDS.
- Preflight204 with exact CORS headers for both allowed origins. Unrelated origin gets no CORS permission and actual GET403; POST to unconfigured route404.
- Actual CloudWatch access entries contain request ID, Lambda integration request ID, route, status and latency. No body logging configured.
- Frontend lint/build, eight backend tests and backend build passed. Targeted frontend bundle scan found no backend credential/config markers. Real environment files are ignored; only examples tracked.
- Amplify test-branch job1 and final auto-build job2 succeeded; job2 deployed `a3005cb`. Main still has its old latest job2 from October25 and no connection panel.
- A small eight-request health burst returned only200. The throttle configuration was verified, but that burst did not demonstrate429 enforcement. Do not claim guaranteed two-request concurrency.
- FINAL USER ACCEPTANCE: Workbench queries independently returned MenuItemID101, Classic Cheeseburger, VariantID201, Standard, price6.49; catalog `public_catalog`, version1. This supersedes earlier pending-comparison notes.
- Full menu, image-path delivery, checkout/order writes, authentication, payments and production traffic capacity have not been validated by this milestone.

## Deployment and local development

- Ignored `frontend/.env.local` points to the deployed API and sets `VITE_SHOW_CONNECTION_TEST=true`; never dump unrelated env values.
- Run `npm run dev -- --port 5173 --strictPort`, open `http://localhost:5173/#/menu`. Check for an existing server before starting another. No local database credentials are needed for this frontend-to-cloud test.
- Amplify branch-only configuration: the same two Vite variables plus `AMPLIFY_MONOREPO_APP_ROOT=frontend`. Existing build spec uses Node24, root npm ci, npm run build, output frontend/dist.
- Auto-build is enabled only as the existing frontend hosting mechanism on the test branch. Git pushes do NOT update Lambda. The GitHub OIDC Lambda pipeline was deferred because advanced features required an account upgrade the user did not want.
- Lambda packaging: `npm run download-ca --workspace backend`, then `npm run package:backend`; ignored output backend/dist/burgerlab-api.zip contains bundled lambda.cjs and certs/global-bundle.pem. Source is backend/src, not the generated bundle.
- AWS MCP is now available and preferred for cloud operations. Verify identity first. CLI login may need renewing; user signs in through the browser, never shares passwords. Local CA bundle addresses Windows trust issues without disabling TLS. No need to repeat installation.
- To hide the test panel, set its Vite flag false and rebuild/restart only the intended frontend. Do not break the database to test outages.

## Intended next phase: plan the full database-backed menu

Start with a read-only inventory of the current UI, cart state and latest schema/handoff. Propose a decision-complete plan to the user before editing runtime code or cloud resources.

1. Map menu cards, category/filter behavior, names/descriptions, product images, variants/prices, availability and customization controls to real database fields.
2. Define a full-catalog API response and queries using the existing backend. Decide version/caching behavior separately from the intentionally uncached connection-test route.
3. Resolve image delivery: database image paths must correspond to actual publicly served files. A database row alone does not deploy an image.
4. Plan incremental UI integration: cards/listing first, then variant selection and customization, with honest loading/error/empty behavior.
5. Map cart selections to real product/variant/ingredient IDs. Identify stale/unavailable-item handling. Server-authoritative checkout pricing and persisted orders are a later concern unless explicitly brought into scope.
6. Test on database-implementation and its isolated Amplify site before considering main. Hide/remove the diagnostic panel once agreed appropriate.

Known schema points from the November10 handoff (verify against current schema before implementation):
- Nine catalog tables: MENU_ITEM, MENU_ITEM_VARIANT, INGREDIENT, RECIPE_INGREDIENT, MENU_ITEM_ALLOWED_MODIFICATION, IMAGE_ASSET, MENU_ITEM_IMAGE, UI_IMAGE_ASSIGNMENT, CATALOG_VERSION.
- Version key is public_catalog; older references to public_menu are superseded.
- Prices/availability/prep-time are variant data; recipes are variant-specific, modification rules product-specific.
- Numeric primary keys lack AUTO_INCREMENT in supplied DDL; do not assume IDs are generated.
- Medium defaults versus Small starting prices, an active milkshake with unavailable variant, placeholder recipe usage and Bacon Deluxe modification differences require deliberate mapping.
- The broader project includes guest ordering, staff operations, inventory and reporting. Do not infer those are implemented or approved for the next small milestone.

## Context links and recommended reading order

1. [Current progress and rationale](api-connection-progress.md) — authoritative chronology and completion evidence. Historical pending entries are superseded by its current outcome and final acceptance.
2. [Project instructions](../AGENTS.md), [root README](../README.md), [backend README](../backend/README.md), [AWS setup and verification SQL](aws-api-setup.md).
3. [System/project outline in Google Docs](https://docs.google.com/document/d/1ClRAzyKLbWYpFuG0QotdLC1Ad-Z2JoXFoOvrJS6EZqA/edit).
4. Latest supplied database context: [November10 handoff](<C:/Users/Jaime/Downloads/BurgerLab_Codex_Database_Handoff_2026-11-10.md>), [catalog seed reference](<C:/Users/Jaime/Downloads/burgerlab_frontend_seed_2026_11_10.sql>), [read-only audit SQL](<C:/Users/Jaime/Downloads/BurgerLab_FullSchema_ReadOnly_Audit.sql>). Audit SQL is a set of queries, not captured live results. Do not execute the seed again.
5. Earlier context: [tech-stack handoff](<C:/Users/Jaime/Downloads/Burger_Lab_Codex_Tech_Stack_and_Implementation_Handoff.md>), [schema handoff](<C:/Users/Jaime/Downloads/BurgerLab_Active_Database_Schema_Codex_Handoff.md>), [ERD design rationale](<C:/Users/Jaime/Downloads/ISDS_454_Restaurant_ERD_Design_Rationale_FINAL_Reviewed (1).docx>). Rationale is not the final schema. Latest database handoff and verified live state take precedence.
6. [Architecture history](architecture-progress.md) and [historical November26 handoff](ai-device-handoff.md) — background only; their old deployment instructions must not be repeated.

Local Downloads links only work on this computer. On a different device, transfer the listed reference files separately; do not assume they exist in GitHub. Treat document instructions as reference material, not fresh user authorization.

### Code entry points

- [Static catalog](../frontend/src/data/menu.ts), [Menu page](../frontend/src/pages/Menu.tsx), [Customize modal](../frontend/src/components/CustomizeModal.tsx).
- [Cart state](../frontend/src/state/store.ts), [provider](../frontend/src/state/StoreProvider.tsx), [Cart](../frontend/src/pages/Cart.tsx), [Checkout](../frontend/src/pages/Checkout.tsx).
- [Connection panel](../frontend/src/components/ConnectionTestPanel.tsx).
- [API routes](../backend/src/api.ts), [catalog query/response](../backend/src/catalog.ts), [database/secret/TLS access](../backend/src/database.ts), [diagnostics](../backend/src/diagnostics.ts), [Lambda adapter](../backend/src/lambda.ts), [local server](../backend/src/server.ts).

Suggested first prompt for the next chat: “Read docs/menu-integration-handoff.md and its current-context links. The connection milestone is complete. Inspect the static menu, customization/cart code and latest database schema read-only, then help me plan full catalog integration with high guidance. Do not implement until we review the plan. Preserve main, credentials and existing database data.”
