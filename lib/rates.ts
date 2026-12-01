import { db } from "./db.ts";
import type { ExchangeRateRow } from "./types.ts";

export function listRates(): ExchangeRateRow[] {
  return db
    .prepare("SELECT currency,rate_to_cny,source,updated_at FROM exchange_rates ORDER BY currency")
    .all() as unknown as ExchangeRateRow[];
}

export async function refreshRates(force = false): Promise<boolean> {
  const latest = db
    .prepare("SELECT MAX(updated_at) AS updated_at FROM exchange_rates WHERE source='Frankfurter'")
    .get() as { updated_at: string | null };

  if (!force && latest.updated_at && Date.now() - Date.parse(latest.updated_at) < 72_000_000) {
    return false;
  }

  const response = await fetch("https://api.frankfurter.dev/v2/rates?base=CNY", {
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("暂时无法更新汇率");
  }

  const payload = (await response.json()) as Array<{ quote: string; rate: number }>;
  const upsert = db.prepare(
    `INSERT INTO exchange_rates (currency,rate_to_cny,source,updated_at)
    VALUES (?,?,?,?) ON CONFLICT(currency) DO UPDATE SET rate_to_cny=excluded.rate_to_cny,source=excluded.source,updated_at=excluded.updated_at`,
  );
  const now = new Date().toISOString();
  upsert.run("CNY", 1, "Frankfurter", now);
  for (const row of payload) {
    if (row.rate > 0) {
      upsert.run(row.quote, 1 / row.rate, "Frankfurter", now);
    }
  }
  return true;
}
