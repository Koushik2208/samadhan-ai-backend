import express, { Router } from "express";
import cors from "cors";
import pool from "./db/pool.js";
import { chat } from "./ai/chat.js";
import workspacesRouter from "./routes/workspaces.js";
import whatsappRouter from "./routes/whatsapp.js";
import complaintsRouter from "./routes/complaints.js";
import { requireApiKey } from "./middleware/apiKey.js";

const app = express();

// Allow requests from the admin dashboard frontend.
// In production set FRONTEND_ORIGIN to the Vercel URL (e.g. https://samadhan.vercel.app).
// Without it, all origins are allowed (fine for local dev; tighten before public launch).
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN ?? "*",
  allowedHeaders: ["Content-Type", "x-api-key"],
}));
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

// Development-only backdoor for testing chat without WhatsApp.
// DISABLED in production — set DEV_ENDPOINTS_ENABLED=true in .env to enable locally.
app.post("/api/chat", async (req, res) => {
  if (process.env.DEV_ENDPOINTS_ENABLED !== "true") {
    res.status(404).json({ error: "Not found" });
    return;
  }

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

adminRouter.get("/ping", (req, res) => {
  res.json({ status: "ok", workspace_id: req.workspaceId });
});

adminRouter.use("/complaints", complaintsRouter);

app.use("/api/admin", adminRouter);

export default app;
