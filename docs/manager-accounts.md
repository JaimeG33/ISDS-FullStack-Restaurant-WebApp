# Manager account access

Before the presentation, verify that a trusted manager can sign in and review existing staff. Removing self-enrollment preserves previous grants, including demo managers. Correct unwanted grants through the existing database administration process. The Accounts tab only grants access.

## Rollout

1. Disable demo enrollment on the old checkout backend immediately when rolling out. Remove GET and POST /api/account/staff-role from the gateway and retire both demo enrollment flags. Deploy the updated checkout handler before publishing the frontend so old browser bundles cannot grant roles.
2. Run `npm run package:checkout -w backend` to build both Lambda packages. Deploy burgerlab-checkout-api.zip to the private checkout function and burgerlab-accounts-api.zip to burgerlab-manager-accounts (Node 24, accounts-lambda.handler, outside the VPC). Set CHECKOUT_FUNCTION and COGNITO_USER_POOL_ID on the directory function. Its role needs lambda:InvokeFunction on checkout, cognito-idp:ListUsers on the JWT issuer pool and log writes to its own log group.
3. Route GET and POST /api/manager/accounts to the directory function using HTTP API payload v2, the existing manager JWT authorizer and scoped invoke permissions. It checks the manager session through checkout before querying Cognito. It then sends the directory results directly to checkout, which rechecks permissions. Browser request bodies cannot supply this top-level invocation field. No schema migration is needed.
4. Publish with VITE_ENABLE_LIVE_KITCHEN and VITE_ENABLE_MANAGER set to true. Keep at least one trusted manager mapped in EMPLOYEE before retiring enrollment.
5. Verify that a customer and a cook receive 403 on both manager operations and that anonymous requests fail. Confirm the retired endpoint cannot grant access even from an old browser session.

## Using Accounts

Open Employee → Accounts. Search by registered email, name or role. Refresh after a new registration, allowing for Cognito directory propagation. Guests and orders never appear. Pending or disabled registrations are visible but ineligible. Confirm the email with the intended person before granting Cook or Manager. A cook can later become a manager. The recipient uses their existing login at #/staff. Keep the directory off the projector because it displays registered email addresses.
