import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "nightsky_analytics_session";
const CSRF_COOKIE = "nightsky_analytics_csrf";
const SESSION_MS = 8 * 60 * 60 * 1000;
const MAX_UPSTREAM_BYTES = 64 * 1024;
const SECURITY_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

export const config = {
  path: ["/analytics", "/analytics/", "/analytics/data", "/analytics/login", "/analytics/logout"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

type Settings = { password?: string; sessionKey?: string; readToken?: string; summaryUrl?: string };
function settings(): Settings {
  return {
    password: process.env.NIGHTSKY_ANALYTICS_PASSWORD,
    sessionKey: process.env.NIGHTSKY_ANALYTICS_SESSION_KEY,
    readToken: process.env.NIGHTSKY_ANALYTICS_READ_TOKEN,
    summaryUrl: process.env.NIGHTSKY_ANALYTICS_SUMMARY_URL,
  };
}
function ready(value: Settings): value is Required<Settings> {
  return Boolean(value.password && value.password.length >= 20 && value.sessionKey && value.sessionKey.length >= 32 && value.readToken && value.readToken.length >= 32 && value.summaryUrl?.startsWith("https://"));
}
function reply(body: string, status = 200, extra: Record<string, string> = {}, contentType = "text/html; charset=utf-8") {
  return new Response(body, { status, headers: { ...SECURITY_HEADERS, "Content-Type": contentType, ...extra } });
}
function equal(a: string, b: string) {
  const left = createHmac("sha256", "nightsky-analytics-compare").update(a).digest();
  const right = createHmac("sha256", "nightsky-analytics-compare").update(b).digest();
  return timingSafeEqual(left, right);
}
function signature(payload: string, key: string) { return createHmac("sha256", key).update(payload).digest("base64url"); }
function sessionCookie(key: string, now: number) {
  const payload = `${now + SESSION_MS}.${randomBytes(12).toString("base64url")}`;
  return `${COOKIE}=${payload}.${signature(payload, key)}; Path=/analytics; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_MS / 1000}`;
}
function hasSession(request: Request, key: string, now: number) {
  const raw = request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!raw || raw.length > 200) return false;
  const match = /^(\d{13})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{43})$/.exec(raw);
  if (!match) return false;
  const expiry = Number(match[1]);
  if (!Number.isSafeInteger(expiry) || expiry <= now || expiry > now + SESSION_MS) return false;
  return equal(signature(`${match[1]}.${match[2]}`, key), match[3]);
}
function csrfToken(key: string, now: number) {
  const payload = `${now + SESSION_MS}.${randomBytes(12).toString("base64url")}`;
  return `${payload}.${signature(payload, key)}`;
}
function csrfCookie(token: string) {
  return `${CSRF_COOKIE}=${token}; Path=/analytics; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_MS / 1000}`;
}
function hasCsrf(request: Request, token: string, key: string, now: number) {
  const raw = request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith(`${CSRF_COOKIE}=`))?.slice(CSRF_COOKIE.length + 1);
  if (!raw || raw.length > 200 || !equal(raw, token)) return false;
  const match = /^(\d{13})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{43})$/.exec(raw);
  if (!match) return false;
  const expiry = Number(match[1]);
  if (!Number.isSafeInteger(expiry) || expiry <= now || expiry > now + SESSION_MS) return false;
  return equal(signature(`${match[1]}.${match[2]}`, key), match[3]);
}
function shell(inner: string, showSignOut = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>NightSky analytics</title><style>
  :root{color-scheme:dark;font-family:Inter,system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at 20% 5%,#223650,#090f19 55%);color:#f5f4ec}main{max-width:900px;margin:auto;padding:clamp(24px,6vw,64px)}header{display:flex;align-items:center;justify-content:space-between;gap:16px}a{color:#d9bc7e}.eyebrow{color:#c4ad7e;letter-spacing:.16em;text-transform:uppercase;font-size:.7rem}h1{font-family:Georgia,serif;font-weight:400;font-size:clamp(2rem,5vw,3.6rem);margin:.4em 0}.muted{color:#bac4d2;line-height:1.55}.card{background:#111c2c;border:1px solid #4a5570;border-radius:18px;padding:24px;margin-top:22px}label{display:block;margin-bottom:10px}input{width:100%;padding:14px;border-radius:9px;border:1px solid #8b95a7;background:#080f19;color:white;font-size:1rem}button{background:#c9ae79;color:#101722;border:0;border-radius:9px;padding:13px 20px;font-weight:700;cursor:pointer;margin-top:14px}button:focus-visible,input:focus-visible{outline:3px solid #e7d29e;outline-offset:3px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px}.metric{font-size:2rem;display:block;margin-top:10px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px;border-bottom:1px solid #39465a}form.inline button{margin:0;background:transparent;color:#d9bc7e;border:1px solid #83765b}</style></head><body><main><header><span class="eyebrow">NIGHTSKY.EARTH · PRIVATE</span>${showSignOut ? '<form class="inline" action="/analytics/logout" method="post"><button type="submit">Sign out</button></form>' : ''}</header>${inner}</main></body></html>`;
}
const login = (token: string, message = "") => shell(`<h1>Plugin analytics</h1><p class="muted">Enter your private dashboard password.</p><section class="card"><form action="/analytics/login" method="post"><input type="hidden" name="csrf" value="${token}"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"><button type="submit">Open dashboard</button></form>${message ? `<p role="alert">${message}</p>` : ""}</section>`);
const dashboard = shell(`<h1>Plugin analytics</h1><p class="muted">Recorded NightSky tool activity. Counts are calls, not people or installs. Data begins when collection is enabled.</p><div id="status" class="card" role="status">Loading summary…</div><div id="metrics" class="grid"></div><section class="card"><h2>Tools</h2><table><thead><tr><th>Tool</th><th>Recorded calls</th></tr></thead><tbody id="tools"></tbody></table></section><script>
  const status=document.getElementById('status'), metrics=document.getElementById('metrics'), tools=document.getElementById('tools');
  fetch('/analytics/data',{credentials:'same-origin',cache:'no-store'}).then(async response=>{if(response.status===401){location.href='/analytics/';return}const result=await response.json();if(!response.ok)throw Error(result.reason||'unknown');return result}).then(data=>{if(!data)return;status.textContent='Tracking since '+data.trackingSince+' · Updated '+data.updatedAt+' · Recorded totals are best effort and may lag after a restart.';for(const [label,value] of [['Tool calls',data.toolCalls],['Completed plan calls',data.plans],['Handler errors',data.errors]]){const card=document.createElement('div');card.className='card';const title=document.createElement('span');title.textContent=label;const number=document.createElement('strong');number.className='metric';number.textContent=String(value);card.append(title,number);metrics.append(card)}for(const [name,count] of Object.entries(data.tools||{})){const row=document.createElement('tr');for(const text of [name,String(count)]){const cell=document.createElement('td');cell.textContent=text;row.append(cell)}tools.append(row)}}).catch(error=>{const reason=error instanceof Error ? error.message : 'unknown';const messages={'server-auth':'The server rejected the analytics read token.','server-unavailable':'The server analytics summary is unavailable.','invalid-summary':'The server returned an invalid analytics summary.','connection':'The website could not reach the server.','unknown':'Analytics data is unavailable right now.'};status.textContent=(messages[reason]||messages.unknown)+' The plugin remains available.'});
  </script>`, true);

export default async function analytics(request: Request): Promise<Response> {
  const value = settings();
  if (!ready(value)) return reply("Analytics is not configured.", 503, {}, "text/plain; charset=utf-8");
  const url = new URL(request.url);
  const path = url.pathname;
  const now = Date.now();
  if (path === "/analytics/login" && request.method === "POST") {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded" || Number(request.headers.get("content-length") || 0) > 1024) return reply("Forbidden.", 403);
    let candidate = "";
    let submittedCsrf = "";
    try {
      const form = new URLSearchParams(await readBounded(request, 1024));
      if (form.getAll("password").length !== 1 || form.getAll("csrf").length !== 1 || !hasCsrf(request, form.get("csrf") ?? "", value.sessionKey, now)) return reply("Forbidden.", 403);
      candidate = form.get("password") ?? "";
      submittedCsrf = form.get("csrf") ?? "";
    } catch { return reply("Invalid request.", 400); }
    if (candidate.length > 256 || !equal(candidate, value.password)) return reply(login(submittedCsrf, "Incorrect password."), 401);
    return reply("", 303, { Location: "/analytics/", "Set-Cookie": sessionCookie(value.sessionKey, now) });
  }
  if (path === "/analytics/logout" && request.method === "POST") {
    if (!hasSession(request, value.sessionKey, now)) return reply("Forbidden.", 403);
    return reply("", 303, { Location: "/analytics/", "Set-Cookie": `${COOKIE}=; Path=/analytics; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  }
  if (path === "/analytics/data" && request.method === "GET") {
    if (!hasSession(request, value.sessionKey, now)) return reply('{"error":"unauthorized"}', 401, {}, "application/json");
    try {
      const upstream = await fetch(value.summaryUrl, { headers: { Authorization: `Bearer ${value.readToken}` }, signal: AbortSignal.timeout(5000), cache: "no-store" });
      if (upstream.status === 401 || upstream.status === 403) return reply(JSON.stringify({error:"unavailable",reason:"server-auth"}), 503, {}, "application/json; charset=utf-8");
      if (!upstream.ok) return reply(JSON.stringify({error:"unavailable",reason:"server-unavailable"}), 503, {}, "application/json; charset=utf-8");
      if (Number(upstream.headers.get("content-length") || 0) > MAX_UPSTREAM_BYTES) throw Error("invalid-summary");
      const body = await readBounded(upstream, MAX_UPSTREAM_BYTES);
      const parsed = JSON.parse(body);
      if (!validSummary(parsed)) throw Error("invalid-summary");
      return reply(JSON.stringify({trackingSince:parsed.trackingSince,updatedAt:parsed.updatedAt,toolCalls:parsed.toolCalls,plans:parsed.plans,errors:parsed.errors,tools:parsed.tools}), 200, {}, "application/json; charset=utf-8");
    } catch (error) { const reason = error instanceof Error && error.message === "invalid-summary" ? "invalid-summary" : "connection"; return reply(JSON.stringify({error:"unavailable",reason}), 503, {}, "application/json; charset=utf-8"); }
  }
  if ((path === "/analytics" || path === "/analytics/") && request.method === "GET") {
    if (hasSession(request, value.sessionKey, now)) return reply(dashboard);
    const token = csrfToken(value.sessionKey, now);
    return reply(login(token), 200, { "Set-Cookie": csrfCookie(token) });
  }
  return reply("Not found.", 404, {}, "text/plain; charset=utf-8");
}
async function readBounded(source: Request | Response, maximum: number) {
  if (!source.body) throw Error("empty body");
  const reader = source.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.byteLength;
    if (size > maximum) { await reader.cancel(); throw Error("summary too large"); }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", {fatal:true}).decode(bytes);
}
function validSummary(data: unknown): data is {trackingSince:string;updatedAt:string;toolCalls:number;plans:number;errors:number;tools:Record<string,number>} {
  if (!data || typeof data !== "object") return false;
  const value = data as Record<string,unknown>;
  if (![value.trackingSince,value.updatedAt].every(s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s) && !Number.isNaN(Date.parse(s)))) return false;
  if (![value.toolCalls,value.plans,value.errors].every(n => Number.isSafeInteger(n) && Number(n) >= 0)) return false;
  if (!value.tools || typeof value.tools !== "object" || Array.isArray(value.tools) || Object.keys(value.tools).length > 40) return false;
  return Object.entries(value.tools as object).every(([name,count]) => /^[a-z_]{1,80}$/.test(name) && Number.isSafeInteger(count) && Number(count) >= 0);
}
