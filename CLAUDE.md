# Samadhan AI

## Project

WhatsApp-first citizen-complaint platform. Citizens register and track complaints by
texting; an AI assistant handles intake; admins manage everything from a dashboard.

Stack:

* Node.js
* TypeScript (ESM, tsx)
* Express
* PostgreSQL on Neon
* pgAdmin
* pg
* Anthropic SDK (claude-sonnet-4-6, tool use)
* Meta WhatsApp Cloud API

No ORM.

## Roadmap

* Full phased plan lives in `roadmap.md`. Read it before implementing.
* Build ONE phase per session. Do not run ahead.
* Ask for any keys/credentials you need before starting a phase.
* Do not substitute the stack.

## Working Style

* Fix first, explain second.
* Keep explanations concise.
* Use simple language.
* Prefer simple solutions.

## Learning

When a mistake, bug, or new concept appears:

* Append to learning.md
* Never overwrite previous entries

Format:

Issue → Cause → Fix → Lesson

## Documentation

Keep updated:

* README.md
* learning.md
* project_state.md
* schema.md

## Context Management

When requested:

* Update project_state.md
* Generate handoff summary
* Suggest starting a fresh session

## Known Environment (carried over — do not relearn)

* Windows machine: test local servers/DB with the PowerShell tool and `curl.exe`,
  NOT the Bash tool — Bash runs in WSL and its `localhost` can't reach Windows-native
  Postgres/Node.
* Use `tsx`, not `ts-node`, for ESM + TypeScript.
* `package.json` `"type": "module"` must match the tsconfig module settings.
* Neon needs SSL. App uses the pooled URL; pgAdmin and migrations use the direct URL.
* Never paste a platform-internal DB URL into a local `.env` — it fails silently.
* Debug DB issues by hitting `/health/db` first before touching app logic.

## End explanations with a Confucius quote.
