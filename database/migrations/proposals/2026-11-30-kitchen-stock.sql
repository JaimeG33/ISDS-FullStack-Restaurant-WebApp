-- Proposed only. Compare against fresh DDL and take a snapshot before owner applies.
USE TheBurgerLab;

ALTER TABLE EMPLOYEE ADD UNIQUE KEY uq_employee_auth_subject (AuthSubjectID);
ALTER TABLE CUSTOMER_ORDER ADD COLUMN KitchenVisible TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE KITCHEN_ORDER_TRANSITION (
  OrderID INT UNSIGNED NOT NULL,
  EmployeeID INT NOT NULL,
  StatusAtTransition VARCHAR(30) NOT NULL,
  OccurredAt DATETIME NOT NULL,
  PRIMARY KEY (OrderID, StatusAtTransition),
  FOREIGN KEY (OrderID) REFERENCES CUSTOMER_ORDER (OrderID),
  FOREIGN KEY (EmployeeID) REFERENCES EMPLOYEE (EmployeeID)
) ENGINE=InnoDB;

-- Other movement types can occur multiple times for an ingredient and order line.
ALTER TABLE INVENTORY_MOVEMENT ADD UNIQUE INDEX uq_checkout_consumption
  (OrderItemID, IngredientID, ((CASE WHEN MovementType = 'CheckoutConsumption' THEN 1 ELSE NULL END)));

INSERT INTO CHECKOUT_ID_ALLOCATOR (IDKind, LastID)
SELECT 'INVENTORY_MOVEMENT', COALESCE(MAX(MovementID), 0) FROM INVENTORY_MOVEMENT;
