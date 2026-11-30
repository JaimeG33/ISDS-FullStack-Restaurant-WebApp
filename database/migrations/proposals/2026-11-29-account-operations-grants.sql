-- PROPOSAL ONLY — do not execute until the database owner approves.
-- Target schema: `TheBurgerLab`; exact identifiers retain their live case.
-- Replace the password locally before running. Never commit the replacement value.
-- Create the corresponding Secrets Manager secret separately as
-- `burgerlab/account-operations` with host, port, dbname, username and password.

CREATE USER 'burgerlab_account_ops'@'%'
  IDENTIFIED BY 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD'
  REQUIRE SSL;

GRANT SELECT (`CustomerID`, `AuthSubjectID`, `FName`, `LName`, `Phone`),
      INSERT (`FName`, `LName`, `Phone`, `AuthSubjectID`),
      UPDATE (`FName`, `LName`, `Phone`)
  ON `TheBurgerLab`.`CUSTOMER`
  TO 'burgerlab_account_ops'@'%';

GRANT SELECT (`OrderID`, `CustomerID`, `OrderDate`, `Stat`, `SubTotal`, `Tax`, `Total`, `EstimatedReadyAt`)
  ON `TheBurgerLab`.`CUSTOMER_ORDER`
  TO 'burgerlab_account_ops'@'%';
GRANT SELECT (`OrderID`, `OrderItemID`, `ItemNameAtPurchase`, `VariantNameAtPurchase`, `Quantity`, `UnitFinalPrice`, `TotalItemPrice`)
  ON `TheBurgerLab`.`ORDER_ITEM_LIST`
  TO 'burgerlab_account_ops'@'%';
GRANT SELECT (`OrderItemID`, `CustomID`, `IngredientNameAtPurchase`, `QuantityDelta`, `PriceAdjAtPurchase`)
  ON `TheBurgerLab`.`CUSTOMIZATION_INDEX`
  TO 'burgerlab_account_ops'@'%';

-- Verify as an administrator before provisioning the Lambda secret/role:
-- SHOW GRANTS FOR 'burgerlab_account_ops'@'%';
-- The account must not have DELETE, DDL, GRANT OPTION, PAYMENT, INVENTORY,
-- EMPLOYEE, or catalog write privileges.
