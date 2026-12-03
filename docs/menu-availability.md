# Menu availability and manager workflow

Use **Create new product** for a separate dish. Add sizes only when they share the same customization rules. Select one default for an active product. **Enable sales** controls manual pauses independently of inventory. Archive and save to retire a variation while preserving order history. Restore it and enable sales to sell it again.

The editor shows stock at load time. Reload after inventory changes. Shortages use the ingredients for one standard serving. Checkout still verifies actual quantities, customizations and concurrent orders.

The public GET /api/catalog/version route must target the checkout Lambda, which can read inventory. It returns the catalog revision and unavailable variant IDs in one statement. GET /api/catalog stays on the catalog reader. Keep those routes separate when redeploying. Local development needs inventory read access for the version query.

The browser checks status on load, on returning to the visible tab or menu, and every two minutes on a visible home or menu page. A stock change reuses the cached catalog. Product edits increment its revision. A failed availability check shows a retry option.

Archived variations use the reserved unsigned DisplayOrder value 4294967295 with both availability and default cleared. The manager can restore them. The storefront excludes them. This avoids changing the existing schema.
