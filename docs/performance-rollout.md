# December 2, 2026 performance rollout

These live settings in us-east-2 supersede the initial demo limits. The HTTP API uses a default rate of 10 requests per second and burst of 20 per route. GET /api/staff/orders overrides these to 20 and 30. Browser preflight caching is 300 seconds. Retry-After is exposed. Allowed origins, methods and request headers are unchanged.

All three API functions use 512 MB. Shared regional concurrency remains 10 by decision. Monitor Lambda Throttles, ConcurrentExecutions and Duration alongside gateway 429s, latency, RDS connections and freeable memory. Increasing accepted traffic and function memory can affect usage costs.

The test branch retries transient reads twice with jitter, cancels obsolete polling and combines contiguous sales comparison periods using the Pacific business day. Run node --test frontend/scripts/api-fetch.test.mjs from the repository root.

Public catalog version checks sent 6, 15 and 30 requests over three seconds per group. All 51 succeeded without client retries. This does not establish sustained employee capacity. Repeat with signed-in staff and a realistic customer mix at each group size. Check queue freshness, report comparisons, errors, and the metrics above before increasing limits further.

To roll back independently, revert the client commit on the test branch, restore the API defaults to 2 and 2 and remove the queue override, remove MaxAge and ExposeHeaders while retaining other CORS settings, or restore each function to 256 MB. Reverting Git alone leaves AWS settings unchanged.
