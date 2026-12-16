# Protected analytics local prototype

`/analytics/` is served by one Netlify Function, outside the public React
bundle. It presents the password form and, after login, a minimal dashboard.
The function validates a signed eight-hour HttpOnly cookie before fetching a
read-only NightSky MCP summary. Browser code receives only allowlisted totals.

The local tests use synthetic credentials. Before any website deployment,
configure these production Functions-scoped Netlify secrets privately:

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
The Netlify function has a per-IP/domain rate limit. The login also checks
request origin. The data endpoint independently checks the signed session.

The first dashboard shows recorded calls, completed plan transport calls,
handler errors, and fixed tool-name totals. It does not report unique users,
installs, provider quota consumption, or website GA4 activity. It remains
unlisted in the public sitemap. The privacy draft now describes the optional
aggregate and private session cookie. Publish that wording before enabling
collection. Production deployment still requires the separate server rollout,
preview-domain authentication check, and a live check that Netlify's custom
function path shadows the SPA fallback.
