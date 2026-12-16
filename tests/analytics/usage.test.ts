import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UsageCollector, newUsageSummary } from "../../server/analytics/usage";
import { createNightSkyPluginApp } from "../../server/plugin";
import { createServer } from "node:http";
import { once } from "node:events";
import type { McpDiagnosticEvent } from "../../server/mcp/requestDiagnostics";

test("analytics counts only known completed tool calls and survives reopen", async () => {
  const dir = await mkdtemp(join(tmpdir(), "nightsky-analytics-"));
  try {
    const path = join(dir, "usage.json");
    await writeFile(path, JSON.stringify(newUsageSummary(new Date("2026-10-22T00:00:00Z"))));
    const collector = await UsageCollector.open(path);
    assert.ok(collector);
    const event: McpDiagnosticEvent = { requestId:"private-id", method:"tools/call", tool:"plan_observing_session", resource:"none", kind:"completion", status:200, elapsedMs:10, reason:"completed" };
    collector.record(event);
    collector.record({...event, method:"tools/list", tool:"unknown"});
    collector.record({...event, tool:"unknown"});
    collector.record({...event, status:500, reason:"handler-failure", tool:"resolve_place"});
    await collector.close();
    assert.equal(collector.durableSummary()?.toolCalls,2);
    const reopened = await UsageCollector.open(path);
    assert.ok(reopened);
    assert.equal(reopened.summary()?.toolCalls, 2);
    assert.equal(reopened.summary()?.plans, 1);
    assert.equal(reopened.summary()?.errors, 1);
    assert.deepEqual(reopened.summary()?.tools, {plan_observing_session:1,resolve_place:1});
    assert.equal((await readFile(path,"utf8")).includes("private-id"), false);
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test("invalid state never resets or overwrites existing bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "nightsky-analytics-"));
  try {
    const path = join(dir,"usage.json");
    await writeFile(path,"corrupt checkpoint");
    assert.equal(await UsageCollector.open(path),undefined);
    assert.equal(await readFile(path,"utf8"),"corrupt checkpoint");
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test("summary route requires an independent machine token and does not reserve providers", async t => {
  const dir = await mkdtemp(join(tmpdir(), "nightsky-analytics-"));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const path = join(dir,"usage.json");
  await writeFile(path,JSON.stringify(newUsageSummary()));
  const collector = await UsageCollector.open(path);
  assert.ok(collector);
  const app = createNightSkyPluginApp({usageCollector:collector,usageReadToken:"local-test-machine-token-of-sufficient-length",log:()=>{}});
  const server = createServer(app).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(() => new Promise<void>(resolve=>server.close(()=>resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/internal/analytics/v1`;
  assert.equal((await fetch(url)).status,401);
  assert.equal((await fetch(url,{headers:{Authorization:"Bearer wrong"}})).status,401);
  const accepted = await fetch(url,{headers:{Authorization:"Bearer local-test-machine-token-of-sufficient-length"}});
  assert.equal(accepted.status,200);
  assert.equal(accepted.headers.get("cache-control"),"no-store");
  assert.equal((await accepted.json()).toolCalls,0);
});
