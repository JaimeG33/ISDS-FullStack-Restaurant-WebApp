# BurgerLab API connection progress

## Current outcome (2026-11-28, America/Los_Angeles)

The browser-to-database implementation is operational locally and on the isolated Amplify branch. Full menu conversion has NOT begun. Only the separate connection panel reads live data.

- Test site: https://database-implementation.d3hphetax4mmzy.amplifyapp.com/#/menu
- API base: https://z0l6941rtl.execute-api.us-east-2.amazonaws.com
- Local page: http://localhost:5173/#/menu (start Vite if not running).
- Verified in a real browser at both origins: Classic Cheeseburger, Standard, decimal price `6.49`, catalog version `1`.
- COMPLETE: user independently ran both read-only Workbench queries and confirmed exact agreement: MenuItemID101, Classic Cheeseburger, VariantID201, Standard, price6.49, public_catalog version1. The connection-test milestone is accepted.

### Resource inventory

| Resource | Identifier / settings | Purpose |
| --- | --- | --- |
| HTTP API | burgerlab-catalog / z0l6941rtl | Public HTTPS front door for catalog reads |
| Integration | uqhqdcp, AWS_PROXY, payload2, timeout25s | Invoke the existing handler using its expected event format |
| Routes | g3aj0of: GET /api/health; t72u727: GET /api/catalog/connection-test | Explicit read-only surface; no catch-all or writes |
| API stage | $default; automatic deployment; default route rate2/s, burst2 | Simple URL and best-effort traffic control |
| Lambda | burgerlab-catalog-api; existing code unchanged in this implementation | Query RDS using the reader secret and verified TLS |
| Lambda invocation policy additions | BurgerLabHttpHealth, BurgerLabHttpCatalogTest | API/stage/GET-path/source-account scoped invocation |
| Log groups | /aws/lambda/burgerlab-catalog-api and /aws/apigateway/burgerlab-catalog; both7 days | Recent sanitized diagnostic and request metadata |
| Amplify | d3hphetax4mmzy / database-implementation; DEVELOPMENT | Isolated frontend build with public API URL and panel enabled |
| Unchanged production | main / https://main.d3hphetax4mmzy.amplifyapp.com | Existing menu remains unchanged |

API CORS and Lambda ALLOWED_ORIGINS both contain exactly `http://localhost:5173` and `https://database-implementation.d3hphetax4mmzy.amplifyapp.com`. GET/OPTIONS allowed; credentials disabled. Other Lambda env values were preserved. Anonymous access is intentional for public catalog data; CORS is not authentication.

### Next session and rollback

1. Read this current outcome before the chronological checkpoints below.
2. Connection-test acceptance is complete. Discuss and plan the separate full-catalog/menu milestone with the user before starting it.
3. Local dev: `npm run dev -- --port 5173 --strictPort`; ignored frontend/.env.local already points to the API and enables the panel. No local backend is needed to test the deployed API.
4. To hide the panel, set VITE_SHOW_CONNECTION_TEST=false only for the test branch and rebuild (and update local config/restart Vite). To stop public API access, remove its stage/routes or narrowly scoped invoke permissions; do not alter RDS to simulate failures.
5. Lambda code updates still use the existing ZIP build/upload path; pushing frontend commits does not deploy Lambda. Do not enable paid features or change quotas as part of this milestone.

## Purpose and authorization

2026-11-28 (America/Los_Angeles): user approved implementing the browser connection-test milestone with incremental recovery notes and high guidance. Keep main and its hosted site unchanged. Work on database-implementation. No schema/seed changes, full-menu replacement, paid-plan upgrade, or GitHub-to-Lambda automation.

## Architecture and rationale

Browser -> API Gateway HTTP API -> existing Lambda -> RDS TheBurgerLab. Lambda retrieves its reader credentials from Secrets Manager over the existing VPC endpoint. Browsers receive public catalog data, never database credentials. The existing separate panel proves the full path before replacing the static menu.

- Project: 372684705982; resource Region: us-east-2; local profile: isds454_burgerlab.
- Lambda: burgerlab-catalog-api, Node24, lambda.handler, 256MB, timeout20s.
- Amplify: d3hphetax4mmzy; existing production branch main.
- Database test already returned Classic Cheeseburger / Standard / 6.49 / catalog version1.
- Keep shared Lambda quota10. Reserved concurrency2 deferred because AWS requires100 unreserved for positive reservations. User chose a throttled demo instead of increasing quota. API rate limits are best effort, not strict concurrency or spending limits.
- Retain Lambda/API logs seven days for recent troubleshooting. Do not log secrets, raw SQL or response bodies.
- HTTP API: explicit GET /api/health and GET /api/catalog/connection-test, proxy payload2, default stage, rate2/s burst2 per route. Anonymous public catalog reads; CORS is not authentication.
- CORS and Lambda origin gate: localhost:5173 and the separate Amplify test branch. Main unchanged.

## Checkpoints

1. COMPLETE: baseline verification. AWS MCP GetCallerIdentity succeeded for the expected project. Local diagnostic changes and untracked handoff existed before this implementation; preserve them.
2. COMPLETE: Lambda log retention 7 days.
3. COMPLETE: API routes, integration, scoped permissions, both origins, throttling, and actual access-log delivery.
4. COMPLETE: direct HTTPS tests and local real-browser panel verification.
5. COMPLETE: isolated Amplify deployment job1 and hosted real-browser panel verification.
6. COMPLETE: frontend lint/build, 8 backend tests, backend build, targeted bundle scan, browser checks, and user-confirmed independent Workbench comparison passed.

## Resume instructions

Inspect actual AWS state before repeating mutations. Use AWS MCP for cloud operations. Do not print secret values or real env-file contents. Do not deploy main or recreate the API. No remaining acceptance actions for the connection-test milestone. Earlier entries below are historical, not instructions to repeat completed steps.

### Checkpoint: logging and API shell
- COMPLETE: Lambda log retention set to7 days.
- CREATED HTTP API z0l6941rtl, endpoint https://z0l6941rtl.execute-api.us-east-2.amazonaws.com. CORS localhost only initially. Routes/stage not yet created. Resume by configuring this API; do not create another.


### Checkpoint: API wiring complete
- Integration uqhqdcp; GET health route g3aj0of; GET catalog route t72u727; stage $default auto-deploy.
- Lambda permission statements BurgerLabHttpHealth and BurgerLabHttpCatalogTest scoped to API/stage/GET paths and source account.
- Access log group /aws/apigateway/burgerlab-catalog retention7; metadata only. Default route throttle2rps/burst2.
- NEXT: direct HTTPS and frontend checks.

### Checkpoint: HTTPS verified
- Health200 and catalog200 via real API; returned Classic Cheeseburger / Standard / 6.49 / version1. Local origin CORS header correct.
- Sandbox DNS blocked the first probe; approved external-network retry succeeded. No API fault.
- Set ignored frontend/.env.local public API URL and show flag; preserved other values without printing them.


### Resumed 2026-11-28
- Confirmed API/stage deployed; both log groups retention7. Only Amplify main exists. Main latest job2 SUCCEED (2026-10-25); preserve it.
- No commit or push performed before interruption. Local server is no longer listening; restart for browser tests.


### Checkpoint: Amplify test branch and hosted origin
- Created database-implementation branch (DEVELOPMENT) under existing Amplify app d3hphetax4mmzy. Auto-build temporarily disabled until source review/push; no build started yet.
- Branch-only variables: VITE_API_BASE_URL=https://z0l6941rtl.execute-api.us-east-2.amazonaws.com, VITE_SHOW_CONNECTION_TEST=true, AMPLIFY_MONOREPO_APP_ROOT=frontend. Reuses existing app build spec (Node24, npm ci, npm run build, frontend/dist).
- Test origin: https://database-implementation.d3hphetax4mmzy.amplifyapp.com
- Updated API CORS and Lambda ALLOWED_ORIGINS to localhost:5173 plus test origin. Preserved all other Lambda environment variables without printing them.
- Local browser harness stored in ignored backend/dist/browser-check.cjs; temporary Playwright installation needed repair. Browser checks still pending.

### Checkpoint: local browser and HTTP validation passed
- Headless Microsoft Edge loaded http://localhost:5173/#/menu against the real HTTPS API: connected, Classic Cheeseburger / Standard / $6.49 / version1.
- Exactly one mount request and one manual Retry request, both200 and no-store. No polling during observation. Simulated empty,503,429 states passed without altering RDS.
- Both configured origins preflight204 with exact allow-origin; unrelated origin has no allow-origin and GET403; unconfigured POST404.
- Frontend compiled bundle scan found no DB_PASSWORD, DB_SECRET_ARN, reader username, AWS access-key pattern or private-key marker. Real env files ignored, only examples tracked. This is a targeted scan, not proof against arbitrary unknown secrets.
- Existing frontend lint/build and backend8 tests/build passed. No runtime source changed since those checks.
- Main Git ref before work: abcec07f68baa2add1b0819f51f566ee497c88e3. Main Amplify latest deployment job2 remains the baseline.
- Independent Workbench comparison requested from user; pending, do not claim it was performed.
- NEXT: push reviewed diagnostics/docs on database-implementation and start isolated Amplify build. Local browser harness is ignored, not included in deployment or commits.

### Checkpoint: source published and deployment requested
- Reviewed diagnostic source/tests and setup docs committed/pushed as cd93f72 to database-implementation only.
- Started Amplify RELEASE build for database-implementation. Auto-build still off while initial validation is underway. Inspect job status before starting another job.

### Checkpoint: deploy running and limit checks
- Amplify test-branch job1 RUNNING; do not start a duplicate.
- Lambda configuration update Successful/Active.
- A bounded eight-request health burst returned eight200s. Throttle remains configured2rps/burst2 but AWS applies it best effort; no hard-limit behavior claimed. Browser429 behavior was validated with interception.
- Checking access-log delivery separately; configuration alone is insufficient evidence of delivery.

### Checkpoint: access logs and main isolation verified
- CloudWatch GetLogEvents confirmed actual health/catalog200 entries. Fields are requestId, integrationRequestId, route, status, latencyMs; integrationRequestId matches Lambda's response requestId.
- Main site opened in Microsoft Edge: The Burger Lab title, existing menu visible, zero connection-test panels.
- Amplify test-branch job1 still building. Next action is poll job1 then run hosted browser harness; do not recreate resources or redeploy main.

### Checkpoint: hosted browser verification passed
- Amplify database-implementation job1 BUILD/DEPLOY/VERIFY all SUCCEED; source pushed at cd93f72. No main build started.
- Headless Edge loaded test branch and displayed real product/variant/price/version. One mount request, one Retry request, both200/no-store. Empty/503/429 simulated states passed on hosted page too.
- Frontend implementation itself did not need edits: existing panel was enabled by build configuration. Normal skeleton menu still uses static data.
- Final actions: save/push this handoff, enable test-branch frontend auto-build, verify main job/ref unchanged. Auto-build is only for Amplify frontend, not Lambda.

### Final configuration verification
- Enabled enableAutoBuild=true only on database-implementation after the successful hosted test. Future pushes to this branch rebuild the frontend; Lambda remains manually deployed.
- Main still has only its previous jobs (latest job2 from October25); main Git ref remains abcec07f68baa2add1b0819f51f566ee497c88e3.
- Implementation and checkpoint docs pushed at cd93f72 and edbb027. Final documentation-only push may trigger another frontend build; runtime code/configuration is identical to verified job1.
- No outstanding implementation changes. One acceptance confirmation remains: independent Workbench product/version comparison by the developer. No database rows, schema, seeds, passwords, networking, memory/runtime, shared concurrency quota, or main hosting settings were changed by this implementation.

### Final acceptance — user confirmation
The user ran both Workbench SELECT queries and confirmed the exact expected product, variant, price, and catalog version. All acceptance checks for the connection-test milestone are complete. Next milestone is planning full database-backed menu integration; no new implementation or cloud changes authorized by this confirmation alone.
