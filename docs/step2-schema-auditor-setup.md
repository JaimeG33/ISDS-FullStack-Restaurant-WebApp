# Step 2 schema auditor setup

This one-time setup lets the local development environment inspect live MySQL schema metadata without granting it permission to read customer/order rows or change database objects. The user must approve each audit run before it is executed.

## Network access finding — resolve before creating/storing this login

The live RDS instance endpoint is `isds454-burgerlab-db.c1ymsmsy6iw2.us-east-2.rds.amazonaws.com:3306`. Its security group `sg-0558ca3caff7069ca` was inspected on November 29, 2026. The inbound TCP 3306 permission contains both the API Lambda security-group source `sg-0380f311a02a1aa6b` and `0.0.0.0/0` (all IPv4 addresses). This means the database login endpoint is reachable broadly; a restricted MySQL grant does not restrict network reachability. No security-group change has been made.

Recommended eventual change: remove the public `0.0.0.0/0` source while preserving the Lambda security-group source, then allow only specific developer/team public IPs that need direct database access. Coordinate with teammates because removing the broad source can stop their Workbench connections. AWS recommends limiting RDS security-group inbound sources to specific application ranges or security-group references: [RDS security best practices](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_BestPractices.Security.html).

If you are making this console change yourself: in the AWS Console set Region to **us-east-2**, open **EC2 → Security Groups**, select `sg-0558ca3caff7069ca`, then choose **Inbound rules → Edit inbound rules**. In the MySQL/TCP 3306 permission, retain source security group `sg-0380f311a02a1aa6b` and remove only the IPv4 source `0.0.0.0/0`. Add a separate MySQL/TCP 3306 rule for **My IP** (or explicitly approved teammate IPs as `/32` entries). Leave the self-referencing rule alone. Confirm the entries before saving; this can disconnect other database clients that depended on the open source.

Current user decision: retain the broad IPv4 source temporarily during development because teammate IPs are not yet collected, then narrow it after most development is complete. No security-group change has been made. The MySQL grant remains metadata-only. Revisit ingress before production use and preserve the Lambda source and any teammate addresses that remain necessary.

## Why this account is separate

- AWS sign-in grants AWS API access; it does not grant MySQL administrator privileges.
- The existing `burgerlab/catalog-reader` remains restricted to the nine public catalog tables.
- The schema auditor is separate from both the catalog reader and the future application writer.
- The auditor receives only MySQL `REFERENCES` on the `TheBurgerLab` schema and TLS-only connections. It receives no `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `DROP`, or `GRANT OPTION` privilege. `REFERENCES` can be used when defining a foreign key, but this account has no `CREATE` or `ALTER` privileges with which to add one.
- MySQL requires some privilege on an object to expose its metadata and `SHOW CREATE TABLE` requires a privilege on that table. `REFERENCES` is available at database scope; it permits foreign-key references, but without `CREATE`/`ALTER` privileges it cannot change the existing tables. See the MySQL 8.4 privilege and `SHOW CREATE TABLE` references before changing this grant.

References: [MySQL metadata visibility](https://dev.mysql.com/doc/refman/8.4/en/information-schema-introduction.html), [`SHOW CREATE TABLE`](https://dev.mysql.com/doc/refman/8.4/en/show-create-table.html), and [MySQL privilege scopes](https://dev.mysql.com/doc/refman/8.4/en/privileges-provided.html).

## Create the MySQL account once

This requires an existing database administrator connection. AWS login alone cannot create a MySQL user. Since this development computer does not have Workbench installed, use Workbench on a teammate's computer that already has an authorized administrator connection, or install/use a MySQL client on this computer and connect with the database owner's administrator credentials. Do not send those administrator credentials here. The new auditor account below is all the database access the audit runner needs.

1. Open **Server → Users and Privileges** and select **Add Account**.
2. Set login name to `Burgerlab_schema_auditor` (uppercase `B`) and host matching to `%`. MySQL account usernames are case-sensitive, so the username in Secrets Manager must match this exact spelling. This host pattern is only a MySQL account match; the AWS security group limits network sources. The project owner has chosen to temporarily retain the broad `0.0.0.0/0` rule during development and plans to narrow it later.
3. Choose the standard password authentication option and generate a unique strong password. Enter it in Workbench only. Do not put it in a `.sql` file, GitHub, a screenshot, or chat.
4. Leave all global and schema/table privileges unchecked. Apply the account creation. Do not create a full administrator account for the application or share the existing administrator's password with me; use that administrator only in Workbench to create this narrowly scoped auditor.
5. Open `database/scripts/step2-grant-schema-auditor.sql` in a new Workbench tab connected to `TheBurgerLab` and run it. This enforces TLS, grants metadata visibility only on this schema, and displays the final grant list. Confirm it contains only `REFERENCES` on `TheBurgerLab` plus the default `USAGE` account entry. Stop if Workbench reports an error; do not broaden privileges to make the script pass.

## Store the auditor credential in AWS Secrets Manager

After the MySQL grant is confirmed, create a secret in project `372684705982`, selected Region `us-east-2`:

- Secret name: `burgerlab/schema-auditor`
- Secret type: Other type of secret / JSON
- JSON keys: `host`, `port`, `dbname`, `username`, `password`
- `host`: `isds454-burgerlab-db.c1ymsmsy6iw2.us-east-2.rds.amazonaws.com`; `port`: `3306`; `dbname`: `TheBurgerLab`; `username`: `Burgerlab_schema_auditor` (uppercase `B`); `password`: the generated password
- Do not paste the JSON into this chat. Use the AWS-managed encryption key as for the existing catalog-reader secret. Do not alter that existing secret.

The local AWS profile is already configured for this project. If its role can read the new secret, the audit runner can fetch it directly; if it cannot, we should add narrowly scoped `secretsmanager:GetSecretValue` access for this one secret rather than sharing the password. After the secret is stored, tell me only that the account and secret are ready. I will not run a test until I explain the exact read-only query and you give the final go-ahead.

## Audit runner

From the repository's `backend` directory, the runner will be:

```powershell
$env:NODE_USE_SYSTEM_CA = '1'
node scripts/audit-live-order-schema.mjs
```

The connection-only check and the full audit were run on November 29, 2026 after the user authorized them. The full audit output is captured in [`database/reference/order-foundation-ddl-2026-11-29.json`](../database/reference/order-foundation-ddl-2026-11-29.json). For a connection-only check, add `--connection-only`; this retrieves the secret and executes only the server/schema/principal metadata query. A full run verifies the RDS TLS certificate and hostname, lists visible table names, reads server/schema metadata, and issues `SHOW CREATE TABLE` only for the seven named order/account tables. Neither mode selects business rows; the full run prints DDL. Secret values are never printed. Obtain the user's approval before any future audit run. The local AWS role must have `secretsmanager:GetSecretValue` on this secret; if the read fails for permission reasons, grant only that action on this secret, not broader Secrets Manager access.

For the approved Step 2 preflight, use `node scripts/audit-live-order-schema.mjs --step2-preflight`. It prints only server/schema/principal metadata, `SHOW CREATE TABLE CUSTOMER`, and the current login's `SHOW GRANTS`; it does not read business rows or modify the database.

Once Step 2 is accepted, the auditor can be disabled/revoked or retained for development by an explicit decision. The future write credential must be a separate user with only the agreed application DML privileges; never reuse this auditor or a MySQL administrator account in Lambda.
