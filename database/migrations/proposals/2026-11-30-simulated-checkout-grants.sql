-- Proposed dedicated principal. Replace the placeholder password locally in Workbench.
-- Execute only after 2026-11-30-simulated-checkout-foundation.sql is reviewed and applied.
USE `TheBurgerLab`;
CREATE USER 'burgerlab_checkout_writer'@'%' IDENTIFIED BY 'REPLACE_WITH_STRONG_UNIQUE_PASSWORD' REQUIRE SSL;

GRANT SELECT (`CatalogKey`, `Version`) ON `TheBurgerLab`.`CATALOG_VERSION` TO 'burgerlab_checkout_writer'@'%';
GRANT SELECT (`CustomerID`, `AuthSubjectID`) ON `TheBurgerLab`.`CUSTOMER` TO 'burgerlab_checkout_writer'@'%';
GRANT SELECT (`IDKind`, `LastID`), UPDATE (`LastID`) ON `TheBurgerLab`.`CHECKOUT_ID_ALLOCATOR` TO 'burgerlab_checkout_writer'@'%';
GRANT SELECT (`OrderID`, `CheckoutRequestID`, `CheckoutPayloadHash`, `GuestAccessHash`, `Total`, `Stat`, `FName`, `LName`, `SubTotal`, `Tax`, `OrderDate`, `EstimatedReadyAt`),
      INSERT (`OrderID`, `CustomerID`, `FName`, `LName`, `Phone`, `OrderDate`, `Stat`, `SubTotal`, `Tax`, `Total`, `BasePrepSeconds`, `BusynessMultiplier`, `EstimateCalculatedAt`, `EstimatedReadyAt`, `CheckoutRequestID`, `CheckoutPayloadHash`, `GuestAccessHash`)
  ON `TheBurgerLab`.`CUSTOMER_ORDER` TO 'burgerlab_checkout_writer'@'%';
GRANT SELECT (`OrderID`, `OrderItemID`, `ItemNameAtPurchase`, `VariantNameAtPurchase`, `Quantity`, `UnitFinalPrice`, `TotalItemPrice`),
      INSERT (`OrderItemID`, `OrderID`, `MenuItemID`, `VariantID`, `Quantity`, `ItemNameAtPurchase`, `VariantNameAtPurchase`, `BasePriceAtPurchase`, `UnitFinalPrice`, `TotalItemPrice`)
  ON `TheBurgerLab`.`ORDER_ITEM_LIST` TO 'burgerlab_checkout_writer'@'%';
GRANT SELECT (`OrderItemID`, `CustomID`, `IngredientNameAtPurchase`, `QuantityDelta`, `PriceAdjAtPurchase`),
      INSERT (`CustomID`, `OrderItemID`, `IngredientID`, `QuantityDelta`, `PriceAdjAtPurchase`, `IngredientNameAtPurchase`)
  ON `TheBurgerLab`.`CUSTOMIZATION_INDEX` TO 'burgerlab_checkout_writer'@'%';
GRANT INSERT (`PaymentID`, `OrderID`, `AmountPaid`, `PaymentStatus`, `PaymentRef`, `PaymentDate`)
  ON `TheBurgerLab`.`PAYMENT` TO 'burgerlab_checkout_writer'@'%';

SHOW GRANTS FOR 'burgerlab_checkout_writer'@'%';
