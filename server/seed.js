import dotenv from "dotenv";
import { createSeedData, dataStoreInfo, writeDb } from "./db.js";

dotenv.config({ quiet: true });

const data = await createSeedData();
await writeDb(data);

const store = dataStoreInfo();
console.log(`Seeded StudentCart data in ${store.mode}${store.path ? ` at ${store.path}` : ""}`);
