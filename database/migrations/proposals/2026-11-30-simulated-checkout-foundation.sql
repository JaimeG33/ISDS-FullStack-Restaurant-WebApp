-- Proposed Step 3 migration for the verified TheBurgerLab schema (MySQL 8.4).
-- Review live DDL and take an available RDS snapshot immediately before execution.
-- DDL commits implicitly. Run only once; stop on any preflight mismatch.
USE `TheBurgerLab`;

-- Request and guest-capability identifiers are nullable so historical orders remain valid.
-- The browser generates both UUID request ID and 32-byte random guest secret.
-- Only its SHA-256 hash is retained in MySQL.
ALTER TABLE `CUSTOMER_ORDER`
  ADD COLUMN `CheckoutRequestID` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  ADD COLUMN `CheckoutPayloadHash` binary(32) DEFAULT NULL,
  ADD COLUMN `GuestAccessHash` binary(32) DEFAULT NULL,
  ADD UNIQUE KEY `uq_CUSTOMER_ORDER_CheckoutRequestID` (`CheckoutRequestID`),
  ADD UNIQUE KEY `uq_CUSTOMER_ORDER_GuestAccessHash` (`GuestAccessHash`);

-- Serialize ID allocation without changing existing primary keys or dropping FKs.
-- The initial values come from the exact live tables. The legacy demo cannot write RDS.
CREATE TABLE `CHECKOUT_ID_ALLOCATOR` (
  `IDKind` varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `LastID` int unsigned NOT NULL,
  PRIMARY KEY (`IDKind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO `CHECKOUT_ID_ALLOCATOR` (`IDKind`, `LastID`)
SELECT 'CUSTOMER_ORDER', COALESCE(MAX(`OrderID`), 0) FROM `CUSTOMER_ORDER`
UNION ALL SELECT 'ORDER_ITEM_LIST', COALESCE(MAX(`OrderItemID`), 0) FROM `ORDER_ITEM_LIST`
UNION ALL SELECT 'CUSTOMIZATION_INDEX', COALESCE(MAX(`CustomID`), 0) FROM `CUSTOMIZATION_INDEX`
UNION ALL SELECT 'PAYMENT', COALESCE(MAX(`PaymentID`), 0) FROM `PAYMENT`;

-- Runtime allocator, on one connection inside the order transaction:
-- UPDATE CHECKOUT_ID_ALLOCATOR SET LastID = LAST_INSERT_ID(LastID + 1) WHERE IDKind = ?;
-- SELECT LAST_INSERT_ID() AS NewID;
