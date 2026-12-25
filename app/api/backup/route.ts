import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SQLInputValue } from "node:sqlite";
import { requireSessionUser } from "@/lib/auth";
import { backupTables, dataDir, db, snapshotData } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireSessionUser();
    return ok(snapshotData(), {
      headers: {
        "Content-Disposition": `attachment; filename="renewal-hub-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const payload = await readJson<{
      format?: string;
      data?: Record<string, Array<Record<string, SQLInputValue>>>;
    }>(request);

    if (payload.format !== "renewal-hub-backup" || !payload.data) {
      throw new Error("这不是有效的续期面板备份");
    }

    const backupsDir = path.join(dataDir, "backups");
    mkdirSync(backupsDir, { recursive: true });
    writeFileSync(
      path.join(backupsDir, `before-import-${Date.now()}.json`),
      JSON.stringify(snapshotData(), null, 2),
    );

    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec("PRAGMA foreign_keys=OFF");
      for (const table of [...backupTables].reverse()) {
        db.prepare(`DELETE FROM ${table}`).run();
      }
      for (const table of backupTables) {
        const rows = Array.isArray(payload.data[table]) ? payload.data[table] : [];
        const tableCols = (
          db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
        ).map((col) => col.name);
        for (const row of rows) {
          const cols = tableCols.filter((col) => Object.hasOwn(row, col));
          if (cols.length > 0) {
            db.prepare(
              `INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`,
            ).run(...cols.map((col) => row[col]));
          }
        }
      }
      db.exec("COMMIT");
      db.exec("PRAGMA foreign_keys=ON");
    } catch (error) {
      db.exec("ROLLBACK");
      db.exec("PRAGMA foreign_keys=ON");
      throw error;
    }

    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
