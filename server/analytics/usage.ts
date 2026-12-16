import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import type { Express } from "express";
import type { McpDiagnosticEvent } from "../mcp/requestDiagnostics";

export interface UsageSummary {
  version: 1;
  trackingSince: string;
  updatedAt: string;
  toolCalls: number;
  plans: number;
  errors: number;
  tools: Record<string, number>;
}
const MAX_BYTES = 64 * 1024;
function valid(value: unknown): value is UsageSummary {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (row.version !== 1 || ![row.trackingSince, row.updatedAt].every(s => typeof s === "string" && !Number.isNaN(Date.parse(s as string)))) return false;
  if (![row.toolCalls,row.plans,row.errors].every(n => Number.isSafeInteger(n) && Number(n) >= 0)) return false;
  if (!row.tools || typeof row.tools !== "object" || Array.isArray(row.tools) || Object.keys(row.tools).length > 40) return false;
  return Object.entries(row.tools).every(([name,count]) => /^[a-z_]{1,80}$/.test(name) && Number.isSafeInteger(count) && Number(count) >= 0);
}
export function newUsageSummary(now = new Date()): UsageSummary {
  return { version: 1, trackingSince: now.toISOString(), updatedAt: now.toISOString(), toolCalls: 0, plans: 0, errors: 0, tools: {} };
}
export class UsageCollector {
  private serial = Promise.resolve();
  private active = true;
  private pending = 0;
  private persisted: UsageSummary;
  private constructor(private readonly path: string, private state: UsageSummary) { this.persisted = structuredClone(state); }
  static async open(path: string): Promise<UsageCollector | undefined> {
    try {
      const body = await readFile(path);
      if (body.length > MAX_BYTES) return undefined;
      const parsed: unknown = JSON.parse(body.toString("utf8"));
      return valid(parsed) ? new UsageCollector(path, parsed) : undefined;
    } catch { return undefined; }
  }
  summary(): UsageSummary | undefined { return this.active ? structuredClone(this.state) : undefined; }
  durableSummary(): UsageSummary | undefined { return this.active ? structuredClone(this.persisted) : undefined; }
  record(event: McpDiagnosticEvent): void {
    if (!this.active || event.kind !== "completion" || event.method !== "tools/call" || event.tool === "unknown") return;
    this.state.toolCalls++;
    this.state.tools[event.tool] = (this.state.tools[event.tool] ?? 0) + 1;
    if (event.tool === "plan_observing_session" && event.status < 400 && event.reason === "completed") this.state.plans++;
    if (event.status >= 500 || event.reason === "handler-failure") this.state.errors++;
    this.state.updatedAt = new Date().toISOString();
    if (this.pending >= 1000) { this.active = false; return; }
    const snapshot = structuredClone(this.state);
    this.pending++;
    this.serial = this.serial.then(async () => {
      const temporary = `${this.path}.${randomBytes(8).toString("hex")}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(snapshot), { mode: 0o600, flag: "wx" });
        await rename(temporary, this.path);
        this.persisted = snapshot;
      } catch (error) {
        await rm(temporary,{force:true}).catch(()=>undefined);
        throw error;
      }
    }).catch(() => { this.active = false; }).finally(() => { this.pending--; });
  }
  async close() { await this.serial; }
}
function tokenMatches(given: string, expected: string) {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a,b);
}
export function mountUsageRoute(app: Express, collector: UsageCollector | undefined, token: string | undefined) {
  app.get("/internal/analytics/v1", (req,res) => {
    res.set("Cache-Control", "no-store").set("X-Content-Type-Options", "nosniff");
    if (!collector || !token || token.length < 32) return res.status(503).json({error:"unavailable"});
    const authorization = req.header("authorization") ?? "";
    if (!authorization.startsWith("Bearer ") || !tokenMatches(authorization.slice(7),token)) return res.status(401).json({error:"unauthorized"});
    const summary = collector.durableSummary();
    return summary ? res.json(summary) : res.status(503).json({error:"unavailable"});
  });
}
