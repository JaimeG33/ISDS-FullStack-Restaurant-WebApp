# Step 2 — customer identity and write foundation

Updated November 29, 2026 after the live schema audit and user confirmation to use Cognito User Pools.

## Confirmed decisions

- Use Amazon Cognito User Pools for customer sign-up, email verification, sign-in, and password recovery. The browser calls BurgerLab's API only, so no Cognito Identity Pool is needed.
- Use a public browser app client with no client secret. Protect account routes with an API Gateway HTTP API JWT authorizer. Leave public health and catalog routes unauthenticated.
- Keep existing page layouts, colors, typography, and menu/cart behavior. Add only the sign-in, profile, and account-history controls needed for customer accounts.
- Resolve customer ownership from the verified token `sub`, never from an email address, client-supplied customer ID, order ID, or phone number.
- Do not automatically link legacy customer/order records by matching email. Existing customer rows remain unlinked until there is an explicit, verified account-linking workflow.
- Keep the catalog reader unchanged. Account/profile/history access will use a separate operations Lambda and a separate least-privilege MySQL principal/secret.
- This step does not write customer orders, payments, or inventory movements. Payment-provider test mode remains a later checkout step; inventory follows confirmed payment.

## Live schema facts used for this design

The exact read-only audit result is [`order-foundation-ddl-2026-11-29.json`](../database/reference/order-foundation-ddl-2026-11-29.json). It confirms:

- `CUSTOMER` has exact columns `CustomerID`, `FName`, `LName`, `Phone`, and `Email`. `CustomerID` is `int unsigned` primary key without `AUTO_INCREMENT`. There is no customer identity subject column or unique email index.
- `CUSTOMER_ORDER.CustomerID` is nullable and references `CUSTOMER.CustomerID`. Orders also store `FName`, `LName`, and `Phone` snapshots. This supports account-owned history for orders explicitly associated with a customer, but does not prove which existing orders belong to a newly authenticated account.
- `EMPLOYEE.AuthSubjectID` already exists as nullable `varchar(100)`, but it is not unique. Employee identity/authorization remains a separate staff workflow; a customer token must never receive employee privileges from an email or browser role.
- `CUSTOMER_ORDER`, `ORDER_ITEM_LIST`, `CUSTOMIZATION_INDEX`, and `PAYMENT` primary keys have no `AUTO_INCREMENT`. This account step needs generated `CustomerID`; order/payment generation and idempotency must be settled before those tables are written in the later checkout milestone.
- `ORDER_ITEM_LIST` independently references `MENU_ITEM` and `MENU_ITEM_VARIANT`. Future order writes must verify the variant belongs to the specified menu item in server logic.

## Customer mapping migration proposal

[`2026-11-29-customer-identity-foundation.sql`](../database/migrations/proposals/2026-11-29-customer-identity-foundation.sql) is additive and based on the captured DDL. It proposes:

1. `CUSTOMER.CustomerID` becomes `AUTO_INCREMENT` without changing its type or primary key.
2. Add nullable `CUSTOMER.AuthSubjectID`, stored with a case-sensitive ASCII collation for Cognito's opaque subject identifier.
3. Add a unique index on `AuthSubjectID`. MySQL unique indexes allow multiple `NULL` values, so existing and guest customers remain valid.

This is a proposal, not a migration already applied. Before execution, recapture the current `CUSTOMER` DDL, confirm the column/index are still absent, take an RDS snapshot, and have the database owner review the exact statement. MySQL 8.4 reference: [`AUTO_INCREMENT` behavior](https://dev.mysql.com/doc/refman/8.4/en/create-table.html) and [multiple `NULL` values in unique indexes](https://dev.mysql.com/doc/refman/8.4/en/create-index.html).

## API and transaction contract (implemented locally; not deployed)

Protected operations are planned as:

- `GET /api/account/me` — resolve Cognito `sub` to `CUSTOMER`, return the caller's profile only.
- `PUT /api/account/me` — create or update the caller's profile; the server ignores any submitted `CustomerID` or `AuthSubjectID` and uses the verified token subject.
- `GET /api/account/me/orders` — resolve the customer by token subject, then return only `CUSTOMER_ORDER` rows with that server-resolved `CustomerID`, with purchase-time item/modifier snapshots.

Use a transaction for account creation/profile changes. The unique `AuthSubjectID` constraint is the race-safe identity boundary; a duplicate retry must resolve to the existing `CustomerID` and must not create a second row. Profile writes require `FName` and `LName` because the live schema makes them non-null. This implementation does not copy, read, write, or match `CUSTOMER.Email`; the account UI displays the Cognito username. Existing orders are not backfilled or linked by email.

The operations database principal is proposed for column-level `SELECT`, `INSERT`, and `UPDATE` on the profile/identity columns in `CUSTOMER`, plus column-limited `SELECT` on `CUSTOMER_ORDER`, `ORDER_ITEM_LIST`, and `CUSTOMIZATION_INDEX` for private history. It will not receive `DELETE`, DDL, grants, email access, or order/payment/inventory write privileges in this step. The auditor principal is not reused.

## Deployment dependencies and remaining work

- Apply the reviewed customer mapping migration and create the separate operations principal/secret. The schema auditor has no DML or DDL privileges and cannot apply it.
- The Cognito pool/app client and JWT authorizer already exist in `us-east-2` and were checked with AWS MCP on November 29. Attach the authorizer only to protected account routes through a separate operations Lambda. Add PUT and the Authorization/Content-Type headers to API CORS while leaving public catalog routes public.
- The custom sign-up/sign-in/profile/history UI and Amplify Auth client integration are implemented locally, preserving existing page styling. The public client has no secret.
- The separate operations Lambda code now extracts the API Gateway-validated JWT subject, performs transactional profile upsert, filters history by the resolved customer, and loads a distinct secret. It still needs the migration, database principal/secret, execution role, and API wiring before deployment.
- Keep checkout creation, payment status writes, inventory movements, and staff authorization outside this account milestone.
