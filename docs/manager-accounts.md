# Manager account access

Before the presentation, verify that a trusted manager can sign in and review existing staff. Removing self-enrollment preserves previous grants, including demo managers. Correct unwanted grants through the existing database administration process. The Accounts tab only grants access.

## Rollout

1. Disable demo enrollment on the old checkout backend immediately when rolling out. Remove GET and POST /api/account/staff-role from the gateway and retire both demo enrollment flags. Deploy the updated checkout handler before publishing the frontend so old browser bundles cannot grant roles.
2. Set COGNITO_USER_POOL_ID on the checkout handler to the same pool used by the JWT authorizer. Allow its execution role cognito-idp:ListUsers on that pool alone. Verify network access to the regional Cognito API, especially for a private VPC. No Cognito write permission is needed.
3. Route GET and POST /api/manager/accounts to checkout with the same JWT authorization and CORS as the other manager endpoints. Verify checkout can read customer profiles and employee mappings, insert employees, update employee positions and use the existing catalog lock. No schema migration is needed.
4. Publish with VITE_ENABLE_LIVE_KITCHEN and VITE_ENABLE_MANAGER set to true. Keep at least one trusted manager mapped in EMPLOYEE before retiring enrollment.
5. Verify that a customer and a cook receive 403 on both manager operations and that anonymous requests fail. Confirm the retired endpoint cannot grant access even from an old browser session.

## Using Accounts

Open Employee → Accounts. Search by registered email, name or role. Refresh after a new registration, allowing for Cognito directory propagation. Guests and orders never appear. Pending or disabled registrations are visible but ineligible. Confirm the email with the intended person before granting Cook or Manager. A cook can later become a manager. The recipient uses their existing login at #/staff. Keep the directory off the projector because it displays registered email addresses.
