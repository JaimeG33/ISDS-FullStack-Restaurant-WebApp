# BurgerLab API connection progress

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
3. COMPLETE: API routes, integration, scoped permissions, localhost CORS, throttling, and access logs. Hosted origin remains pending.
4. PARTIAL: direct HTTPS tests passed; local browser panel not yet verified.
5. PENDING: isolated Amplify branch deployment and browser test.
6. PARTIAL: frontend lint/build, 8 backend tests, and backend build passed before interruption. Browser/security checks and independent data comparison pending.

## Resume instructions

Inspect actual AWS state before repeating mutations. Record newly created resource IDs immediately here. Use AWS MCP for cloud operations. Do not print secret values or real env-file contents. Do not deploy main. Next action: browser verification, then isolated Amplify branch deployment. Do not recreate the API.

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
