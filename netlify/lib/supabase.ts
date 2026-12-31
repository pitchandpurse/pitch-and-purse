// Minimal Supabase PostgREST client using the service-role key (server-side only).
// No npm dependency: uses global fetch (Node 18+).

export interface SbConfig {
  url: string;
  serviceKey: string;
}

export function readEnv(name: string): string | undefined {
  return (globalThis as any).Netlify?.env?.get?.(name) ?? process.env[name];
}

export class Supabase {
  constructor(private cfg: SbConfig) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      apikey: this.cfg.serviceKey,
      Authorization: `Bearer ${this.cfg.serviceKey}`,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  private async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<any> {
    const res = await fetch(`${this.cfg.url.replace(/\/$/, "")}/rest/v1/${path}`, {
      method,
      headers: this.headers(extra),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${method} ${path.split("?")[0]} failed: ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }

  select(table: string, query: string): Promise<any[]> {
    return this.req("GET", `${table}?${query}`);
  }

  async count(table: string, query: string): Promise<number> {
    const res = await fetch(`${this.cfg.url.replace(/\/$/, "")}/rest/v1/${table}?${query}`, {
      method: "HEAD",
      headers: this.headers({ Prefer: "count=exact" }),
    });
    if (!res.ok) throw new Error(`Supabase count ${table} failed: ${res.status}`);
    const range = res.headers.get("content-range") || "";
    const total = Number(range.split("/")[1]);
    return Number.isFinite(total) ? total : 0;
  }

  /** Upsert rows. onConflict is a comma-separated list of key columns. */
  async upsert(table: string, rows: unknown[], onConflict: string): Promise<number> {
    if (!rows.length) return 0;
    await this.req("POST", `${table}?on_conflict=${encodeURIComponent(onConflict)}`, rows, {
      Prefer: "resolution=merge-duplicates,return=minimal",
    });
    return rows.length;
  }

  /** Insert rows, ignoring duplicates. */
  async insertIgnore(table: string, rows: unknown[], onConflict: string): Promise<void> {
    if (!rows.length) return;
    await this.req("POST", `${table}?on_conflict=${encodeURIComponent(onConflict)}`, rows, {
      Prefer: "resolution=ignore-duplicates,return=minimal",
    });
  }

  async insert(table: string, row: unknown): Promise<void> {
    await this.req("POST", table, row, { Prefer: "return=minimal" });
  }

  async update(table: string, query: string, patch: unknown): Promise<void> {
    await this.req("PATCH", `${table}?${query}`, patch, { Prefer: "return=minimal" });
  }

  async deleteWhere(table: string, query: string): Promise<void> {
    if (!query) throw new Error("deleteWhere needs a filter");
    await this.req("DELETE", `${table}?${query}`, undefined, { Prefer: "return=minimal" });
  }

  rpc(fn: string, args: unknown): Promise<any> {
    return this.req("POST", `rpc/${fn}`, args);
  }
}
