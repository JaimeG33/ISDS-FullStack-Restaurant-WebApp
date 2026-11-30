-- PROPOSAL ONLY — reviewed against database/reference/order-foundation-ddl-2026-11-29.json.
-- Do not execute until the user reviews and explicitly approves this migration.
-- Target: MySQL 8.4.11, schema `TheBurgerLab`.
--
-- Adds the minimum storage needed to provision a database customer record for a
-- Cognito-authenticated account. Existing CUSTOMER rows keep their CustomerID
-- and receive NULL AuthSubjectID; no email-based account linking is performed.
-- The unique nullable subject key supports safe concurrent/idempotent mapping.
--
-- `CUSTOMER.CustomerID` is referenced by `CUSTOMER_ORDER_ibfk_1`, so MySQL 8.4
-- requires dropping that child constraint before altering the parent key, then
-- restoring it. Pause all writes to CUSTOMER_ORDER while these three ALTERs run.
-- Run each ALTER separately and stop immediately on any error.

ALTER TABLE `CUSTOMER_ORDER`
  DROP FOREIGN KEY `CUSTOMER_ORDER_ibfk_1`;

ALTER TABLE `CUSTOMER`
  MODIFY COLUMN `CustomerID` int unsigned NOT NULL AUTO_INCREMENT,
  ADD COLUMN `AuthSubjectID` varchar(128)
    CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  ADD UNIQUE KEY `uq_CUSTOMER_AuthSubjectID` (`AuthSubjectID`);

ALTER TABLE `CUSTOMER_ORDER`
  ADD CONSTRAINT `CUSTOMER_ORDER_ibfk_1`
    FOREIGN KEY (`CustomerID`) REFERENCES `CUSTOMER` (`CustomerID`);

-- After all three ALTERs succeed, verify with:
-- SHOW CREATE TABLE `CUSTOMER`;
-- SHOW CREATE TABLE `CUSTOMER_ORDER`;
-- Confirm CustomerID remains the primary key and is AUTO_INCREMENT, and the
-- exact new AuthSubjectID column and unique index are present. Confirm
-- CUSTOMER_ORDER_ibfk_1 still references CUSTOMER(CustomerID).
