import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { todayInShanghai } from "./cycles.ts";
import {
  dataDir,
  isBuildPhase,
  materializeAutomaticRenewals,
  materializeReminderEvents,
  snapshotData,
  syncFlexibleCycles,
} from "./db.ts";
import { deliverDueReminderNotifications } from "./notifications.ts";
import { refreshRates } from "./rates.ts";

function runDailyAutomaticBackup() {
  if (isBuildPhase) return;
  const backupsDir = path.join(dataDir, "backups");
  mkdirSync(backupsDir, { recursive: true });
  const today = todayInShanghai();
  const targetFile = path.join(backupsDir, `automatic-${today}.json`);
  writeFileSync(targetFile, JSON.stringify(snapshotData(), null, 2));

  const automaticBackups = readdirSync(backupsDir)
    .filter((file) => file.startsWith("automatic-"))
    .sort()
    .reverse();
  const retentionDays = Math.max(
    1,
    Math.min(365, Number(process.env.BACKUP_RETENTION_DAYS) || 30),
  );
  for (const staleFile of automaticBackups.slice(retentionDays)) {
    unlinkSync(path.join(backupsDir, staleFile));
  }
}

export function startScheduler() {
  const globalForScheduler = globalThis as typeof globalThis & {
    renewalHubSchedulerStarted?: boolean;
  };
  if (globalForScheduler.renewalHubSchedulerStarted) return;
  globalForScheduler.renewalHubSchedulerStarted = true;

  const tick = async () => {
    try {
      syncFlexibleCycles();
      materializeAutomaticRenewals();
      materializeReminderEvents();
      await deliverDueReminderNotifications();
      runDailyAutomaticBackup();
      await refreshRates(false);
    } catch (error) {
      console.warn(
        "[Renewal Hub] background refresh skipped:",
        error instanceof Error ? error.message : error,
      );
    }
  };

  void tick();
  setInterval(tick, 900_000).unref();
}
