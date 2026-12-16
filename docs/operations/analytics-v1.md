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

The GitHub Actions configuration, runtime guard and production composer now
support an opt-in `NIGHTSKY_ANALYTICS_ADMIT=yes` with a separate protected
`NIGHTSKY_ANALYTICS_READ_TOKEN`. With the switch absent, deployments keep
collection off. The production nginx template already proxies all paths to
the MCP service and needs no new location.

The reviewed image includes `ops/hetzner/initialize-analytics-state.mjs`.
After deploying the image with analytics off, an operator can run it once
inside the production container as UID 10001. It refuses an unexpected
directory and will not overwrite an existing file. Inspect its owner, mode,
schema and zero counts before turning on admission. The separate
`nightsky-configure` host helper must also be installed at the reviewed hash
before any production configuration with the new fields is submitted.

Publish the privacy wording before collection starts, then verify direct
endpoint authentication, no provider or quota side effects, and the website
proxy in a Netlify preview. This branch has not been deployed and is not a
completed analytics release.
