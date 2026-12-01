import { requireUser } from "@/lib/auth";
import { db, withTransaction } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import type { SortMode, SortModes } from "@/lib/types";

export const runtime = "nodejs";

const SORT_MODES: readonly SortMode[] = ["manual", "automatic"];
const DEFAULT_SORT_MODES: SortModes = {
  items: "manual",
  accounts: "manual",
  payments: "manual",
};

function readSortModes(): SortModes {
  const rows = db
    .prepare(
      "SELECT key,value FROM settings WHERE key IN ('sort_mode_items','sort_mode_accounts','sort_mode_payments')",
    )
    .all() as Array<{ key: string; value: string }>;
  const result: SortModes = { ...DEFAULT_SORT_MODES };
  for (const row of rows) {
    const field = row.key.replace("sort_mode_", "") as keyof SortModes;
    if (field in result && SORT_MODES.includes(row.value as SortMode)) {
      result[field] = row.value as SortMode;
    }
  }
  return result;
}

export async function GET() {
  try {
    await requireUser();
    return ok({ sortModes: readSortModes() });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    await requireUser();
    const body = await readJson(request);
    const current = readSortModes();
    const next: SortModes = {
      items: SORT_MODES.includes(body.items as SortMode)
        ? (body.items as SortMode)
        : current.items,
      accounts: SORT_MODES.includes(body.accounts as SortMode)
        ? (body.accounts as SortMode)
        : current.accounts,
      payments: SORT_MODES.includes(body.payments as SortMode)
        ? (body.payments as SortMode)
        : current.payments,
    };

    const upsert = db.prepare(
      "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    );
    withTransaction(() => {
      upsert.run("sort_mode_items", next.items);
      upsert.run("sort_mode_accounts", next.accounts);
      upsert.run("sort_mode_payments", next.payments);
    });

    return ok({ sortModes: next });
  } catch (error) {
    return apiError(error);
  }
}
