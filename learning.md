# Samadhan AI — Learning Log

Format: Issue → Cause → Fix → Lesson. Append only; never overwrite.

---

## Carried over from Nexus API (pre-emptive — applies here too)

### tsx over ts-node for ESM + TypeScript

Issue → ESM `import` + TypeScript scripts failing to run on recent Node.

Cause → `ts-node --esm` doesn't reliably remap `.js` specifiers to `.ts` source on
Node 22+ ESM loader hooks.

Fix → Use `tsx` for both `dev` (`tsx watch`) and `start`. Remove ts-node.

Lesson → For ESM + TS + Node 22+, default to `tsx`.

### package.json type must match tsconfig

Issue → ESM `import` syntax won't compile.

Cause → tsconfig is ESM (`module: nodenext`, `verbatimModuleSyntax`) but
`package.json` `"type"` is `commonjs`. Also missing `@types/*` pushes you toward
`require()`.

Fix → Set `"type": "module"`, install `@types/*`, mark type-only imports with
`import type`.

Lesson → tsconfig module settings and `package.json` `"type"` must agree.

### Windows: test with PowerShell, not Bash/WSL

Issue → `curl http://localhost:3000/...` from Bash returns disconnected/500 while the
browser works fine.

Cause → Bash runs in WSL; its `localhost` is the WSL loopback, which can't reach
Windows-native Postgres/Node.

Fix → Test local servers/DB with the PowerShell tool and `curl.exe` (PowerShell's
`curl` is an alias for `Invoke-WebRequest` — use `curl.exe` for real curl).

Lesson → On Windows, use PowerShell for testing local servers/DB. Bash is for files
and scripts only.

### Always use $1, $2 placeholders in pg

Issue → Tempting to build SQL strings with the values inline.

Cause → Inline values let Postgres confuse data with commands → SQL injection.

Fix → Send SQL text and values separately: `pool.query("... $1, $2", [a, b])`.

Lesson → Never paste input into a SQL string. Placeholders + values array, always.

### api_keys is its own table

Issue → Why not just an `api_key` column on `workspaces`?

Cause → A column allows only one key, no independent revoke/rotate.

Fix → Separate `api_keys` table with `workspace_id` FK. Generate with
`crypto.randomBytes(32).toString("hex")`. Bootstrap route (`POST /workspaces`) must be
declared BEFORE `router.use(requireApiKey)`.

Lesson → Give a value its own table when it needs multiplicity or an independent
lifecycle.

### Internal vs external DB URLs on managed hosts

Issue → DB connects on the platform but `/health/db` fails locally / in pgAdmin.

Cause → Hosts (Render/Neon) expose an internal URL (works only inside their network)
and an external URL (reachable outside, needs SSL). The internal one fails silently
from your machine.

Fix → Use the internal/pooled URL in host env vars; use the external/direct URL +
SSL for local and pgAdmin. Never paste the internal URL into a local `.env`.

Lesson → Match the URL to where the code runs. Two URLs exist for a reason.

### Confirm deploy linkage before blaming env vars

Issue → "Internal server error" after deploy; DB not connecting.

Cause → CLI not linked to the project, so env vars never reach the function.

Fix → Link the project first (e.g. `vercel link`), verify env (`vercel env ls`),
then redeploy. Same idea on any host: confirm linkage/env before debugging app logic.

Lesson → The first deploy-debugging step is "is the project linked and are the env
vars actually there?" — not "add the env var again."

---

## New entries (this project)

### Seed parent tables before testing FK-dependent inserts

Issue → `POST /api/chat` returned FK violation: `messages_workspace_id_fkey`.

Cause → `workspaces` table was empty; `workspace_id = 1` didn't exist yet.

Fix → Created `src/db/seed.ts` and ran it once to insert the default workspace before
hitting any endpoint that writes to `messages` or `complaints`.

Lesson → Any table with a FK to `workspaces` (or any other parent) will fail silently
until the parent row exists. Seed parent tables as part of first-run setup.

---

### PowerShell 5.1 does not support `&&` as a statement separator

Issue → Chained `npm install openai && npm uninstall @anthropic-ai/sdk` caused a parser
error in PowerShell.

Cause → `&&` is a pipeline-chain operator added in PowerShell 7+. Windows ships with
PowerShell 5.1 by default.

Fix → Run the commands separately, or chain with `;` (always runs next command) or
`if ($?) { ... }` (runs only on success).

Lesson → Never use `&&` in PowerShell unless you've confirmed version ≥ 7.

---

### curl.exe body in PowerShell: use a temp file, not inline strings

Issue → Passing JSON inline via `-d '{"key":"val"}'` caused a SyntaxError on the
server even with single quotes.

Cause → PowerShell processes single-quoted strings before handing them to native
executables; curly braces and special chars get mangled.

Fix → Write the JSON to a temp file with `Set-Content ... -Encoding utf8` and pass it
as `--data-binary "@$env:TEMP\file.json"`.

Lesson → For curl.exe in PowerShell, always use a file for the request body.

---

### curl.exe in PowerShell fails for external APIs — use Invoke-RestMethod

Issue → `curl.exe --data-binary "@file"` kept returning `messaging_product is required`
from the Meta API even though the JSON file was correct.

Cause → `Set-Content -Encoding utf8` in PowerShell 5.1 writes a UTF-8 BOM; curl.exe
sends it as-is, making the JSON invalid from the server's perspective. Even without BOM,
curl.exe has quirks with PowerShell string expansion and file path handling for external
HTTPS APIs.

Fix → Use `Invoke-RestMethod` with a hashtable for headers and a string body. It handles
encoding correctly and works natively.

Lesson → For testing external APIs (Meta, OpenAI, etc.) from PowerShell, prefer
`Invoke-RestMethod`. Reserve `curl.exe` for local server testing only.

---

### OpenAI tool_calls union type requires a type guard

Issue → TypeScript error on `toolCall.function` — property does not exist on type
`ChatCompletionMessageCustomToolCall`.

Cause → `tool_calls` is typed as an array of a union that includes
`ChatCompletionMessageCustomToolCall`, which has no `.function` property.

Fix → Add `if (toolCall.type !== "function") continue;` before accessing `.function`.

Lesson → When iterating OpenAI `tool_calls`, always guard on `type === "function"` to
narrow the union and satisfy TypeScript.
