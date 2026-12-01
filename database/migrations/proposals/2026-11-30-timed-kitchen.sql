-- Apply as the database owner before deploying the timed workflow.
-- Verify @@GLOBAL.event_scheduler = 'ON' in the rollout preflight.
USE TheBurgerLab;

ALTER TABLE CUSTOMER_ORDER
  ADD COLUMN StageDueAt DATETIME(3) NULL,
  ADD COLUMN HeldRemainingMs INT UNSIGNED NULL,
  ADD KEY ix_order_stage_due (KitchenVisible, Stat, StageDueAt);

-- Start with this event disabled. Enable after the API and UI are deployed.
CREATE EVENT BURGERLAB_ADVANCE_ORDERS
  ON SCHEDULE EVERY 1 SECOND
  DISABLE
  DO
    UPDATE CUSTOMER_ORDER
    SET StageDueAt = CASE Stat
        WHEN 'Received' THEN TIMESTAMPADD(SECOND,
          GREATEST(0, COALESCE(TIMESTAMPDIFF(SECOND, EstimateCalculatedAt, EstimatedReadyAt), 0)),
          UTC_TIMESTAMP(3))
        ELSE NULL
      END,
      Stat = CASE Stat WHEN 'Received' THEN 'Preparing' ELSE 'Ready' END
    WHERE KitchenVisible = 1 AND Stat IN ('Received', 'Preparing')
      AND HeldRemainingMs IS NULL
      AND COALESCE(StageDueAt,
        CASE Stat WHEN 'Received' THEN TIMESTAMPADD(SECOND, 10, OrderDate)
          ELSE EstimatedReadyAt END) <= UTC_TIMESTAMP(3);

-- Kitchen service needs deadline access and the columns used for cancellation returns.
GRANT SELECT (StageDueAt, HeldRemainingMs, EstimateCalculatedAt),
      UPDATE (StageDueAt, HeldRemainingMs)
  ON CUSTOMER_ORDER TO 'burgerlab_kitchen'@'%';
GRANT SELECT (IngredientID, QuantityOnHandUsageUnits),
      UPDATE (QuantityOnHandUsageUnits, LastUpdatedAt)
  ON INVENTORY TO 'burgerlab_kitchen'@'%';
GRANT SELECT (IngredientID, OrderItemID, QuantityChangeUsageUnits, MovementType),
      INSERT (MovementID, IngredientID, OrderItemID, EmployeeID, QuantityChangeUsageUnits, MovementType, OccurredAt)
  ON INVENTORY_MOVEMENT TO 'burgerlab_kitchen'@'%';
GRANT SELECT (IDKind, LastID), UPDATE (LastID)
  ON CHECKOUT_ID_ALLOCATOR TO 'burgerlab_kitchen'@'%';
