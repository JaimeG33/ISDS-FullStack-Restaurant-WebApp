# Menu Setup

Managers open Menu Setup beside Menu on the database-implementation site. Demo manager self-enrollment remains enabled, so these actions affect shared data.

Create a named draft in an active category first. This reserves an item ID for the existing photo uploader. Configure prices, prep times, options, recipes and shared changes. Save draft explicitly before leaving. Choose placement on the final review screen when publishing. The default option must have sales enabled. Each configuration needs a positive price and valid recipe. Stock can still prevent ordering.

New ingredients save independently, including when created inside a recipe. Opening stock is measured in purchase units and recorded as a restock after conversion. Optional assignments change existing recipes immediately. Use Inventory for later stock adjustments.

Archive preserves IDs and history. Remove dependencies in working recipes and customization rules before archiving an ingredient. Restore ingredients before republishing a restored item. Existing hidden items remain separate from drafts.

## Deployment

The checkout Lambda handles JWT-protected GET and POST /api/manager/menu/setup with the existing manager integration and employee role check. Item saves use the existing endpoint. The current Status column supports Draft and Archived without migration. Ingredient retirement uses IsActive. Catalog revision locks serialize setup writes. No new services or permissions were added.

Verification included a mocked browser publish flow, backend tests, direct manager reads and a transaction exercise of creation, publication and restoration. The first exercise inadvertently committed temporary records when the reader opened a new transaction. Those records were removed and their absence verified. Catalog revisions and the movement allocator advanced. The repeated exercise suppressed nested transaction starts and rolled back.

For rollback, suspend setup writes and preserve any new records. Restore the previous web release and checkout package (local backend/dist/pre-setup.zip) together only after accounting for Draft and Archived states, which older manager editors do not distinguish. Remove the two setup routes if withdrawing the feature.

## Existing recipes and configuration photos

Open Menu Setup → Edit recipes & ingredients. Edit recipe opens the existing editor on Standard Recipe. Ingredient edits change purchase units, future restock conversion and allergens while preserving recipe units and stock history.

In Alter Sizes or Alter Variations, select the sellable combination and expand Configuration photo below its settings. Choose an assigned photo, select a library asset or upload a new one. Save Changes. Use main photo clears only the override. The first photo becomes primary if the product has none.

The customer card retains the primary image. The customization dialog follows the selected configuration and lets customers browse the product gallery independently. Selecting an option resets manual browsing. Apply the configuration-photo SQL before using overrides. The nullable foreign key references IMAGE_ASSET and the manager save requires membership in the product photo pool. Both catalog and checkout Lambdas need the updated queries.
