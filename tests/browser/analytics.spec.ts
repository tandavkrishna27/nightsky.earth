import { test, expect } from "@playwright/test";
import analytics from "../../netlify/functions/analytics";

test("private analytics login fits a small mobile screen", async ({page}) => {
  process.env.NIGHTSKY_ANALYTICS_PASSWORD = "local-test-password-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_SESSION_KEY = "local-test-session-key-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_READ_TOKEN = "local-test-machine-token-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_SUMMARY_URL = "https://mcp.nightsky.earth/internal/analytics/v1";
  const response = await analytics(new Request("https://nightsky.earth/analytics/"));
  await page.setViewportSize({width:360,height:740});
  await page.setContent(await response.text());
  await expect(page.getByRole("heading",{name:"Plugin analytics"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Open dashboard"})).toBeVisible();
  await page.screenshot({path:"test-results/analytics-mobile.png",fullPage:true});
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test("authenticated dashboard renders bounded synthetic totals on desktop", async ({page}) => {
  process.env.NIGHTSKY_ANALYTICS_PASSWORD = "local-test-password-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_SESSION_KEY = "local-test-session-key-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_READ_TOKEN = "local-test-machine-token-of-sufficient-length";
  process.env.NIGHTSKY_ANALYTICS_SUMMARY_URL = "https://mcp.nightsky.earth/internal/analytics/v1";
  const loginPage = await analytics(new Request("https://nightsky.earth/analytics/"));
  const csrf = /name="csrf" value="([^"]+)"/.exec(await loginPage.text())?.[1];
  const csrfCookie = loginPage.headers.get("set-cookie")?.split(";")[0];
  expect(csrf).toBeTruthy();
  expect(csrfCookie).toBeTruthy();
  const login = await analytics(new Request("https://nightsky.earth/analytics/login",{method:"POST",headers:{Cookie:csrfCookie!},body:new URLSearchParams({password:process.env.NIGHTSKY_ANALYTICS_PASSWORD!,csrf:csrf!})}));
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  expect(cookie).toBeTruthy();
  const dashboard = await analytics(new Request("https://nightsky.earth/analytics/",{headers:{Cookie:cookie!}}));
  const html = await dashboard.text();
  await page.route("**/analytics/data",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({trackingSince:"2026-10-22T00:00:00Z",updatedAt:"2026-10-22T01:00:00Z",toolCalls:42,plans:7,errors:1,tools:{plan_observing_session:7,resolve_place:35}})}));
  await page.route("**/analytics/",route=>route.fulfill({status:200,contentType:"text/html",body:html}));
  await page.goto("/analytics/");
  await expect(page.getByText("42")).toBeVisible();
  await expect(page.getByText("Completed plan calls")).toBeVisible();
  await page.screenshot({path:"test-results/analytics-desktop.png",fullPage:true});
});
