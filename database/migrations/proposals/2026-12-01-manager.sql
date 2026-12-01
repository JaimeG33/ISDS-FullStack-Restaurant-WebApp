USE TheBurgerLab;
ALTER TABLE CUSTOMER_ORDER ADD IsTestOrder BOOLEAN NOT NULL DEFAULT FALSE, ADD ReadyAt DATETIME(3) NULL;
UPDATE CUSTOMER_ORDER SET IsTestOrder = TRUE WHERE OrderID IN (1,2,5,6,8,9,10);
UPDATE CUSTOMER_ORDER o JOIN KITCHEN_ORDER_TRANSITION t USING (OrderID)
SET o.ReadyAt = t.OccurredAt WHERE t.StatusAtTransition = 'Ready';
ALTER EVENT BURGERLAB_ADVANCE_ORDERS DO
    UPDATE CUSTOMER_ORDER
    SET ReadyAt = CASE WHEN Stat = 'Preparing' THEN COALESCE(ReadyAt, UTC_TIMESTAMP(3)) ELSE ReadyAt END,
      StageDueAt = CASE Stat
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
ALTER TABLE INVENTORY_MOVEMENT ADD AdjustmentReason VARCHAR(255) NULL,
ADD RequestID CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL, ADD UNIQUE (RequestID);

GRANT SELECT (ReadyAt), UPDATE (ReadyAt) ON CUSTOMER_ORDER TO 'burgerlab_kitchen'@'%';
