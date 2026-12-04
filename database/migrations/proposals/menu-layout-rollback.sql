-- Logical rollback. Pause manager writes and restore previous Lambda and web builds first.
-- Keep additive tables and assignments for recovery. Legacy readers use the primary category.
USE TheBurgerLab;
START TRANSACTION;
UPDATE MENU_ITEM m JOIN MENU_ITEM_CATEGORY x USING(MenuItemID) JOIN MENU_CATEGORY c USING(CategoryID)
SET m.Category=c.CategoryName WHERE x.IsPrimary=1;
UPDATE CATALOG_VERSION SET Version=Version+1,UpdatedAt=UTC_TIMESTAMP(6) WHERE CatalogKey='public_catalog';
COMMIT;
-- Reconcile legacy changes before enabling the new writers again.
