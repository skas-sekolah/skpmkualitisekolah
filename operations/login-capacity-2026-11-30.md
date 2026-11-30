# SK@S login: publication and capacity assessment

Date: 30 November 2026. Target: 1,000 accounts with up to 300 people signing in concurrently.

## Published compatibility fix

PR #59 removes the browser dependency on `AbortSignal.timeout` from `requestJSON`. A browser without this API previously displayed a connection error before calling fetch. The production Pages workflow for commit `7fee5023b89d2a04cc3af191bf6d53579f3ef037` succeeded.

## Startup improvement

On GitHub Pages, an empty local online-session store now returns the same anonymous session state locally. Actual credential submission and restoration of existing tokens still contact the server. This removes one avoidable request per fresh visitor. It is not offline sign-in, and does not bypass credential validation.

The automated regression creates 300 independent empty session stores, opens the login flow concurrently and verifies zero server requests. This is a local transport simulation, not a live password-login capacity test or a device rendering benchmark.

Auth provider HTTP 429 and 5xx errors are now reported as traffic limits and service outages rather than incorrect credentials.

## Production observations before the startup improvement

The project reports the Free plan and ACTIVE_HEALTHY status. Existing production logs over the tool's default trailing 24-hour window, for POST requests to `standard4-api`, show:

| Status | Requests | Mean execution | p95 execution | Maximum |
| --- | ---: | ---: | ---: | ---: |
| 200 | 1,130 | 930.3 ms | 4,360.8 ms | 18,386 ms |
| 401 | 26 | 1,584 ms | 3,992.2 ms | 5,430 ms |
| 429 | 5 | 572.8 ms | 1,181.6 ms | 1,295 ms |
| 400 | 2 | 91.5 ms | 99.2 ms | 100 ms |

These logs combine multiple application operations. They do not identify password login separately, exclude device/network/rendering time, and do not measure 300 concurrent users. They cannot certify the launch target.

## Launch blockers requiring a representative load test

1. The original application applied a shared limit of 300 requests per IP per 600 seconds to all traffic. Verified school users now have separate 300-request budgets keyed by their verified Auth identity. Anonymous, invalid-token and public login requests retain the IP limit; the per-account login limit remains 15 attempts per 600 seconds. A policy simulation covers 1,000 identities in groups of up to 300. This is not a full Auth-provider load test; a shared-network credential-login burst still needs testing against provider limits.
2. `s4_open_session` locks and rewrites the school JSON row for every login. Concurrent logins to the same school serialize on this row. The largest current school row serializes to approximately 530 KB. A normalized session design needs lifecycle/revocation tests before replacement.
3. The server obtains each account's auth email, calls the Auth token endpoint, then opens an application session. Provider token/IP limits need to be inspected in the actual project configuration. Provider defaults documented at https://supabase.com/docs/guides/auth/rate-limits are not proof of this project's configured values.
4. Free-plan compute and Auth capacity have not been validated for this workload. A paid plan also requires measurement; changing plan alone is not a capacity certificate.

## Required launch gate

Use an isolated environment with 1,000 synthetic accounts and realistic school data sizes. Test both many schools and a same-school/shared-network burst. Run 1,000 full login/dashboard/logout iterations with 300 concurrent virtual users using the provided k6 script. Initial acceptance targets: >99% successful logins, login p95 <3 seconds, dashboard p95 <5 seconds, and <1% failed HTTP requests. Adjust targets explicitly if product requirements differ.

Record Auth throttling, database row-lock waits, CPU/memory, connection use, response sizes and end-to-end latency. Repeat after any session-storage or rate-policy change. Do not claim readiness until the full-flow test passes.

The load-test script rejects the production project and requires test school codes; it has not been executed against a staging environment. No plan purchase, account reset, role grant or school data change was made. The verified-member budget changes the scope of authenticated request counting while preserving the 300-request limit; public/IP and per-account login limits remain enforced.
