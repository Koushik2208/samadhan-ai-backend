import express, { Router } from "express";
import cors from "cors";
import pool from "./db/pool.js";
import { chat } from "./ai/chat.js";
import workspacesRouter from "./routes/workspaces.js";
import whatsappRouter from "./routes/whatsapp.js";
import { requireApiKey } from "./middleware/apiKey.js";

const app = express();

app.use(cors());
app.use(express.json());

// --- Public routes ---
app.get("/", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/health/db", async (_req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({ status: "ok", time: result.rows[0].now });
  } catch (err) {
    res.status(500).json({ status: "error", message: (err as Error).message });
  }
});

// Workspace bootstrap — must be before requireApiKey
app.use("/workspaces", workspacesRouter);

// WhatsApp webhook (Meta calls this)
app.use("/api/whatsapp", whatsappRouter);

// Citizen-facing chat — no API key (called by WhatsApp webhook)
app.post("/api/chat", async (req, res) => {
  const { phone, message, workspace_id } = req.body as { phone?: string; message?: string; workspace_id?: number };

  if (!phone || !message) {
    res.status(400).json({ error: "phone and message are required" });
    return;
  }

  try {
    const reply = await chat(phone, message, workspace_id ?? 1);
    res.json({ reply });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- Admin routes (API key required) ---
const adminRouter = Router();
adminRouter.use(requireApiKey);

// Phase 8 complaint routes will be mounted here
adminRouter.get("/ping", (req, res) => {
  res.json({ status: "ok", workspace_id: req.workspaceId });
});

app.use("/api/admin", adminRouter);

export default app;
