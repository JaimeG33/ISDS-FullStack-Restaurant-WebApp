-- Run only after creating Burgerlab_schema_auditor in MySQL Workbench's
-- Server > Users and Privileges screen and setting its password there.
-- This grants no SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, or DROP.
-- MySQL's REFERENCES privilege allows schema metadata visibility and is limited
-- to TheBurgerLab. Do not grant global privileges or GRANT OPTION.

ALTER USER 'Burgerlab_schema_auditor'@'%' REQUIRE SSL;
GRANT REFERENCES ON `TheBurgerLab`.*
  TO 'Burgerlab_schema_auditor'@'%';

SHOW GRANTS FOR 'Burgerlab_schema_auditor'@'%';
