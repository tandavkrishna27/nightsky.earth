# Protected analytics local prototype

`/analytics/` is served by one Netlify Function, outside the public React
bundle. It presents the password form and, after login, a minimal dashboard.
The function validates a signed eight-hour HttpOnly cookie before fetching a
read-only NightSky MCP summary. Browser code receives only allowlisted totals.

The local tests use synthetic credentials. The website function is deployed but
returns 503 until configured. Before activation, add these values privately in
Netlify's project environment variables:

- `NIGHTSKY_ANALYTICS_PASSWORD`: a new, random owner password of at least 20
  characters. Do not reuse a password shared in chat or store it in Git.
- `NIGHTSKY_ANALYTICS_SESSION_KEY`: a separate random 32-byte or longer secret.
- `NIGHTSKY_ANALYTICS_READ_TOKEN`: a separate machine token matching the MCP
  service token, also at least 32 characters.
- `NIGHTSKY_ANALYTICS_SUMMARY_URL`:
  `https://mcp.nightsky.earth/internal/analytics/v1` after the protected
  server endpoint and nginx route are deployed.

Without all settings, the function returns 503 and reveals no dashboard.
No password or token is included in website build variables (`VITE_*`).
On the current Netlify plan, the UI disables specific scope selection. Mark the
three credentials as **Contains secret values**, select **Different value for
each deploy context**, fill **Production** only, and leave Deploy Previews,
branch deploys, preview servers and local development blank. The summary URL
also belongs to Production only. All-scopes availability on this plan means
production build code can read these values; keep them out of client code and
limit production deploy access to reviewed code. Create a new production deploy
after adding the variables so the function receives them.
The Netlify function has a per-IP/domain rate limit. The login also checks
request origin. The data endpoint independently checks the signed session.

The first dashboard shows recorded calls, completed plan transport calls,
handler errors, and fixed tool-name totals. It does not report unique users,
installs, provider quota consumption, or website GA4 activity. It remains
unlisted in the public sitemap. The live privacy page describes the optional
aggregate and private session cookie. The server rollout, state file,
production-only credentials, new Netlify deploy and live authentication check
remain activation gates. The deployed function route returned 503 without
credentials; its direct default alias returned 404. Local tests exercised the
password, cookie, logout and data-proxy paths with synthetic credentials.
