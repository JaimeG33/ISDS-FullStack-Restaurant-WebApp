# Inventory update — December 4, 2026

Deployment target: existing checkout Lambda and database-implementation Amplify branch. Preserve main. No schema, seed, or resource configuration changes.

Correction now sets an absolute balance in usage units, including zero. The ledger records the signed difference. The client sends expectedBalance; the server rejects stale counts and preserves idempotent retries after subsequent stock consumption. Restock continues to convert purchase units. Deploy the backend before the web client; an older client cannot submit a Correction without expectedBalance and receives a validation error.

Balances use a responsive card grid and omit unnecessary trailing decimal zeros. Movement history uses server-side pagination (10/25/50/100, default 25), stable date/name/method sorting, and method filtering across the full ledger. Lambda forwards raw query parameters to the manager inventory reader. Customer-linked cancellation returns are grouped with customer orders and also show the employee when present.

Verification before rollout: 49 backend tests, frontend and backend builds, frontend lint, and desktop/mobile browser fixture checks passed. No live inventory adjustment is required for deployment verification.

Rollback: backend/dist/inventory-rollback/checkout-api.zip holds the previous live package. Restore the previous web release and backend together if needed; the new client relies on the new backend response and Correction contract. Existing ledger entries remain valid signed movements.

Deployment verification is pending.
