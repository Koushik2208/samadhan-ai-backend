import { Router } from "express";
import { randomBytes } from "crypto";
import pool from "../db/pool.js";

const router = Router();

// Bootstrap — no API key required
router.post("/", async (req, res) => {
  const { name } = req.body as { name?: string };

  if (!name) {
    res.status(400).json({ error: "name is required" });
    return;
  }

  const wsResult = await pool.query(
    `INSERT INTO workspaces (name) VALUES ($1) RETURNING id, name, created_at`,
    [name]
  );
  const workspace = wsResult.rows[0] as { id: number; name: string; created_at: string };

  const key = randomBytes(32).toString("hex");
  await pool.query(
    `INSERT INTO api_keys (workspace_id, key) VALUES ($1, $2)`,
    [workspace.id, key]
  );

  res.status(201).json({ workspace, api_key: key });
});

export default router;
