# Menu Setup design study

Open index.html directly in Edge or Chrome. No install, login, server or credentials are needed. Switch layouts at the top. Each has independent browser storage. Save a draft before switching. Reset restores the selected sample catalog. Screenshots are in screens/.

Try creating a Single and Double burger. Copy the first option, change the second recipe, and add BBQ sauce from inside Recipe. Enter three bottles with forty servings each. Check Inventory for 120 servings. Save a draft, resume, publish, check Menu, then archive and restore it.

## A · Guided
The dropdown keeps the current task prominent. Good for occasional setup. Keep step changes local and persist explicit draft checkpoints. Allocate the item ID before attaching photos. Publish the validated configuration in one transaction.

## B · Action cards
The four entry points make creation and retirement easy to discover. My preferred starting point for this restaurant. Load only the selected form. Save an ingredient independently when created inside a recipe, returning its ID to the unfinished item. Canceling the item leaves the saved ingredient available.

## C · Catalog
Search and record selection favor frequent maintenance. The list takes space away from editing. Fetch compact summaries, then load selected details and dependency counts. Check revisions before saving and refresh changed rows.

## Shared production implications
All three can share manager-only create, draft, publish, dependency lookup, archive and restore operations. Extend product status handling for Draft and Archived, keeping existing hidden products distinct. Allow incomplete drafts privately and verify ID allocation and upload ownership. Preserve per-category ordering, one default configuration and product-wide customization rules. Each variant owns recipe quantities. No separate recipe table is needed.

Create the ingredient and balance together. Record optional initial stock as one retry-safe restock movement in usage units. Check recipe assignments and allergen data. Recheck dependencies inside the archive transaction. Retain historical records and return restored products to review. Refresh affected catalog and inventory caches. Verify live schema before any future migration.

This page simulates workflows only. The surrounding staff screens are lightweight stand-ins. Reports and sales use illustrative numbers. Browser storage, simplified validation, single-photo previews and sample transactions do not implement production authorization, concurrency, checkout or auditing. The regular application remains unchanged. Use this page for offline testing.
