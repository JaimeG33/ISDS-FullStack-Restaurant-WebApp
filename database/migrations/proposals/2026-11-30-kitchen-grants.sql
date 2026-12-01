-- Run as the database owner. Replace the placeholder locally before executing.
CREATE USER 'burgerlab_kitchen'@'%' IDENTIFIED BY 'REPLACE_WITH_STRONG_UNIQUE_PASSWORD' REQUIRE SSL;
GRANT SELECT (EmployeeID, FName, LName, Position, AuthSubjectID)
ON TheBurgerLab.EMPLOYEE TO 'burgerlab_kitchen'@'%';
GRANT SELECT (OrderID, FName, OrderDate, Stat, EstimatedReadyAt, KitchenVisible), UPDATE (Stat)
ON TheBurgerLab.CUSTOMER_ORDER TO 'burgerlab_kitchen'@'%';
GRANT SELECT (OrderID, OrderItemID, Quantity, ItemNameAtPurchase, VariantNameAtPurchase)
ON TheBurgerLab.ORDER_ITEM_LIST TO 'burgerlab_kitchen'@'%';
GRANT SELECT (OrderItemID, CustomID, IngredientNameAtPurchase, QuantityDelta)
ON TheBurgerLab.CUSTOMIZATION_INDEX TO 'burgerlab_kitchen'@'%';
GRANT INSERT (OrderID, EmployeeID, StatusAtTransition, OccurredAt)
ON TheBurgerLab.KITCHEN_ORDER_TRANSITION TO 'burgerlab_kitchen'@'%';
