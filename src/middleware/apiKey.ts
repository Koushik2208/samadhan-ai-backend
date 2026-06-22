import type { Request, Response, NextFunction } from "express";
import pool from "../db/pool.js";

export async function requireApiKey(req: Request, res: Response, next: NextFunction): Promise<void> {
  const key = req.headers["x-api-key"];

  if (!key || typeof key !== "string") {
    res.status(401).json({ error: "Missing x-api-key header" });
    return;
  }

  const result = await pool.query(
    `SELECT workspace_id FROM api_keys WHERE key = $1 AND revoked_at IS NULL`,
    [key]
  );

  if (result.rows.length === 0) {
    res.status(401).json({ error: "Invalid or revoked API key" });
    return;
  }

  req.workspaceId = result.rows[0].workspace_id as number;
  next();
}
