import fs from "node:fs/promises";
import path from "node:path";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import dotenv from "dotenv";
import { dataStoreInfo, readDb } from "./db.js";
import { logger } from "./logger.js";

dotenv.config({ quiet: true });

const gzipAsync = promisify(gzip);
let lastBackup = null;
let backupTimer = null;

function backupDir() {
  return path.resolve(process.env.BACKUP_DIR || "server/backups");
}

function retentionDays() {
  return Math.max(1, Number(process.env.BACKUP_RETENTION_DAYS || 14));
}

function timestampForFile(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, "-");
}

async function cleanupOldBackups() {
  const dir = backupDir();
  const cutoff = Date.now() - retentionDays() * 24 * 60 * 60 * 1000;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json.gz"))
    .map(async (entry) => {
      const filePath = path.join(dir, entry.name);
      const stat = await fs.stat(filePath);
      if (stat.mtimeMs < cutoff) {
        await fs.rm(filePath, { force: true });
      }
    }));
}

export async function runBackup(reason = "manual") {
  await fs.mkdir(backupDir(), { recursive: true });
  const db = await readDb();
  const payload = {
    createdAt: new Date().toISOString(),
    reason,
    store: dataStoreInfo(),
    data: db
  };
  const bytes = await gzipAsync(Buffer.from(JSON.stringify(payload, null, 2)));
  const fileName = `studentcart-backup-${timestampForFile()}.json.gz`;
  const filePath = path.join(backupDir(), fileName);
  await fs.writeFile(filePath, bytes);
  await cleanupOldBackups();

  lastBackup = {
    filePath,
    fileName,
    sizeBytes: bytes.length,
    createdAt: payload.createdAt,
    reason
  };
  logger.info("backup_created", lastBackup);
  return lastBackup;
}

function nextRunDelayMs() {
  const [hourText, minuteText] = String(process.env.BACKUP_TIME_UTC || "02:00").split(":");
  const hour = Math.min(23, Math.max(0, Number(hourText || 2)));
  const minute = Math.min(59, Math.max(0, Number(minuteText || 0)));
  const now = new Date();
  const next = new Date(now);
  next.setUTCHours(hour, minute, 0, 0);
  if (next <= now) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.getTime() - now.getTime();
}

export function scheduleDailyBackups() {
  if (process.env.ENABLE_DAILY_BACKUPS !== "true" || backupTimer) return;
  const scheduleNext = () => {
    backupTimer = setTimeout(async () => {
      try {
        await runBackup("scheduled");
      } catch (error) {
        logger.error("backup_failed", { error: error.message });
      } finally {
        backupTimer = null;
        scheduleNext();
      }
    }, nextRunDelayMs());
    backupTimer.unref?.();
  };
  scheduleNext();
  logger.info("backup_scheduler_started", {
    timeUtc: process.env.BACKUP_TIME_UTC || "02:00",
    directory: backupDir(),
    retentionDays: retentionDays()
  });
}

export function backupStatus() {
  return {
    enabled: process.env.ENABLE_DAILY_BACKUPS === "true",
    directory: backupDir(),
    retentionDays: retentionDays(),
    timeUtc: process.env.BACKUP_TIME_UTC || "02:00",
    lastBackup
  };
}
