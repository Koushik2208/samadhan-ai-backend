import { readFile } from "fs/promises";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import "dotenv/config";
import pool from "./pool.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const sql = await readFile(resolve(__dirname, "../../sql/schema.sql"), "utf8");

await pool.query(sql);
console.log("Schema applied successfully.");
await pool.end();
