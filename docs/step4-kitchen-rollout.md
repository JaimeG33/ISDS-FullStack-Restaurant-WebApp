# Step 4 kitchen and stock rollout

The repository implementation uses whole-order transitions and the stored checkout estimate. Existing orders default to hidden from the active queue. New orders become visible in the same transaction that commits stock and the simulated sale.

## Owner preflight

With approval for the live read-only check, inspect exact DDL, indexes, triggers and grants for EMPLOYEE, CUSTOMER, CUSTOMER_ORDER, ORDER_ITEM_LIST, CUSTOMIZATION_INDEX, PAYMENT, CHECKOUT_ID_ALLOCATOR, INGREDIENT, RECIPE_INGREDIENT, INVENTORY and INVENTORY_MOVEMENT. Check duplicate employee subjects, confirm Cook and Manager mappings, verify inventory balance coverage and variant recipe quantities including fries and drinks, and inspect the open order IDs and status counts. Review legacy open orders with the owner before changing visibility. Leave Step 3 acceptance rows hidden. Do not reconstruct historical stock. Capture sanitized metadata and verify a fresh snapshot before applying the proposed migration.

## Activation

- Provision a dedicated kitchen DB principal and Secrets Manager secret. Grant SELECT on EMPLOYEE (EmployeeID, FName, LName, Position, AuthSubjectID), CUSTOMER_ORDER (OrderID, FName, OrderDate, Stat, EstimatedReadyAt, KitchenVisible), ORDER_ITEM_LIST and CUSTOMIZATION_INDEX snapshot columns read by kitchen.ts, UPDATE on CUSTOMER_ORDER.Stat, and INSERT on KITCHEN_ORDER_TRANSITION.
- Extend the checkout principal with SELECT on CUSTOMER_ORDER.CustomerID, UPDATE on CUSTOMER_ORDER.KitchenVisible, SELECT on the referenced INGREDIENT and INVENTORY columns, UPDATE on INVENTORY.QuantityOnHandUsageUnits and LastUpdatedAt, and INSERT on INVENTORY_MOVEMENT. Keep TLS verification and allocator grants.
- Package the checkout Lambda, verify its current role/VPC, and grant access to the kitchen secret. Set KITCHEN_DB_SECRET_ARN. Add JWT-protected GET /api/staff/orders, POST /api/staff/orders/{id}/transition and GET /api/account/orders/{id}. Use the existing CORS origins and JWT authorizer.
- Coordinate the checkout cutover window. Set ENABLE_CHECKOUT_STOCK=true on the checkout Lambda and VITE_ENABLE_LIVE_KITCHEN=true on the isolated Amplify branch. Leave main isolated. A rollback disables the new UI and reverts the backend deployment as needed. Retain existing orders, transitions, ledger records and balances for reconciliation.

## Live acceptance with separate go-ahead

Propose two labeled synthetic purchases, one guest and one signed in, with exact verified ingredient deltas before running them. Verify private guest access and account ownership, then advance the guest ticket in one staff browser while observing a second staff browser and the customer tracker. Check estimate expiry before Ready. Retry the same checkout and repeat a staff action. Compare the order, transition, movement counts and balances before and after. Verify decline and shortage without persisted writes. Race two purchases for limited stock only with an owner-approved test setup and a reconciliation plan. Record affected order IDs and observed changes.

## Read-only preflight on November 30

MySQL 8.4.11 reported TheBurgerLab with case-sensitive table names. Live DDL confirmed the signed EmployeeID, nullable and non-unique AuthSubjectID, manually assigned unsigned MovementID, and three-decimal inventory quantities. KitchenVisible and KITCHEN_ORDER_TRANSITION are still pending migration. The checkout writer still has Step 3 grants. The metadata login returned no visible triggers, but it cannot verify trigger absence without sufficient privileges.

The checkout writer found four orders, #1 through #4, all Received. Orders #1 and #2 are the documented Step 3 acceptance rows. Orders #3 and #4 need an owner decision before they enter the operational queue.

The catalog reader found recipes for all nine active and available variants. Each fries size uses 1.000 of Fries portion. Each fountain soda size uses 1.000 of Soda cup. Confirm whether these are intentional count-based demo units before stock activation.

The metadata auditor received ER_TABLEACCESS_DENIED_ERROR on EMPLOYEE and INVENTORY row checks. Use an existing authorized owner session for the remaining checks:

```sql
USE TheBurgerLab;
START TRANSACTION READ ONLY;
SELECT Position, COUNT(*) AS employees, COUNT(NULLIF(TRIM(AuthSubjectID), '')) AS mapped
FROM EMPLOYEE GROUP BY Position;
SELECT COUNT(*) AS duplicate_subject_groups
FROM (
  SELECT AuthSubjectID FROM EMPLOYEE WHERE AuthSubjectID IS NOT NULL
  GROUP BY AuthSubjectID HAVING COUNT(*) > 1
) duplicates;
SELECT g.IngredientID, g.Name, g.UsageUnit, i.QuantityOnHandUsageUnits
FROM INGREDIENT g LEFT JOIN INVENTORY i USING (IngredientID)
WHERE g.IsActive = 1 ORDER BY g.IngredientID;
SHOW TRIGGERS FROM TheBurgerLab;
ROLLBACK;
```

## Owner Workbench results

The duplicate employee subject query returned zero duplicate groups. The employee position query and SHOW TRIGGERS both returned no rows in Workbench. Provision at least one Cognito-linked Cook or Manager employee before staff acceptance.

The inventory coverage query returned all 17 active ingredients (1001 through 1017) with NULL on-hand quantity. Since INVENTORY.QuantityOnHandUsageUnits is NOT NULL, these results identify missing inventory rows. Stock enforcement must stay disabled until the owner sets starting quantities for the ingredients, including the intended fries and soda usage units. Record opening balances with matching opening stock movements in one transaction after approving the quantities. Keep the four existing orders out of the queue pending the cutover decision for orders #3 and #4.

## Migration verification

The owner applied the migration. A fresh read-only checkout writer session confirmed both unique indexes, the KitchenVisible column with default 0, the transition table and foreign keys, and the INVENTORY_MOVEMENT allocator row at 0. Orders #1 through #4 have KitchenVisible = 0. EMPLOYEE and INVENTORY remain empty. The writer has schema-wide SELECT, INSERT, UPDATE and DELETE, so fixture setup can run without another Workbench migration.

## Opening inventory

Owner approved 100 units per active ingredient and count-based fries and soda recipes. Orders #3 and #4 remain hidden. A single transaction created the 17 opening balances and 17 OpeningBalance movements; reconciliation matched all 17 at 1,700.000 units total. The dedicated kitchen secret and database principal are pending. Use the kitchen grants proposal and store the login directly in Secrets Manager with the same JSON fields as the checkout secret. The checkout writer cannot create or grant another MySQL user.

## Staged backend deployment

Verified the kitchen secret and column grants over TLS. Deployed the checkout Lambda package with the kitchen secret permission and registered the three JWT-protected routes. The health route returned 200 and anonymous staff and account receipt requests returned 401. Created the dedicated synthetic Cognito cook and mapped employee 900001. A direct Lambda invocation with the test employee subject returned an authorized empty queue. This smoke check exercised the Lambda and database, while end-to-end Cognito JWT sign-in remains part of live acceptance. Removed the temporary upload object and bucket. Stock enforcement remains disabled pending purchase acceptance.

## Live acceptance

Enabled stock enforcement and the isolated live kitchen UI. Amplify job 16 succeeded. The authenticated routes initially returned HTTP 500 because the checkout Lambda policy only permitted the previous routes. Added route-specific invocation permissions and verified the owning account receipt returns 200, a foreign receipt returns 404, and an authenticated customer without an employee mapping receives 403 from the kitchen API.

Approved test orders #5 (guest) and #6 (signed in) each cost $7.07. Guest decline returned 402 without a sale, retry returned order #5, the correct receipt token returned 200, and the wrong token returned 404. Order #6 appeared in its signed-in customer's history. Read-only reconciliation found six total orders, two test payments, and exactly seven consumption movements per test order. Each burger reduced buns, patties, cheese, lettuce and sauce by one, pickles by three, and onions by two. The resulting balances matched the ledger for all 17 ingredients.

Two independent authenticated cook sessions observed the shared queue. Order #6 stayed Received after its saved estimate expired, then the customer receipt observed Preparing, Ready and Picked up after staff actions. Retried Ready and verified one recorded Ready event. Both test orders finished Picked up and left the active queue. Final database reconciliation found three transitions per order, 14 consumption movements and zero balance-to-ledger mismatches.

The hosted branch returned 200 and served the live kitchen bundle. Interactive two-browser acceptance was not completed. Tests used independent Cognito sessions against the deployed API. The live stock contention exercise remains pending an approved setup. The two test sales remain in history.

## Timed kitchen workflow revision

The owner approved automatic preparation after approximately ten seconds, followed by automatic Ready after the full original prep duration. The customer receives the countdown when preparation starts. Staff can freeze and resume the current timer, advance timed stages manually, and cancel any active order. Cancelling while still Received compensates the checkout consumption movements in the same transaction. Once preparation starts, cancellation leaves consumption recorded. Customers confirm pickup through their authorized guest link or account. The RDS preflight reported the MySQL event scheduler ON. The event advances orders even with all browsers closed.

Apply the timed-kitchen proposal as the database owner before deploying the API. It adds deadline and hold columns, installs a disabled scheduled event, and extends the kitchen grants for cancellation. Configure POST /api/orders/{id}/pickup with guest token authorization in the Lambda and POST /api/account/orders/{id}/pickup with the existing JWT authorizer. Add route-specific Lambda invocation permissions for both. Deploy backend and frontend, verify the protected route and live polling, then enable the event with ALTER EVENT TheBurgerLab.BURGERLAB_ADVANCE_ORDERS ENABLE. Staff transitions remain in the staff audit table and automatic transitions persist on the order row.

For live acceptance use approved disposable orders to test both automatic stages, Received and Preparing holds, resume timing, cancellation before and after preparation, owner-only pickup, and inventory reconciliation. Confirm an order advances with both customer and kitchen screens closed. While the timer is held, verify another staff view and the customer receipt see the same state. The earlier requirement for manual Ready is superseded by this revision.

### Timed workflow live acceptance

The isolated branch deployed 4006284 in Amplify job 18. The owner enabled the scheduled event. Order #8 stayed Received on hold past its initial deadline and cancelled with all seven ingredient movements reversed. Order #9 entered Preparing without intervening status requests and cancelled with consumption retained. Signed-in order #10 began its 225-second countdown after Preparing. Hold suspended the deadline and Resume preserved the remaining duration. Pickup before Ready returned 409. The server saved Ready while both order views were idle, and the owning customer then confirmed Pickup. The hosted bundle includes the revised controls and the deployed API verified the workflow. Interactive browser acceptance remains unverified.

Orders #8 through #10 remain as labelled simulated acceptance sales. Inventory matched the ledger for all 17 ingredients, with a net reduction of two cheeseburgers' worth. No additional test orders were created.

### Customer tracker and false hold fix

The latest user test order reached Preparing automatically, was advanced to Ready manually, and was later Cancelled. The kitchen driver's BIGINT comparison returned the string "0" for an unheld order. The frontend treated it as true and offered Resume even though there was no paused timer. The queue now derives a JSON boolean from the nullable saved pause value. The Order status navigation now loads only active orders owned by the JWT subject, displays their current statuses and deadlines, and links to the private account receipt. New signed-in purchases open the account receipt directly.
