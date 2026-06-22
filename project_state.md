# Samadhan AI — Project State

## Current Phase: 7 ✅ Complete

## Phase 0 — Project Foundation

**Status:** Done  
**Date:** 2026-06-21

### Deliverables

| File | Status |
|---|---|
| `package.json` | ✅ `"type": "module"`, `dev` + `start` scripts |
| `tsconfig.json` | ✅ `module: nodenext`, `verbatimModuleSyntax` |
| `src/index.ts` | ✅ Entry point, runs with `tsx` |

### Stack installed

* `typescript` ^6
* `tsx` ^4
* `@types/node` ^26

## Phase 1 — Express Server

**Status:** Done  
**Date:** 2026-06-21

### Deliverables

| File | Status |
|---|---|
| `src/app.ts` | ✅ Express app, cors, json middleware, `/` + `/health` |
| `src/server.ts` | ✅ Loads dotenv, listens on `PORT` (default 3000) |

### Stack added

* `express` ^5, `cors`, `dotenv`
* `@types/express`, `@types/cors`

## Phase 2 — Neon PostgreSQL Setup

**Status:** Done  
**Date:** 2026-06-21

### Deliverables

| File | Status |
|---|---|
| `.env` | ✅ `DATABASE_URL` set (pooled Neon, SSL) |
| `src/db/pool.ts` | ✅ `pg.Pool` with SSL |
| `GET /health/db` | ✅ Returns `SELECT NOW()` from Neon |

### Stack added

* `pg` ^8, `@types/pg`

---

## Phase 3 — Database Design

**Status:** Done  
**Date:** 2026-06-21

### Deliverables

| File | Status |
|---|---|
| `sql/schema.sql` | ✅ All 5 tables + enum + indexes |
| `src/db/migrate.ts` | ✅ Migration runner (`npm run migrate`) |
| `schema.md` | ✅ Full schema reference |

### Tables applied to Neon

* `workspaces`, `api_keys`, `complaints`, `messages`, `complaint_events`
* Enum: `complaint_status`
* Indexes on `api_keys.key`, `complaints(workspace_id, status)`, `messages(phone, created_at)`

---

## Phase 4 — WhatsApp Webhook

**Status:** Done  
**Date:** 2026-06-22

### Deliverables

| File | Purpose |
|---|---|
| `src/routes/whatsapp.ts` | `GET /api/whatsapp` (verify) + `POST /api/whatsapp` (receive) |
| `src/services/whatsapp.ts` | `sendWhatsAppMessage(to, text)` via Meta Cloud API |
| `.env` | `WHATSAPP_PHONE_ID`, `WHATSAPP_TOKEN`, `WHATSAPP_VERIFY_TOKEN` |

### Public URL
Cloudflare Tunnel: `https://samadhan.kreatenvibe.com`  
Webhook: `https://samadhan.kreatenvibe.com/api/whatsapp`  
Verify token: `samadhan_verify_2026`

### End-to-end flow confirmed
WhatsApp → Meta → server → OpenAI → DB → Meta → WhatsApp ✅

---

## Phase 5 — AI Conversational Intake

**Status:** Done  
**Date:** 2026-06-22

> Note: Built with OpenAI SDK (`gpt-4o-mini`) instead of Anthropic SDK. Stack deviation
> approved by user — Anthropic account had no credits. Swap back when Anthropic key is
> funded.

### Deliverables

| File | Status |
|---|---|
| `src/ai/chat.ts` | ✅ OpenAI client, agentic loop, 3 tools |
| `POST /api/chat` | ✅ Body: `{ phone, message, workspace_id }` → `{ reply }` |
| `src/db/seed.ts` | ✅ Seeds default workspace (id=1) for MVP |

### Tools implemented

| Tool | What it does |
|---|---|
| `create_complaint` | Inserts complaint, generates `SA-{id}` reference ID |
| `get_complaint_status` | Queries complaint by reference ID |
| `list_my_complaints` | Lists all complaints for a phone number |

### Behaviour

* Loads last 10 messages per phone from `messages` table as conversation history
* Saves every inbound message and every AI reply to `messages`
* `workspace_id` defaults to 1 (no auth yet — Phase 7)
* Gathers category, location, description, duration, priority conversationally before filing

---

## Phase 6 — Status & Tracking

**Status:** Done  
**Date:** 2026-06-22

### Deliverables

| Flow | Trigger | Tool called |
|---|---|---|
| Track by reference ID | "track SA-1", "status SA-5" | `get_complaint_status` |
| List all complaints | "my complaints", "show all my complaints" | `list_my_complaints` |
| No complaints found | Any phone with no history | Graceful empty reply |

### Fix applied

AI was asking citizens for their phone number when calling `list_my_complaints`.  
Fixed by injecting the caller's phone into the system prompt via `buildSystemPrompt(phone)` — the model now passes it automatically.

---

## Phase 7 — Workspace + API Key Middleware

**Status:** Done  
**Date:** 2026-06-22

### Deliverables

| File | Purpose |
|---|---|
| `src/types/express.d.ts` | Augments `Request` with `workspaceId: number` |
| `src/middleware/apiKey.ts` | `requireApiKey` — validates `x-api-key` header, attaches `req.workspaceId` |
| `src/routes/workspaces.ts` | `POST /workspaces` — bootstrap, no auth, creates workspace + API key |
| `src/app.ts` | Admin router at `/api/admin/*` guarded by `requireApiKey` |

### Route structure

| Route | Auth | Purpose |
|---|---|---|
| `POST /workspaces` | None | Create workspace + generate API key |
| `POST /api/chat` | None | Citizen-facing (WhatsApp webhook) |
| `GET /api/admin/ping` | `x-api-key` | Smoke-test for auth |
| `GET /api/admin/*` | `x-api-key` | Phase 8 routes mount here |

---

## Next: Phase 8 — Admin Dashboard

### Upcoming Phases

| Phase | Description |
|---|---|
| 6 | Status & Tracking — citizens check complaints via chat |
| 7 | Workspace + API Key middleware |
| 8 | Admin Dashboard — static page + JSON API |
| 9 | Outbound Notifications — status change → WhatsApp message |
| 4 | WhatsApp Webhook — wire after Meta account ready |
