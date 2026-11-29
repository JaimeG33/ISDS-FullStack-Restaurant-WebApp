# BurgerLab continuation handoff

> Historical snapshot: this document describes the November 26 starting point. For the current AWS resources, authorization, verification results and next actions, read [api-connection-progress.md](api-connection-progress.md) first. Lambda and API Gateway now exist, AWS access is authenticated, and browser/Amplify verification is tracked there. Do not recreate resources based on the older state below.

Prepared November 26, 2026 from the project conversation and current local checkout.

## Executive summary

BurgerLab is an ISDS 454 restaurant ordering capstone. The team already has a React/TypeScript/Vite frontend hosted on Amplify and a seeded MySQL database on RDS. The frontend currently uses sample data. The immediate objective is to prove browser → API Gateway → Lambda → RDS connectivity through a temporary menu-page panel displaying one real product, variant, and price. Full menu integration follows that milestone.

The connection-test code has been implemented, tested locally, committed, and pushed on a dedicated branch. The user has created a Secrets Manager secret and reports completing the Secrets Manager VPC endpoint. Lambda had not been created at the latest confirmed AWS checkpoint. Continue with verification of those resources and guided Lambda/API Gateway deployment.

## Working agreement and repository

- Repository: https://github.com/JaimeG33/ISDS-FullStack-Restaurant-WebApp
- Active branch: `database-implementation`. Preserve the existing `main` deployment and use this branch for ongoing integration.
- Original device checkout: `D:/ZeTechProjects/ISDS Capstone/ISDS-FullStack-Restaurant-WebApp`.
- Implementation commit: `02cdd3b`, Add database connection test API and menu status panel.
- Current local HEAD at preparation: `a4b180f`, some docs. The working tree was clean before this handoff was added; the local tracking reference showed the branch synchronized. Remote state was not freshly fetched for this document.
- The user prefers a guided AWS console walkthrough. Explain the purpose of each service, exactly where to navigate, and a small number of next actions at a time. The AWS Management Console is the overall AWS website; VPC, Lambda, RDS, and Secrets Manager are individual service pages.
- The original documents left backend hosting undecided. Lambda, API Gateway, and Secrets Manager were subsequently proposed and explicitly approved through “PLEASE IMPLEMENT THIS PLAN.”
- AWS access has been through the user's browser. The previous device had no configured AWS CLI credentials or authenticated AWS tool connection. Inspect available capabilities on the new device before assuming access.
- Keep passwords private. Use local ignored configuration or AWS Secrets Manager. Request identifiers and redacted screenshots when needed.
- The deployed database is the integration baseline. Database migrations and full menu conversion are outside the current connection-test milestone.

## Architecture decisions

| Component | Role and rationale |
| --- | --- |
| Amplify Hosting | Existing frontend and static-image hosting, integrated with GitHub. |
| API Gateway HTTP API | Public HTTPS routes invoking Lambda. |
| Lambda, Node.js 24 and TypeScript | Backend execution without managing a server, using the project's language ecosystem. |
| RDS MySQL | Existing restaurant database and seeded catalog. |
| Secrets Manager | Store the API's database credentials; Lambda retrieves the specific secret through IAM. |
| Existing VPC | Private network shared by the database and future Lambda network interfaces. |
| Security groups | Permit database traffic on TCP 3306 and Secrets Manager endpoint traffic on TCP 443. |
| Secrets Manager interface endpoint | Private access from the VPC to Secrets Manager with private DNS. |

The database reader is a MySQL service account. Its credentials are stored in Secrets Manager. Customer and employee authentication is separate; Cognito was discussed as a future option and has not been implemented.

A single-zone endpoint was chosen for the initial class demo to limit hourly costs, with reduced availability. Endpoint charges continue while provisioned. The endpoint can serve Lambda in other subnets of the same VPC when routes and network rules permit. NAT gateway existence was not explicitly confirmed in the conversation; do not report it as audited.

## Known AWS configuration and evidence

| Item | Value or status |
| --- | --- |
| Region | Ohio, `us-east-2`, supplied by user |
| Database/schema | `TheBurgerLab` |
| Database port | `3306` |
| VPC | `vpc-0541bf8e0b18f0f1d` |
| Existing database security group | `sg-0558ca3caff7069ca`, shown in screenshot |
| Existing main frontend | https://main.d3hphetax4mmzy.amplifyapp.com/ |
| Secret name | `burgerlab/catalog-reader`, creation confirmed by screenshot |
| Intended MySQL user | `burgerlab_catalog_reader`; verify actual grants and authentication |
| Intended Lambda security group | `burgerlab-api`; actual ID has not been supplied |
| Intended endpoint security group | `burgerlab-secrets-endpoint`; actual ID has not been supplied |
| Endpoint service | `com.amazonaws.us-east-2.secretsmanager` |
| Endpoint configuration | Guided as Interface, IPv4, private DNS enabled, automatic IP assignment |
| Endpoint subnet selection | Screenshot showed one subnet selected in `us-east-2a`; obtain its exact ID from the console |
| Endpoint creation | User reported completion; Available status and final settings need verification |
| Lambda and API Gateway | Deployment remains unverified; Lambda was explicitly absent at the latest checkpoint |

The database screenshot showed an inbound `0.0.0.0/0` rule without port details. Verify its actual scope and coordinate any narrowing with teammates' Workbench access. The screenshots and user reports do not establish a completed network audit.

Intended security-group rules:

| Group | Direction | Protocol and peer |
| --- | --- | --- |
| `burgerlab-api` | Outbound | TCP 3306 to database security group |
| Database security group | Inbound | TCP 3306 from `burgerlab-api` |
| `burgerlab-api` | Outbound | TCP 443 to `burgerlab-secrets-endpoint` |
| `burgerlab-secrets-endpoint` | Inbound | TCP 443 from `burgerlab-api` |

The API initiates database connections. Security-group state tracking permits response traffic. The database outbound rule did not require an additional rule for replies.

An earlier console banner reported an organization-policy denial of `redshift-serverless:ListWorkgroups` while listing database choices. Secret creation subsequently succeeded. Evaluate any new denied action individually; that banner alone does not establish Lambda or Secrets Manager restrictions.

## Implementation ready in the repository

- `backend/src/api.ts` contains routing, exact-origin CORS, no-store responses, and sanitized error reporting.
- `backend/src/database.ts` handles local environment credentials or a Secrets Manager secret, five-minute credential/pool refresh, one database connection per execution environment, and verified TLS using the RDS CA bundle.
- `backend/src/catalog.ts` selects one active product with an available variant, ordered by product ID, variant display order, and variant ID. The query also returns `public_catalog` version metadata.
- `backend/src/server.ts` runs the local API on loopback, default port 3001. `backend/src/lambda.ts` supports API Gateway HTTP API payload version 2.0.
- `frontend/src/components/ConnectionTestPanel.tsx` renders the optional menu-page panel with loading, connected, empty-data, unavailable, and Retry states. It fetches once on mount and on manual Retry.
- `.env.example` files provide local placeholders. Real `.env` files, certificates downloaded for packaging, and build outputs are ignored by Git.
- Backend tests and build checks are included in the existing GitHub Actions workflow.

API behavior:

| Route | Expected behavior |
| --- | --- |
| `GET /api/health` | HTTP 200, `{"status":"ok"}`, without a database query |
| `GET /api/catalog/connection-test` | Fresh read returning connection status, `public_catalog` version, one product, and request ID |

Prices and catalog versions are strings. An empty eligible catalog returns a successful connection with `empty: true` and `product: null`. Missing catalog-version metadata yields `null`. Database/configuration failures return HTTP 503 and a generic message with a request ID. Logs expose allowlisted error categories. These catalog-test endpoints are public; CORS does not authenticate callers.

Historical verification passed for six backend tests, frontend lint, both builds, Lambda package loading, and browser loading/failure/success/empty/Retry/mobile behavior. Successful-data browser checks used intercepted responses. A real local MySQL connection refusal exercised the failure path. No successful live RDS query or deployed Amplify connection has yet been demonstrated.

## Resume in this order

### 1. Prepare the new device and verify AWS resources

Clone or update the repository and switch to `database-implementation`. Read `docs/aws-api-setup.md`, `docs/architecture-progress.md`, and `backend/README.md`. Respect any local uncommitted work.

Ask the user for the secret ARN, endpoint ID/status, selected subnet ID, and new security-group IDs. Verify the endpoint is Available, its VPC and service match this handoff, private DNS is enabled, VPC DNS support/hostnames are enabled, and the intended TCP 443 rules exist. Inspect candidate Lambda subnet routes and network ACLs.

Privately verify that the secret contains these exact keys, including `dbname` which may need to be added after using the RDS secret wizard:

```json
{
  "host": "ACTUAL_RDS_ENDPOINT",
  "port": 3306,
  "dbname": "TheBurgerLab",
  "username": "burgerlab_catalog_reader",
  "password": "PRIVATE_VALUE"
}
```

Use Workbench on the user's laptop to verify the reader exists, requires SSL, and has SELECT grants on the nine catalog tables. The SQL is in the setup guide. Inspect before rerunning account creation. Secret creation itself does not create the MySQL user.

### 2. Build the upload package

Use Node.js 24. From the repository root:

```powershell
npm ci
npm run test:backend
npm run build:backend
npm run lint
npm run build
npm run download-ca --workspace backend
npm run package:backend
```

The generated upload is `backend/dist/burgerlab-api.zip`, containing `lambda.cjs` and `certs/global-bundle.pem`. Generate it on the new device because it is ignored by Git. If Windows npm/download requests encounter a certificate trust error, the previous device used `$env:NODE_USE_SYSTEM_CA='1'` to use the Windows trust store while keeping verification enabled.

### 3. Create and configure Lambda

Use the proposed name `burgerlab-catalog-api`, Node.js 24, x86_64, 256 MB memory, 20-second timeout, and handler `lambda.handler`. Upload the ZIP. Attach the existing VPC, two suitable subnets in different Availability Zones, and `burgerlab-api`.

Give the execution role logging and VPC-interface permissions plus `secretsmanager:GetSecretValue` for the exact secret ARN. A customer-managed encryption key may also require `kms:Decrypt`. Configure seven-day CloudWatch log retention after the log group exists.

The plan targets reserved concurrency 2 and API throttling. Verify the account quota permits that reservation. If it does not, explain the actual constraint and choose a reviewed feasible concurrency arrangement; the requested number is an operational target, not an intrinsic dependency of MySQL connectivity.

Set these Lambda environment variables:

```text
DB_SECRET_ARN=<actual secret ARN>
DB_SSL_CA_PATH=certs/global-bundle.pem
ALLOWED_ORIGINS=http://localhost:5173,<actual test Amplify origin>
```

Lambda supplies its AWS Region. Keep allowed origins as comma-separated exact origins without trailing slashes. Add the main origin only if testing from main is intentionally authorized.

### 4. Publish the API and verify RDS

Create an API Gateway HTTP API, proposed name `burgerlab-catalog`, with a Lambda integration using payload format 2.0. Add the two explicit GET routes, use the `$default` stage, enable automatic deployment, and grant API Gateway permission to invoke Lambda.

Configure matching CORS origins, GET/OPTIONS methods, and credentials disabled. Initial stage throttle target is 2 requests/second with burst 2. Verify `/api/health`, then `/api/catalog/connection-test`. Match any failure request ID to CloudWatch. Confirm actual product and version values through read-only Workbench queries from the setup guide.

For failures, inspect credentials/grants, secret field names, CA packaging, database security groups, endpoint DNS/network access, IAM, and subnet ACLs/routes. Never diagnose by logging passwords or disabling certificate verification.

### 5. Test local and hosted UI

Set local frontend `VITE_API_BASE_URL` to the deployed API URL and `VITE_SHOW_CONNECTION_TEST=true`, then restart Vite. Open `/#/menu` and exercise Retry. A local frontend can call the deployed API without local database credentials.

For direct local-backend testing, copy `backend/.env.example` to ignored `backend/.env`, fill credentials privately, and run `npm run dev:backend`. Confirm this device has network access to RDS. Workbench installation is unnecessary for the Node driver.

Connect `database-implementation` as a separate Amplify branch. Configure its branch-specific Vite variables, deploy the existing frontend build output, and allow its actual origin in API Gateway and Lambda. The main site's existing URL is not the future test branch URL. Verify hosted panel data matches Workbench.

### 6. Complete the milestone and record evidence

Completion requires a real RDS response through the API, correct values displayed locally and on the test Amplify branch, working Retry/error handling, and recorded deployed resource identifiers. Then plan full menu and customization integration, catalog caching, and image-path delivery.

## Database and broader project context

The original model has 17 tables. The November 10 handoff provides detailed DDL for nine catalog/image tables and a seed defining 93 expected rows. Those tables are `MENU_ITEM`, `MENU_ITEM_VARIANT`, `INGREDIENT`, `RECIPE_INGREDIENT`, `MENU_ITEM_ALLOWED_MODIFICATION`, `IMAGE_ASSET`, `MENU_ITEM_IMAGE`, `UI_IMAGE_ASSIGNMENT`, and `CATALOG_VERSION`.

Use `public_catalog` as the version key; earlier documents proposed `public_menu`. Variant rows hold prices, prep times, and availability. Recipes are variant-specific; modification rules are product-specific. Numeric primary keys have no AUTO_INCREMENT in the supplied definitions.

Expected seed details include Medium default fries/soda variants, Small starting prices on cards, an active milkshake product with an unavailable variant, and placeholder equal ingredient usage across fries/soda sizes. Image rows use `/images/...` paths which still need corresponding public asset deployment. Some Bacon Deluxe rules extend beyond the customer modal's current options. These details matter for later catalog integration.

Future scope includes guest checkout, server-validated prices/customizations, purchase-time snapshots, payment confirmation, transactional/idempotent stock deductions, prep estimates, staff tools, and reporting. Payment vendor and authentication integration remain open. Preserve the current guest-first prototype scope while assessing broader requirements.

## Source material

- Project outline: https://docs.google.com/document/d/1ClRAzyKLbWYpFuG0QotdLC1Ad-Z2JoXFoOvrJS6EZqA/edit
- Current repository instructions: [AWS setup](aws-api-setup.md), [architecture progress](architecture-progress.md), [backend setup](../backend/README.md).
- User-provided files were stored in `C:/Users/Jaime/Downloads/` on the original device. Transfer these separately if the new device needs full schema/design detail:
  - `Burger_Lab_Codex_Tech_Stack_and_Implementation_Handoff.md`
  - `BurgerLab_Active_Database_Schema_Codex_Handoff.md`
  - `ISDS_454_Restaurant_ERD_Design_Rationale_FINAL_Reviewed (1).docx`
  - `BurgerLab_Codex_Database_Handoff_2026-11-10.md`
  - `burgerlab_frontend_seed_2026_11_10.sql`
  - `BurgerLab_FullSchema_ReadOnly_Audit.sql`

The audit SQL contains queries rather than captured results. Treat documents and scripts as reference evidence, and verify live state before executing changes. Refresh AWS documentation when performing console steps because interfaces and service constraints can change.
