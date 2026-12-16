# NightSky analytics local prototype

This branch adds a small operational summary. It is **off by default** and has
not been deployed. The public MCP tools continue without analytics settings.

The collector counts known completed `tools/call` transport requests, completed
`plan_observing_session` transport requests, and handler or HTTP 5xx errors.
These are best-effort call counts, not users, installs, successful observing
plans, or provider API calls. It saves only fixed tool names and totals in a
separate JSON file; it never saves prompts, places, coordinates, or request IDs.

For a local test, create a private state file containing the version 1 shape
returned by `newUsageSummary()` in `server/analytics/usage.ts`, then set:

- `NIGHTSKY_ANALYTICS_STATE_PATH` to that file.
- `NIGHTSKY_ANALYTICS_READ_TOKEN` to a separate random machine token of at
  least 32 characters.

An invalid or absent file disables collection; it is never overwritten. The
read-only `/internal/analytics/v1` endpoint returns 503 if collection is off,
401 without the machine token, and a bounded summary otherwise. Reads make no
provider request and do not touch quota counters. The API returns only the last
persisted snapshot. The collector writes asynchronously and disables itself on
a write error or queue overflow. A crash can lose pending writes that were not
shown yet, so this prototype must not be described as an exact historical
usage record.

## Before release

The existing Hetzner GitHub Actions configuration, runtime guard, production
configuration composer, and nginx template have not been changed on this
branch. They must be reviewed and updated before this endpoint can be reached
from Netlify. Initialize the state file without overwriting existing data,
use a separate token, update privacy wording before collection starts, and
verify the direct endpoint denies unauthenticated access. Do not deploy this
prototype as a completed analytics release.
