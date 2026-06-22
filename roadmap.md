# Samadhan AI Roadmap

## Vision

Build a WhatsApp-first citizen-complaint platform. A citizen sends a normal WhatsApp
message; an AI assistant asks the few follow-ups it needs, registers a structured
complaint with a reference ID, and lets the citizen track it — no app, no signup.
Admins use a web dashboard to view, filter, and update complaints; status changes
notify the citizen on WhatsApp.

This is a validation MVP for a pitch. Optimize for a clean, reliable live demo over
feature breadth.

Primary goals:

* Validate the core hypothesis (below) with real prospects
* Reuse the Nexus stack and patterns (Express + raw pg, workspaces, api_keys)
* Learn LLM tool use, webhooks, and conversation handling
* Deploy once, demo anywhere

### Hypothesis being tested

> Can AI-powered WhatsApp conversations be the primary channel for registering and
> managing citizen complaints?

## Stack (same family as Nexus — do not substitute)

* Node.js + TypeScript (ESM, `tsx`)
* Express
* PostgreSQL on Neon
* `pg` (no ORM), schema-first via `sql/schema.sql`
* pgAdmin for inspection
* Anthropic SDK — model `claude-sonnet-4-6`, **tool use** for intake
* Meta WhatsApp Cloud API
* Deploy: Railway or Render (always-on preferred for live demo)

---

# Phase 0 — Project Foundation

## Goal

A TypeScript backend that compiles and runs (reuse the Nexus setup).

### Tasks

* Init Node project, install TypeScript
* `tsconfig.json` (ESM: `module: nodenext`, `verbatimModuleSyntax`)
* Set `package.json` `"type": "module"` (must match tsconfig — see learning.md)
* Use `tsx` for `dev` (watch) and `start` scripts (not ts-node)
* Create `src/`, entry point

### Deliverables

```text
src/index.ts
package.json
tsconfig.json
```

### Learn

* Why `package.json` type and tsconfig module settings must agree
* Why `tsx` over `ts-node --esm` on Node 22+

---

# Phase 1 — Express Server

## Goal

A running API server with health checks.

### Tasks

Install: `express`, `cors`, `dotenv`
Dev: `@types/express`, `@types/node`, `@types/cors`, `tsx`

Create `src/app.ts`, `src/server.ts`.

### Endpoints

```http
GET /
GET /health
```

### Deliverables

`{ "status": "ok" }`

### Learn

* Request lifecycle, middleware, routing, env vars

---

# Phase 2 — Neon PostgreSQL Setup

## Goal

Connect Express to Postgres on Neon.

### Tasks

* `npm install pg`
* `src/db/pool.ts` — use `DATABASE_URL` if present, else fall back to `PG*` vars
* Neon needs SSL; the pooled connection string already includes `sslmode=require`
* Verify with `SELECT NOW();`

### Deliverables

```http
GET /health/db
```

### Learn

* Connection pools
* Neon pooled vs direct connection strings (direct = migrations + pgAdmin)
* Why a `/health/db` route is the first thing to test when anything breaks

---

# Phase 3 — Database Design

## Goal

Design the schema before writing features.

### Tasks

Create `sql/schema.sql` with tables:

* `workspaces` — one per customer org (municipality / community) [reuse Nexus]
* `api_keys` — `workspace_id` FK, own table for revocation [reuse Nexus]
* `complaints` — reference_id, workspace_id, phone, category, location,
  description, duration, priority, status, created_at, updated_at
* `messages` — workspace_id, phone, complaint_id (nullable), direction (in/out),
  body, created_at  — doubles as audit trail AND conversation memory
* `complaint_events` — complaint_id, type, from_status, to_status, note, created_at

Add indexes (`messages` on phone+created_at, `complaints` on workspace_id+status)
and foreign keys.

Status values: `open → assigned → in_progress → pending_info → resolved → closed`
(plus `rejected`).

### Deliverables

Schema applied to Neon, visible in pgAdmin.

### Learn

* Modeling a conversation log as a table
* Reusing the workspace + api_key pattern for multi-tenant

---

# Phase 4 — WhatsApp Webhook (echo loop)

## Goal

Prove the WhatsApp pipe works both directions. **No AI yet.**

### Tasks

* `GET /api/whatsapp` — answer Meta's verification challenge: return `hub.challenge`
  when `hub.verify_token` matches `WHATSAPP_VERIFY_TOKEN`
* `POST /api/whatsapp` — receive an inbound message, log it, send a canned reply via
  the Cloud API (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`)
* Ack the webhook fast; keep the handler lean

### Deliverables

Text the test number → get a canned reply back.

### Learn

* Webhook verification handshake
* Sending vs receiving on the Cloud API
* The 24h customer-service window (free-form replies only inside it)

---

# Phase 5 — AI Conversational Intake

## Goal

Turn a natural message into a structured complaint.

### Tasks

* Call Claude (`claude-sonnet-4-6`) with a system prompt + the last ~10 `messages`
  for that phone (no separate state machine — rebuild context from history)
* Tools:
  * `create_complaint(category, location, description, duration, priority)`
  * `get_complaint_status(reference_id)`
  * `list_my_complaints(phone)`
* Let the model decide when it has enough to register vs. ask one more question
* Generate `reference_id` (e.g. `SA-` + counter or short id), reply with it

### Deliverables

A WhatsApp chat that ends with a registered complaint + reference ID.

### Learn

* LLM tool use / function calling
* Executing a tool against Postgres and feeding the result back
* Keeping prompts concise for chat-style replies

---

# Phase 6 — Status & Tracking

## Goal

Let citizens check their complaints in chat.

### Tasks

Recognize `status`, `track SA-1024`, `my complaints` (model-routed via the two
read tools).

### Deliverables

Citizen can query status without leaving WhatsApp.

### Learn

* Intent detection through the model
* Read vs write tool design

---

# Phase 7 — Workspace + API Key

## Goal

Multi-tenant scoping and a protected admin API (reuse Nexus middleware).

### Tasks

* `POST /workspaces` (bootstrap — declared BEFORE `router.use(requireApiKey)`)
* `src/middleware/apiKey.ts` — `requireApiKey` attaches `req.workspace_id`
* Scope complaints/messages by `workspace_id`

### Deliverables

Every admin/API route requires a valid `x-api-key`.

### Learn

* Why `api_keys` is its own table (multiplicity / revocation)
* Middleware ordering (bootstrap route before the guard)

---

# Phase 8 — Admin Dashboard

## Goal

A simple operational view for admins.

### Tasks

* Serve one static page from Express `public/` (vanilla JS, prefer simple solutions)
* JSON API: list complaints with filters (status / category / location / search),
  detail view with the conversation timeline
* **Poll every 3–5s** for updates (no websockets — intentional for MVP)
* Status dropdown writes a `complaint_event` and triggers Phase 9 notification

### Deliverables

Live dashboard; complaints appear within seconds of being texted in (great demo moment).

### Learn

* Serving a static frontend from Express
* Polling as a pragmatic alternative to realtime

---

# Phase 9 — Outbound Notifications

## Goal

Tell the citizen when their complaint status changes.

### Tasks

* On status change, send a WhatsApp message to the citizen (same-session for MVP)
* Note: messages outside the 24h window need approved templates — production item

### Deliverables

Change status in dashboard → citizen gets a WhatsApp update.

### Learn

* Proactive vs reply messaging on WhatsApp
* The template requirement and why it exists

---

# Phase 10 — Demo Seed + Polish

## Goal

Make the demo repeatable and impressive.

### Tasks

* Optional Excel/CSV seed via `xlsx` (+ `multer`) — reuse Nexus import pattern
* Tighten the intake prompt
* Optional multilingual (Telugu / Hindi) — prompt tweak only, strong differentiator
* Write a 2-minute demo script

### Deliverables

One command/upload loads a believable demo workspace.

### Learn

* Parsing spreadsheets into structured rows
* Designing a demo that survives a live room

---

# Phase 11 — Deployment

## Goal

Host permanently with a public URL.

### Tasks

* Backend: Railway or Render
* Database: Neon
* Set env vars on the host; never paste an internal DB URL into a local `.env`
* Use external/pooled URL + SSL for connections from outside the platform

### Deliverables

Public HTTPS URL wired to the Meta webhook.

### Learn

* Internal vs external DB URLs (see learning.md)
* Production env-var debugging (confirm link/env before blaming app logic)

---

# Phase 12 — Documentation

## Goal

Make the project reusable and pitch-ready.

### Files

```text
README.md
learning.md
project_state.md
schema.md
```

### Deliverables

Complete developer + handoff documentation.

---

# Definition of Done

A citizen can register and track a complaint over WhatsApp in natural language;
an admin can view, filter, and update it; status changes notify the citizen — all
live on a public URL, with the citizen installing nothing.

Phases 0–9 are the validatable MVP. 10–12 are polish + ship.
