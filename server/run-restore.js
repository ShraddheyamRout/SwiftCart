import fs from "node:fs/promises";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import dotenv from "dotenv";
import { runBackup } from "./backups.js";
import { writeDb } from "./db.js";

dotenv.config({ quiet: true });

const gunzipAsync = promisify(gunzip);
const backupPath = process.argv[2];
const confirmed = process.argv.includes("--confirm");

if (!backupPath) {
  throw new Error("Backup file path is required. Example: npm run restore:backup -- server/backups/studentcart-backup-file.json.gz --confirm");
}

if (!confirmed) {
  throw new Error("Restore refused. Add --confirm after the backup path to overwrite the active data store.");
}

const compressed = await fs.readFile(backupPath);
const raw = await gunzipAsync(compressed);
const payload = JSON.parse(raw.toString("utf8"));
const data = payload.data || payload;

if (!data || !Array.isArray(data.users) || !Array.isArray(data.products) || !Array.isArray(data.orders)) {
  throw new Error("Backup file does not look like a valid StudentCart backup.");
}

const safetyBackup = await runBackup("pre-restore");
await writeDb(data);

console.log(`Created safety backup before restore: ${safetyBackup.filePath}`);
console.log(`Restored data from: ${backupPath}`);
