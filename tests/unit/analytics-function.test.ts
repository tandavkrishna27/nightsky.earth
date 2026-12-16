import test from "node:test";
import assert from "node:assert/strict";
import analytics from "../../netlify/functions/analytics";

const base = "https://nightsky.earth";
const oldEnv = {
  password: process.env.NIGHTSKY_ANALYTICS_PASSWORD,
  session: process.env.NIGHTSKY_ANALYTICS_SESSION_KEY,
  token: process.env.NIGHTSKY_ANALYTICS_READ_TOKEN,
  url: process.env.NIGHTSKY_ANALYTICS_SUMMARY_URL,
};
function configure() {
  process.env.NIGHTSKY_ANALYTICS_PASSWORD = "local-test-password-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_SESSION_KEY = "local-test-session-key-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_READ_TOKEN = "local-test-machine-token-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_SUMMARY_URL = "https://mcp.nightsky.earth/internal/analytics/v1";
}
function restore() {
  for (const [key,value] of Object.entries({NIGHTSKY_ANALYTICS_PASSWORD:oldEnv.password,NIGHTSKY_ANALYTICS_SESSION_KEY:oldEnv.session,NIGHTSKY_ANALYTICS_READ_TOKEN:oldEnv.token,NIGHTSKY_ANALYTICS_SUMMARY_URL:oldEnv.url})) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
}
async function csrfFixture() {
  const page = await analytics(new Request(base+"/analytics/"));
  const html = await page.text();
  const token = /name="csrf" value="([^"]+)"/.exec(html)?.[1];
  const cookie = page.headers.get("set-cookie")?.split(";")[0];
  assert.ok(token);
  assert.ok(cookie);
  assert.match(page.headers.get("set-cookie")!,/HttpOnly; Secure; SameSite=Strict/);
  return {token,cookie};
}
test("dashboard requires a session and never places the password in HTML", async () => {
  configure();
  try {
    const page = await analytics(new Request(base+"/analytics/"));
    const html = await page.text();
    assert.equal(page.status,200);
    assert.match(html,/type="password"/);
    assert.doesNotMatch(html,/local-test-password/);
    assert.equal((await analytics(new Request(base+"/analytics/data"))).status,401);
    assert.equal((await analytics(new Request(base+"/analytics/login",{method:"POST",headers:{Origin:"https://evil.example"},body:new URLSearchParams({password:process.env.NIGHTSKY_ANALYTICS_PASSWORD!})}))).status,403);
  } finally { restore(); }
});
test("signed form token blocks forged and cross-site login posts", async () => {
  configure();
  try {
    const {token,cookie} = await csrfFixture();
    const routedUrl = "https://nightskyearth.netlify.app/analytics/login";
    const wrong = await analytics(new Request(routedUrl,{method:"POST",headers:{Cookie:cookie},body:new URLSearchParams({password:"wrong",csrf:token})}));
    assert.equal(wrong.status,401);
    const missingCookie = await analytics(new Request(routedUrl,{method:"POST",body:new URLSearchParams({password:process.env.NIGHTSKY_ANALYTICS_PASSWORD!,csrf:token})}));
    assert.equal(missingCookie.status,403);
    const forged = await analytics(new Request(routedUrl,{method:"POST",headers:{Cookie:cookie},body:new URLSearchParams({password:process.env.NIGHTSKY_ANALYTICS_PASSWORD!,csrf:"forged"})}));
    assert.equal(forged.status,403);
  } finally { restore(); }
});
test("login, summary proxy, and logout enforce independent boundaries", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  try {
    const {token, cookie:csrfCookie} = await csrfFixture();
    const wrong = await analytics(new Request(base+"/analytics/login",{method:"POST",headers:{Cookie:csrfCookie},body:new URLSearchParams({password:"wrong",csrf:token})}));
    assert.equal(wrong.status,401);
    const login = await analytics(new Request(base+"/analytics/login",{method:"POST",headers:{Cookie:csrfCookie},body:new URLSearchParams({password:process.env.NIGHTSKY_ANALYTICS_PASSWORD!,csrf:token})}));
    assert.equal(login.status,303);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    assert.match(login.headers.get("set-cookie")!,/HttpOnly; Secure; SameSite=Strict/);
    globalThis.fetch = async (_input,init) => {
      assert.equal((init?.headers as Record<string,string>).Authorization,"Bearer "+process.env.NIGHTSKY_ANALYTICS_READ_TOKEN);
      return new Response(JSON.stringify({version:1,trackingSince:"2026-10-22T00:00:00Z",updatedAt:"2026-10-22T01:00:00Z",toolCalls:2,plans:1,errors:0,tools:{plan_observing_session:1,resolve_place:1},unexpected:"discard me"}),{status:200});
    };
    const data = await analytics(new Request(base+"/analytics/data",{headers:{Cookie:cookie}}));
    assert.equal(data.status,200);
    const body = await data.json();
    assert.equal(body.toolCalls,2);
    assert.equal(body.unexpected,undefined);
    assert.equal(data.headers.get("cache-control"),"no-store, max-age=0");
    const logout = await analytics(new Request(base+"/analytics/logout",{method:"POST",headers:{Cookie:cookie}}));
    assert.equal(logout.status,303);
    assert.match(logout.headers.get("set-cookie")!,/Max-Age=0/);
  } finally { globalThis.fetch=originalFetch; restore(); }
});
test("missing configuration and malformed upstream fail closed", async () => {
  restore();
  assert.equal((await analytics(new Request(base+"/analytics/"))).status,503);
  configure();
  const originalFetch = globalThis.fetch;
  try {
    const {token, cookie:csrfCookie} = await csrfFixture();
    const login = await analytics(new Request(base+"/analytics/login",{method:"POST",headers:{Cookie:csrfCookie},body:new URLSearchParams({password:process.env.NIGHTSKY_ANALYTICS_PASSWORD!,csrf:token})}));
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    assert.equal((await analytics(new Request(base+"/analytics/data",{headers:{Cookie:cookie.slice(0,-1)+"X"}}))).status,401);
    globalThis.fetch = async () => new Response(JSON.stringify({error:"unauthorized"}),{status:401});
    const rejected = await analytics(new Request(base+"/analytics/data",{headers:{Cookie:cookie}}));
    assert.equal(rejected.status,503);
    assert.equal((await rejected.json()).reason,"server-auth");
    globalThis.fetch = async () => new Response(JSON.stringify({error:"unavailable"}),{status:503});
    const unavailable = await analytics(new Request(base+"/analytics/data",{headers:{Cookie:cookie}}));
    assert.equal((await unavailable.json()).reason,"server-unavailable");
    globalThis.fetch = async () => new Response(JSON.stringify({toolCalls:4,plans:2,errors:0,tools:{},trackingSince:"bad",updatedAt:"bad"}),{status:200});
    assert.equal((await analytics(new Request(base+"/analytics/data",{headers:{Cookie:cookie}}))).status,503);
    globalThis.fetch = async () => new Response("x".repeat(70_000),{status:200});
    assert.equal((await analytics(new Request(base+"/analytics/data",{headers:{Cookie:cookie}}))).status,503);
  } finally { globalThis.fetch=originalFetch; restore(); }
});
