# Samadhan AI — Complete Documentation

## What Is This?

A WhatsApp-first platform where citizens report civic complaints by texting. An AI
assistant handles the conversation, registers the complaint, and lets citizens track it.
Admins manage everything from a dashboard.

No app install. No signup. Just WhatsApp.

---

## How the Full Flow Works

```
Citizen texts WhatsApp
        ↓
Meta Cloud API receives it
        ↓
POST https://samadhan.kreatenvibe.com/api/whatsapp
        ↓
Server extracts phone + message
        ↓
chat(phone, message, workspace_id)
        ↓
Load last 10 messages from DB (conversation history)
        ↓
Send to OpenAI (gpt-4o-mini) with system prompt + history + tools
        ↓
OpenAI replies → if tool_call → execute against DB → loop back
        ↓
Final text reply saved to DB
        ↓
sendWhatsAppMessage(phone, reply)
        ↓
Meta sends reply back to citizen's WhatsApp
```

---

## Stack

| Layer | Tool | Why |
|---|---|---|
| Runtime | Node.js + TypeScript (ESM) | Familiar, typed |
| Server | Express v5 | Simple, no magic |
| Database | PostgreSQL on Neon | Serverless-friendly, free tier |
| AI | OpenAI gpt-4o-mini | Cheaper than GPT-4; tool use works well |
| WhatsApp | Meta Cloud API | Official, free for low volume |
| Deploy | Render (backend) + Vercel (frontend) | Free tiers, always-on server |
| Tunnel (dev) | Cloudflare Tunnel | Expose localhost to Meta for testing |

---

## Project Structure

```
samadhan-ai/
├── src/
│   ├── index.ts              # Entry point — loads dotenv, starts server
│   ├── app.ts                # Express app — all routes wired here
│   ├── ai/
│   │   └── chat.ts           # AI brain — OpenAI client, tools, agentic loop
│   ├── db/
│   │   ├── pool.ts           # Postgres connection pool (Neon SSL)
│   │   ├── migrate.ts        # Runs schema.sql against Neon (idempotent)
│   │   └── seed.ts           # Seeds default workspace (id=1)
│   ├── middleware/
│   │   └── apiKey.ts         # requireApiKey — protects admin routes
│   ├── routes/
│   │   ├── workspaces.ts     # POST /workspaces — create workspace + API key
│   │   ├── whatsapp.ts       # GET+POST /api/whatsapp — Meta webhook
│   │   └── complaints.ts     # GET/PATCH /api/admin/complaints — admin API
│   ├── services/
│   │   └── whatsapp.ts       # sendWhatsAppMessage() — calls Meta Cloud API
│   └── types/
│       └── express.d.ts      # Adds workspaceId to Express Request type
├── sql/
│   └── schema.sql            # All table definitions
├── .env                      # Local secrets (never committed)
└── schema.md                 # Database reference
```

---

## Database Schema

### `workspaces`
One row per municipality/org. Everything else belongs to a workspace.

### `api_keys`
API keys for admins. Own table so individual keys can be revoked.
Generated with `crypto.randomBytes(32).toString('hex')`.

### `complaints`
The core record. Fields: `reference_id` (SA-1, SA-2...), `phone`, `category`,
`location`, `description`, `duration`, `priority`, `status`.

Status lifecycle: `open → assigned → in_progress → pending_info → resolved → closed`

### `messages`
Dual purpose:
1. Full audit trail of every message in/out
2. AI conversation memory — last 10 rows per phone are loaded as chat history

### `complaint_events`
Tracks every status change: who changed what, from/to, when.

---

## Key Files Explained

### `src/ai/chat.ts` — The Brain

**`buildSystemPrompt(phone)`**
Builds the system prompt injected into every OpenAI call. Includes the citizen's phone
number so the AI can call `list_my_complaints` without asking for it.

**Tools defined:**
- `create_complaint` — AI calls this when it has enough info. Inserts into DB, generates
  `SA-{id}` reference ID.
- `get_complaint_status` — AI calls this when citizen says "track SA-1" or "status of SA-5".
- `list_my_complaints` — AI calls this when citizen says "my complaints".

**`chat(phone, message, workspaceId)`**
The main function called by the webhook. Flow:
1. Save inbound message to `messages` table
2. Load last 10 messages as conversation history
3. Loop: call OpenAI → if tool_call → execute tool → feed result back → repeat
4. When OpenAI returns `end_turn` → save reply → return it

**Why the loop?**
OpenAI may need multiple rounds — ask a follow-up, get answer, then call a tool.
The loop keeps going until OpenAI has nothing more to do.

---

### `src/routes/whatsapp.ts` — The Webhook

**`GET /api/whatsapp`**
Meta calls this once when you register the webhook. It sends `hub.verify_token` and
`hub.challenge`. We check the token matches our `WHATSAPP_VERIFY_TOKEN` env var and
return the challenge. This proves we own the server.

**`POST /api/whatsapp`**
Meta calls this every time a citizen texts. We:
1. Immediately return `200` (Meta retries if it doesn't get a fast ack)
2. Extract `from` (phone) and `text.body` from the payload
3. Call `chat()` to get the AI reply
4. Call `sendWhatsAppMessage()` to send it back

---

### `src/services/whatsapp.ts` — The Sender

**`sendWhatsAppMessage(to, text)`**
Calls `https://graph.facebook.com/v25.0/{PHONE_ID}/messages` with the reply text.
Uses `fetch()` — no extra library needed. Throws if Meta returns an error.

---

### `src/routes/complaints.ts` — Admin Complaint API

Three routes, all under `requireApiKey`:

**`GET /api/admin/complaints`** — list with optional filters (`status`, `category`, `q` for search).

**`GET /api/admin/complaints/:referenceId`** — full detail for one complaint: the complaint
record, the citizen's full message history, and the status-change event log.

**`PATCH /api/admin/complaints/:referenceId`** — update status (and optional note). Flow:
1. Validates status against the enum
2. Updates `complaints` table + inserts a `complaint_events` row
3. Returns full `ComplaintDetailResponse` (admin UI updates immediately)
4. Fires `sendWhatsAppMessage()` as a detached promise — citizen gets notified,
   failure never blocks the admin response

**Notification log pattern:**
```
[Notify] Attempting WhatsApp notify → phone=91xxx ref=SA-3 status=in_progress
[Notify] WhatsApp sent OK → 91xxx
[WA STATUS] delivery/read receipt received   ← appears 3× (sent + delivered + read)
```

---

### `src/middleware/apiKey.ts` — Auth Guard

**`requireApiKey`**
Reads the `x-api-key` header. Looks it up in the `api_keys` table. If valid, attaches
`req.workspaceId` and calls `next()`. If missing or invalid, returns 401.

Applied to all `/api/admin/*` routes. Not applied to `/api/chat` or `/api/whatsapp`
(those are public — called by WhatsApp/citizens).

---

## API Reference

### Public (no auth)

| Method | Route | Body | Returns |
|---|---|---|---|
| `GET` | `/health` | — | `{ status: "ok" }` |
| `GET` | `/health/db` | — | `{ status: "ok", time: "..." }` |
| `POST` | `/workspaces` | `{ name }` | `{ workspace, api_key }` |
| `POST` | `/api/chat` | `{ phone, message, workspace_id? }` | `{ reply }` |
| `GET` | `/api/whatsapp` | query params from Meta | Meta challenge |
| `POST` | `/api/whatsapp` | Meta webhook payload | 200 |

### Admin (requires `x-api-key` header)

| Method | Route | Body / Query | Returns |
|---|---|---|---|
| `GET` | `/api/admin/ping` | — | `{ status: "ok", workspace_id }` |
| `GET` | `/api/admin/complaints` | `?status=&category=&q=` | `Complaint[]` |
| `GET` | `/api/admin/complaints/:referenceId` | — | `ComplaintDetailResponse` |
| `PATCH` | `/api/admin/complaints/:referenceId` | `{ status, note? }` | `ComplaintDetailResponse` |

#### Response shapes

```ts
// GET /api/admin/complaints  →  Complaint[]
interface Complaint {
  referenceId: string;      // e.g. "SA-042"
  phone: string;
  category: string;
  location: string;
  description: string;
  duration: string | null;  // how long the problem existed before report
  priority: "low" | "medium" | "high";
  status: ComplaintStatus;
  createdAt: string;        // ISO timestamp
  updatedAt: string;
}

// GET /api/admin/complaints/:referenceId
// PATCH /api/admin/complaints/:referenceId  →  ComplaintDetailResponse
interface ComplaintDetailResponse {
  complaint: Complaint;
  messages: { direction: "in" | "out"; body: string; createdAt: string }[];
  events:   { type: string; fromStatus: string | null; toStatus: string; note?: string; createdAt: string }[];
}

type ComplaintStatus =
  | "open" | "assigned" | "in_progress" | "pending_info"
  | "resolved" | "closed" | "rejected";
```

All admin responses use **camelCase** field names. All timestamps are ISO 8601 strings.

#### Complaint status lifecycle

```
open → assigned → in_progress → pending_info → resolved → closed
                                                         → rejected (any stage)
```

Every `PATCH` writes a row to `complaint_events` with `type = "status_change"`, `from_status`, `to_status`, and an optional `note`.

---

## Environment Variables

```env
PORT=3000
DATABASE_URL=              # Neon pooled connection string (SSL included)
OPENAI_API_KEY=            # OpenAI key
WHATSAPP_PHONE_ID=         # From Meta → WhatsApp → API Setup → Phone number ID
WHATSAPP_TOKEN=            # Permanent System User token (see below — NOT the 24h temp token)
WHATSAPP_VERIFY_TOKEN=     # Any string you choose — must match what you enter in Meta
FRONTEND_ORIGIN=           # Vercel frontend URL for CORS (e.g. https://samadhan.vercel.app). Omit to allow all origins (dev only).
DEV_ENDPOINTS_ENABLED=     # Set to "true" locally to enable POST /api/chat. Never set in production.
```

### Generating a Permanent WhatsApp Token

The temporary token from Meta's API Setup page expires after 24 hours. For a persistent deployment:

1. **Meta Business Settings** → **System Users** → **Add**
2. Name it (e.g. `samadhan-bot`), role: **Employee**
3. Click **Generate New Token** → select your App
4. Grant permissions: `whatsapp_business_messaging`, `whatsapp_business_management`
5. Copy the token → set as `WHATSAPP_TOKEN` in your `.env` / Render env vars

System User tokens do not expire.

---

## Local Setup

```bash
npm install
# Create .env with all vars above
npx tsx src/db/migrate.ts    # Create tables in Neon
npx tsx src/db/seed.ts       # Insert default workspace (id=1)
npm run dev                  # Start server on port 3000
```

---

## Meta WhatsApp Webhook — Setup Steps

**You do this once when setting up or changing the server URL.**

1. Go to **developers.facebook.com → Your App → WhatsApp → Configuration**
2. Under Webhook, click **Edit**
3. Set **Callback URL** to `https://yourdomain.com/api/whatsapp`
4. Set **Verify token** to the value of your `WHATSAPP_VERIFY_TOKEN` env var
5. Click **Verify and Save** — Meta calls `GET /api/whatsapp` to confirm
6. Under **Webhook fields**, click **Subscribe** next to `messages`

**To add a test recipient (sandbox only):**
1. Meta → WhatsApp → API Setup → "To" field → Manage phone number list
2. Add your WhatsApp number with country code (e.g. `917382418687`)
3. Verify with OTP sent to WhatsApp

---

## Cloudflare Tunnel — Local Dev Setup

Used to expose `localhost:3000` to Meta during development.

1. Cloudflare Zero Trust → Networks → Tunnels → your tunnel → Configure
2. Public Hostnames → Add:
   - Subdomain: `samadhan`
   - Domain: `yourdomain.com`
   - Service: `http://localhost:3000`
3. Use `https://samadhan.yourdomain.com/api/whatsapp` as Meta webhook URL

**After deploying to Render:**
Remove the tunnel hostname. Add a Cloudflare DNS CNAME instead:
- Name: `samadhan`, Target: `your-app.onrender.com`, Proxy: **grey cloud (DNS only)**

Set as custom domain in Render → Settings → Custom Domains.

> **Note:** Cloudflare orange cloud (proxied) blocks Render's domain verification.
> Switch to grey cloud first, verify, then optionally switch back.

---

## Render Deployment

1. Push code to GitHub (`.env` is gitignored — never committed)
2. render.com → New → Web Service → connect repo
3. Settings:
   - Build command: `npm install`
   - Start command: `npm start`
4. Add all env vars under **Environment**
5. Deploy

**Free tier caveat:** Server sleeps after 15 min of inactivity. First request after sleep
takes ~30s. Warm it up before a demo by opening the dashboard first.

---

## Production URLs

| Service | URL |
|---|---|
| Backend API | `https://samadhan-ai-ftc7.onrender.com` |
| Custom domain | `https://samadhan.kreatenvibe.com` |
| WhatsApp webhook | `https://samadhan.kreatenvibe.com/api/whatsapp` |
| Admin dashboard | Deployed on Vercel (separate repo) |

---

## Webhook Payload Edge Cases

### Delivery/read receipts (`statuses` events)

Meta sends a `statuses` payload when WhatsApp delivers or reads a message. This payload
has **no `messages` array** — only a `statuses` array. The server detects this, logs a
line, and returns `200` immediately without processing. Failing to handle these caused
false errors in earlier versions.

### Non-text messages (image/voice/sticker/location)

When a citizen sends a photo, voice note, sticker, or location pin, `message.type` is
not `"text"` and `message.text?.body` is `undefined`. The server replies with:

> "I can only read text messages right now — please type your complaint."

### Duplicate deliveries (Meta retries)

Meta retries a webhook delivery if it doesn't receive `200` within a few seconds.
Because the server acks the webhook **before** processing, retries are rare.
Full deduplication on `message.id` would require a persistent seen-set (DB or Redis)
and is not implemented in this MVP — noted as future work.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| WhatsApp send returns 401 | `WHATSAPP_TOKEN` expired (24h temp token) | Generate a permanent System User token (see env vars section) |
| Webhook verify fails (403) | `WHATSAPP_VERIFY_TOKEN` mismatch between `.env` and Meta config | Copy the exact string from `.env` into Meta → Webhook → Verify Token |
| DB not connecting (`/health/db` 500) | Wrong `DATABASE_URL` (internal/platform URL used locally) | Use the Neon **external/pooled** connection string with `sslmode=require` |
| Cold start on Render free tier (~30s delay) | Server sleeps after 15 min inactivity | Open `/health` in a browser 30s before your demo to warm it up |
| `POST /api/chat` returns 404 in production | `DEV_ENDPOINTS_ENABLED` not set to `"true"` | This is correct — the endpoint is intentionally disabled in prod. Use the WhatsApp webhook. |
| `SA-1` issued twice in same workspace | Race condition in reference ID allocation (old code) | Fixed: workspace row is locked with `FOR UPDATE` inside a transaction |
| Status change notification not received, no `[Notify]` log at all | No success log — notification fired and succeeded silently | Check for `[Notify] WhatsApp sent OK` (success) or `[Notify] ... failed` (error). Absence of `[Notify]` with a 200 PATCH response means notification code wasn't reached — check Render has latest deploy |
| Status change notification not received, `[Notify] Attempting` logged but no `[Notify] sent OK` | WhatsApp API rejected the message | Check the error: 401 = token expired; `#131047` = 24h window closed (citizen must text first); `#131030` = phone not in test recipient list |
