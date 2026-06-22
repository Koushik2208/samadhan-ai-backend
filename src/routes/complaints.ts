import { Router } from "express";
import type { Request, Response } from "express";
import pool from "../db/pool.js";
import { sendWhatsAppMessage } from "../services/whatsapp.js";

const router = Router();

const VALID_STATUSES = [
  "open", "assigned", "in_progress", "pending_info",
  "resolved", "closed", "rejected",
];

const STATUS_LABELS: Record<string, string> = {
  open:         "Open",
  assigned:     "Assigned to a team",
  in_progress:  "In progress",
  pending_info: "Pending your response",
  resolved:     "Resolved",
  closed:       "Closed",
  rejected:     "Rejected",
};

function buildNotification(referenceId: string, category: string, status: string, note?: string): string {
  const label = STATUS_LABELS[status] ?? status;
  const lines = [
    `Update on your complaint ${referenceId} (${category}):`,
    ``,
    `Status: ${label}`,
  ];
  if (note) lines.push(`Note: ${note}`);
  lines.push(``, `Reply anytime to check status or file a new complaint.`);
  return lines.join("\n");
}

// Map a DB complaints row to the camelCase shape the frontend expects
function mapComplaint(row: Record<string, unknown>) {
  return {
    referenceId:  row.reference_id,
    phone:        row.phone,
    category:     row.category,
    location:     row.location,
    description:  row.description,
    duration:     row.duration ?? null,
    priority:     row.priority,
    status:       row.status,
    createdAt:    row.created_at,
    updatedAt:    row.updated_at,
  };
}

function mapMessage(row: Record<string, unknown>) {
  return {
    direction: row.direction,
    body:      row.body,
    createdAt: row.created_at,
  };
}

function mapEvent(row: Record<string, unknown>) {
  return {
    type:       row.type,
    fromStatus: row.from_status ?? null,
    toStatus:   row.to_status,
    note:       row.note ?? undefined,
    createdAt:  row.created_at,
  };
}

// ── Shared helper: load messages + events for a complaint ──────────────────────
async function loadDetail(complaintRow: Record<string, unknown>, workspaceId: number) {
  const phone = complaintRow.phone as string;
  const id    = complaintRow.id as number;

  const [messagesResult, eventsResult] = await Promise.all([
    pool.query(
      `SELECT direction, body, created_at
       FROM messages
       WHERE phone = $1 AND workspace_id = $2
       ORDER BY created_at ASC`,
      [phone, workspaceId]
    ),
    pool.query(
      `SELECT type, from_status, to_status, note, created_at
       FROM complaint_events
       WHERE complaint_id = $1
       ORDER BY created_at ASC`,
      [id]
    ),
  ]);

  return {
    complaint: mapComplaint(complaintRow),
    messages:  messagesResult.rows.map(mapMessage),
    events:    eventsResult.rows.map(mapEvent),
  };
}

// GET /api/admin/complaints?status=open&category=roads&q=mainroad
// Returns: Complaint[]  (array directly — matches frontend contract)
router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, category, q } = req.query;
    const workspaceId = req.workspaceId;

    const conditions: string[] = ["workspace_id = $1"];
    const params: unknown[] = [workspaceId];
    let idx = 2;

    if (status) {
      conditions.push(`status = $${idx++}`);
      params.push(status);
    }
    if (category) {
      conditions.push(`category = $${idx++}`);
      params.push(category);
    }
    if (q) {
      // Same placeholder referenced four times — valid in pg
      conditions.push(
        `(reference_id ILIKE $${idx} OR phone ILIKE $${idx} OR location ILIKE $${idx} OR description ILIKE $${idx})`
      );
      params.push(`%${q}%`);
      idx++;
    }

    const result = await pool.query(
      `SELECT id, reference_id, phone, category, location, description,
              duration, priority, status, created_at, updated_at
       FROM complaints
       WHERE ${conditions.join(" AND ")}
       ORDER BY created_at DESC
       LIMIT 200`,
      params
    );

    res.json(result.rows.map(mapComplaint));
  } catch (err) {
    console.error("GET /complaints error:", err);
    res.status(500).json({ error: "Failed to fetch complaints" });
  }
});

// GET /api/admin/complaints/:referenceId  — e.g. SA-042
// Returns: ComplaintDetailResponse  { complaint, messages, events }
router.get("/:referenceId", async (req: Request, res: Response) => {
  try {
    const workspaceId = req.workspaceId;
    const { referenceId } = req.params;

    const result = await pool.query(
      `SELECT id, reference_id, phone, category, location, description,
              duration, priority, status, created_at, updated_at
       FROM complaints
       WHERE reference_id = $1 AND workspace_id = $2`,
      [referenceId, workspaceId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: "Complaint not found" });
      return;
    }

    res.json(await loadDetail(result.rows[0], workspaceId));
  } catch (err) {
    console.error("GET /complaints/:referenceId error:", err);
    res.status(500).json({ error: "Failed to fetch complaint" });
  }
});

// PATCH /api/admin/complaints/:referenceId  — body: { status, note? }
// Returns: ComplaintDetailResponse  { complaint, messages, events }
router.patch("/:referenceId", async (req: Request, res: Response) => {
  try {
    const workspaceId = req.workspaceId;
    const { referenceId } = req.params;
    const { status, note } = req.body as { status?: string; note?: string };

    if (!status) {
      res.status(400).json({ error: "status is required" });
      return;
    }
    if (!VALID_STATUSES.includes(status)) {
      res.status(400).json({ error: `Invalid status. Valid values: ${VALID_STATUSES.join(", ")}` });
      return;
    }

    const existing = await pool.query(
      `SELECT id, status, phone, category, reference_id
       FROM complaints WHERE reference_id = $1 AND workspace_id = $2`,
      [referenceId, workspaceId]
    );

    if (existing.rows.length === 0) {
      res.status(404).json({ error: "Complaint not found" });
      return;
    }

    const { id, status: fromStatus, phone, category, reference_id: refId } =
      existing.rows[0] as { id: number; status: string; phone: string; category: string; reference_id: string };

    await pool.query(
      `UPDATE complaints SET status = $1, updated_at = NOW() WHERE id = $2`,
      [status, id]
    );

    await pool.query(
      `INSERT INTO complaint_events (complaint_id, type, from_status, to_status, note)
       VALUES ($1, 'status_change', $2, $3, $4)`,
      [id, fromStatus, status, note ?? null]
    );

    // Reload the full row so the response reflects the update
    const updated = await pool.query(
      `SELECT id, reference_id, phone, category, location, description,
              duration, priority, status, created_at, updated_at
       FROM complaints WHERE id = $1`,
      [id]
    );

    const detail = await loadDetail(updated.rows[0], workspaceId);
    res.json(detail);

    // Notify citizen on WhatsApp — fire and forget.
    // Fails silently if the 24h messaging window has expired (needs a template for that).
    console.log(`[Notify] Attempting WhatsApp notify → phone=${phone} ref=${refId} status=${status}`);
    sendWhatsAppMessage(phone, buildNotification(refId, category, status, note))
      .then(() => {
        console.log(`[Notify] WhatsApp sent OK → ${phone}`);
      })
      .catch((err: unknown) => {
        console.error(`[Notify] WhatsApp send to ${phone} failed:`, err);
      });
  } catch (err) {
    console.error("PATCH /complaints/:referenceId error:", err);
    res.status(500).json({ error: "Failed to update complaint" });
  }
});

export default router;
