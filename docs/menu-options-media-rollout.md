# Menu options and media rollout

Implemented December 4, 2026 on database-implementation. Preserve main. Demo Manager self-enrollment remains enabled by owner choice, including access to upload operations.

## Database structure

The owner applied database/migrations/proposals/2026-12-04-menu-options-media.sql. Live verification confirmed six size-linked variants, Vanilla on variant 210, unchanged variant IDs 201â€“210, and blank calories. The recipe audit found no fractional quantities.

- MENU_ITEM_SIZE and MENU_ITEM_VARIATION define ordered, product-owned size and type labels. They hold no prices or recipes.
- MENU_ITEM_VARIANT remains the purchasable configuration with its existing price, preparation time, availability, default and historical ID. It gains size/type references, optional integer calories and optional description. Composite foreign keys enforce product ownership. Generated normalized keys enforce unique combinations including null dimensions.
- Fries 204â€“206 and Soda 207â€“209 are sizes. Milkshake 210 is Vanilla. Burger configurations remain Standard. Labels remain synchronized for older consumers and new purchase snapshots.
- RECIPE_INGREDIENT continues to reference VariantID. MENU_ITEM_ALLOWED_MODIFICATION remains shared across the product's configurations. Existing decimal quantity columns and inventory precision remain intact. Menu API writes accept integral quantities only.
- IMAGE_ASSET gains storage type, full and thumbnail keys, uploader and upload timestamp. Existing bundled image paths continue working.
- MENU_ITEM_IMAGE remains the product photo pool with ordered associations and one primary image when nonempty. Removing an assignment preserves the shared asset and all other references.
- IMAGE_UPLOAD tracks the owner, target product, source key, original filename, expiry, state and processed image. Pending and Ready assets stay outside the shared library. Save Changes activates and assigns processed images transactionally.
- Existing category, purchase snapshot and customization tables are unchanged.

Calories and optional descriptions are employee-only in the interface. public_catalog changes for purchasing behavior. menu_presentation changes for photos, nutrition, descriptions and ordering. Size/type label or configuration changes affect public_catalog, while reordering their definitions affects presentation only.

## AWS resources

- Private S3 bucket burgerlab-menu-media-372684705982-us-east-2, using SSE-S3 and the default four Block Public Access controls.
- CloudFront distribution E37BAB6K9QGKAR, https://d1dgtboa2h94bq.cloudfront.net, using OAC E19D0QFUSLI7UK. Bucket policy grants this distribution reads only under published/ and requires HTTPS.
- S3 gateway endpoint vpce-0f737756baf64951a on rtb-02bef7ca51ff3b401. The Lambda security group permits HTTPS to regional S3 prefix list pl-7ba54012. No NAT gateway was added.
- Existing checkout role has object permissions restricted to staging/, processed/ and published/ in this bucket. Upload POSTs expire after five minutes, with an exact key, declared MIME type and a 10 MiB bound.
- Finalization checks upload ownership/target/expiry, decodes still JPEG/PNG/WebP, limits input to 25 megapixels, strips metadata and re-encodes full and thumbnail WebP images at maximum widths/heights 1280 and 480 without upscaling. It is safe to repeat before commitment.
- Published keys are immutable. Customer cards use thumbnails and customer customization uses the full image. Image resolution accepts the configured HTTPS media origin only.
- Source staging expires after one day. Processed staging expires after nine days. The daily burgerlab-menu-media-cleanup Lambda removes uncommitted uploads older than the seven-day post-expiry retention window, checking product and UI references first. It retains detached committed library assets. EventBridge invokes it daily at 12:00 UTC. Logs retain seven days.

Storage, requests, CloudFront delivery and image processing consume project usage/credits. The project was on the Free plan during provisioning. No plan upgrade, Lambda memory increase or concurrency increase was made.

## Interfaces and packaging

Existing item detail/save now include size/type definitions, configuration metadata, the ordered photo pool and primary ID. Negative client definition IDs map to generated database IDs within the save transaction. New configurations save unavailable first, then can be enabled after a valid recipe is saved. Existing configurations cannot disappear through omission.

POST /api/manager/menu/uploads initializes a private upload. POST /api/manager/menu/uploads/finalize validates and prepares it. Both use the existing JWT manager integration, and permissions come from the server's employee lookup. The client cannot select another uploader identity.

Run npm run package:checkout -w backend to package Sharp with the matching Linux x64/glibc native runtime. The package script installs the currently installed Sharp version into a build-only runtime directory. Existing Windows native modules are not copied into Lambda packages. The cleanup function uses the same package with handler checkout-lambda.cleanup.

Set MEDIA_BUCKET and MEDIA_ORIGIN on checkout/cleanup, and VITE_MEDIA_ORIGIN on the Amplify branch. Retain other branch and function settings when changing environment variables.

## Verification

- 44 backend tests passed, including decoded image validation, bounded output, no enlargement and image-origin validation. Three frontend request/retry tests passed.
- Frontend lint and production build passed, with manager and live-kitchen flags enabled. Both Lambda packages built successfully.
- Live save checks covered unchanged data, nutrition-only revision behavior, integer rejection, new unavailable configurations, repeat finalization, photo pool commitment and CloudFront delivery. Test definitions/configurations and photographs were removed, and original Fries data restored.
- Hosted browser checks verified three Fries sizes with no variations, initially collapsed recipe rows, full-width responsive fields and layouts at 1440, 820 and 390 pixels without horizontal editor overflow.
- A real hosted upload traversed browser, API Gateway, the VPC Lambda and S3, then became the primary photo on Save Changes. Removing it detached the association. Original pool restored afterward.
- The first hosted upload timed out because Lambda egress lacked S3 access. The restricted prefix-list rule resolved it, and the repeated browser test passed.
- The deployed cleanup handler ran successfully with zero eligible records, then with backdated fixtures. It removed an expired unreferenced upload and retained a fixture referencing an assigned image. The remaining fixture was removed manually and the original photo association preserved.

## Rollback

Prior catalog and checkout packages are saved in the local temporary burgerlab-menu-options-rollback directory. Pause menu edits, restore matching previous web and Lambda versions, and disable the two upload routes and cleanup schedule if reverting this feature. Keep additive tables and columns, all variant IDs and purchase history. Do not drop columns or delete uploaded library assets during rollback.

Previous code does not understand separate dimensions or uploaded image origins. It may show combined VariantName labels and placeholders for uploaded photos. Use the current menu as a reference when reverting primary photos to retained bundled assets. Reconcile catalog changes before re-enabling old writers.

The current implementation does not add product creation, variant archival, calorie calculation, customer nutrition display, or variation-specific modification rules. Staff can create size/type definitions and explicit sellable combinations for existing products.

## Completion

Amplify job 28 deployed the feature and job 29 deployed the final photo-control polish, thumbnails and revision correction. Both succeeded on database-implementation. The matching catalog, checkout and cleanup Lambda packages reported successful updates.

A final hosted test created a variation and sellable configuration, verified it saved unavailable, and selected Large Fries in customer customization. Temporary configurations and definitions were removed and original data restored. Size definition reordering was verified to preserve public_catalog. Temporary employee records, upload objects and Cognito login were removed. The two pre-existing untracked handoff documents were preserved.
