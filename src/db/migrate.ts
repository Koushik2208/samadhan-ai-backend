import { readFile } from "fs/promises";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import "dotenv/config";
import pool from "./pool.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const sql = await readFile(resolve(__dirname, "../../sql/schema.sql"), "utf8");

// Schema uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS — safe to re-run.
// The ENUM is wrapped in DO $$ BEGIN...EXCEPTION WHEN duplicate_object THEN NULL END $$
// so it's also idempotent.
await pool.query(sql);

const tables = await pool.query<{ tablename: string }>(
  `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
);
const present = tables.rows.map((r) => r.tablename).join(", ");
console.log(`Schema applied (idempotent). Tables present: ${present}`);

await pool.end();
