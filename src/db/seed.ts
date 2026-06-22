import "dotenv/config";
import pool from "./pool.js";

const result = await pool.query(
  `INSERT INTO workspaces (name) VALUES ('Default') ON CONFLICT DO NOTHING RETURNING id, name`
);

if (result.rows.length > 0) {
  console.log("Seeded workspace:", result.rows[0]);
} else {
  console.log("Default workspace already exists.");
}

await pool.end();
