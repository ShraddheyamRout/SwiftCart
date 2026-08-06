import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { dataStoreInfo, writeDb } from "./db.js";

dotenv.config({ quiet: true });

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required to migrate JSON data to PostgreSQL");
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const jsonPath = process.env.MIGRATION_SOURCE_FILE
  ? path.resolve(process.env.MIGRATION_SOURCE_FILE)
  : process.env.DATA_FILE
    ? path.resolve(process.env.DATA_FILE)
    : path.join(__dirname, "data", "db.json");

const raw = await fs.readFile(jsonPath, "utf8");
const data = JSON.parse(raw);
await writeDb(data);

console.log(`Migrated ${jsonPath} into ${dataStoreInfo().mode}`);
