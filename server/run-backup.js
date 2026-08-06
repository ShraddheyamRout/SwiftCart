import dotenv from "dotenv";
import { runBackup } from "./backups.js";

dotenv.config({ quiet: true });

const backup = await runBackup(process.argv[2] || "manual");
console.log(`Created backup: ${backup.filePath}`);
