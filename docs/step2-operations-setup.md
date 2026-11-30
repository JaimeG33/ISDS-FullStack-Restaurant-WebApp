# Step 2 operations backend setup

Status: Step 2 test-branch deployment and acceptance are complete. Customer identity migration, grants, secret, operations Lambda/API, and isolated frontend rollout are live. Authenticated profile/history, retry, unauthorized access, and second-identity isolation checks passed.

## Decisions recorded

- AWS Region: `us-east-2`; HTTP API: `burgerlab-catalog` (`z0l6941rtl`).
- Cognito User Pool: `us-east-2_8dIeaicRN`; public app client: `2ebnpb38qr0v5em5hqmrm6l1ah` (no client secret); JWT authorizer: `wwpysk`.
- Customer ownership key: verified JWT `sub` mapped to `CUSTOMER.AuthSubjectID`. Email, phone, submitted numeric IDs, and legacy records are not identity links.
- Public catalog API/Lambda stay read-only. Account routes use the separate `operations-lambda.handler` and a dedicated DB principal, secret, and Lambda role.
- This milestone provides customer profile and private history. It does not create orders, update payments/inventory, or implement staff authorization.
- Cognito Lite rejected refresh-token rotation when the client was created. The existing public client uses a seven-day refresh-token lifetime without rotation; browser tokens are stored in session storage. Do not try to update that client without first reading and resending its complete existing configuration.

## Database owner actions

The first attempt failed because `CUSTOMER_ORDER_ibfk_1` references `CUSTOMER.CustomerID`. The corrected migration temporarily drops and restores that exact FK; MySQL documents this drop/change/re-add workaround for referenced columns ([ALTER TABLE](https://dev.mysql.com/doc/refman/8.4/en/alter-table.html)). The user applied the corrected migration and grants from Workbench. A fresh metadata audit confirms `CustomerID` is `AUTO_INCREMENT`, the nullable unique Cognito subject mapping exists, and the original FK is restored. The user-provided `SHOW GRANTS` output matches the proposed restricted privileges.

1. Review `database/reference/order-foundation-ddl-2026-11-29.json` against the live `TheBurgerLab` schema immediately before a change.
2. **Complete.** User created the RDS snapshot `step2`; AWS confirms it is available and encrypted.
3. **Complete.** User applied `database/migrations/proposals/2026-11-29-customer-identity-foundation.sql` from Workbench. The migration adds the generated `CustomerID`, nullable subject field, and unique subject key required by the account service. It drops/restores the existing `CUSTOMER_ORDER_ibfk_1` as part of the change.
4. **Complete.** User created `burgerlab_account_ops` using `database/migrations/proposals/2026-11-29-account-operations-grants.sql`. Pasted `SHOW GRANTS` output matches the intended column-limited access.
5. Store credentials in Secrets Manager as `burgerlab/account-operations`, with JSON in this format:

```json
{
  "host": "YOUR_RDS_ENDPOINT",
  "port": 3306,
  "dbname": "TheBurgerLab",
  "username": "burgerlab_account_ops",
  "password": "REPLACE_LOCALLY"
}
```

The auditor account and secret are not reused. The user stored `burgerlab/account-operations`; a local read-only check confirmed it is readable and contains the expected connection fields and `burgerlab_account_ops` username, without printing its password. A subsequent approved read-only database check authenticated as `burgerlab_account_ops@%` in `TheBurgerLab`, executed zero-row SELECT statements on all four granted tables, and matched the expected column-limited grants. No customer rows were read or changed. Keep the RDS SG setting as previously decided during development; revisit its broad source after development as agreed.

## AWS deployment record

On November 29, 2026 (Pacific time), the separate `burgerlab-account-operations-api` Lambda and role were created. The role has VPC execution access and `GetSecretValue` only for `burgerlab/account-operations`. The Lambda uses the existing API VPC/subnets/security-group path and has three API Gateway routes, all using JWT authorizer `wwpysk`. API CORS now includes PUT and the Authorization/Content-Type headers. Public health/catalog still return 200, anonymous account GETs return 401, and account PUT preflight returns 204. The isolated Amplify branch has public Cognito configuration; jobs 7 and 8 for commits `2b23b6a` and `74885b5` succeeded. The temporary S3 deployment bucket was deleted after Lambda became active.

Deployment specification:

1. Create a Node.js 24 Lambda named `burgerlab-account-operations-api`, handler `operations-lambda.handler`, from `backend/dist/burgerlab-operations-api.zip`.
2. Attach a separate role with VPC execution/logging permissions and `secretsmanager:GetSecretValue` only for the new account-operations secret ARN. Do not reuse the catalog Lambda role.
   Restrict the Lambda resource policy so only this API Gateway can invoke it; do not grant direct invocation to browser identities or general principals.
3. Place it in the existing RDS VPC/subnets and use the existing Lambda-to-RDS security-group path. Configure `DB_SECRET_ARN`, `DB_SSL_CA_PATH=/var/task/certs/global-bundle.pem`, and `ALLOWED_ORIGINS` for localhost and the isolated Amplify branch. No DB credential belongs in Lambda environment variables.
4. Add the three account routes in API Gateway, integrated to the operations Lambda:
   - `GET /api/account/me`
   - `PUT /api/account/me`
   - `GET /api/account/me/orders`
5. Attach authorizer `wwpysk` to all three routes. Keep existing public catalog/health routes unauthenticated.
6. Update HTTP API CORS for the existing and isolated frontend origins, methods `GET`, `PUT`, `OPTIONS`, and headers `Authorization`, `Content-Type`. Do not add wildcard credentialed CORS.

## Frontend build configuration

Set public Vite variables for local/Amplify builds:

- `VITE_API_BASE_URL` to the API Gateway endpoint (local account routes are not implemented in the catalog-only local server).
- `VITE_COGNITO_USER_POOL_ID=us-east-2_8dIeaicRN`
- `VITE_COGNITO_USER_POOL_CLIENT_ID=2ebnpb38qr0v5em5hqmrm6l1ah`

These pool/client identifiers are public frontend configuration, not secrets. The Cognito app client must remain a public client with no client secret.

## Verification gate

Local verification passed with user approval on November 29, 2026: frontend production build, frontend lint, backend TypeScript/esbuild build, operations ZIP packaging, and 17 backend unit tests. New account tests use mock MySQL connections and do not contact AWS/RDS. After the database owner applies the migration and provisions the dedicated principal/secret, AWS/Cognito integration verification still requires explicit approval. That acceptance flow will create/update a `CUSTOMER` row. Deployment and Amplify push remain separate approval steps. Keep `main` unchanged.

Live acceptance after the user's instruction to finish Step 2: synthetic Cognito identity `step2-acceptance-1796014013411@example.com` signed in; initial profile GET returned 404, profile PUT returned 200, subsequent profile GET and private history GET returned 200, and retrying the same profile PUT returned 200. Returned profile matched the test values and history was empty. A second signed-in identity received 404 for both profile and history and was then deleted from Cognito. Missing/invalid JWTs and anonymous profile writes returned 401. The first synthetic `CUSTOMER` row remains for traceability; remove it only under a separate data-cleanup decision. Email verification/password reset with a real inbox remains a manual UX check, not a dependency for the tested account API.

Planned verification after prerequisites: compile/package both Lambda handlers; exercise Cognito confirmation/sign-in/profile create/update; confirm missing/invalid JWTs are rejected by API Gateway; use two test identities to confirm private-history isolation; and confirm retrying profile writes leaves one subject mapping. Account acceptance writes a customer test record, so remove/retain that record only under the user's explicit data-cleanup direction.
