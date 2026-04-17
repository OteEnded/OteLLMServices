# Ote' LLM Services

OteLLMServices is a Fastify + React workspace for running a tool-using AI service with authenticated users, PostgreSQL-backed session and memory state, and a browser console for end-to-end testing.

## Current Capabilities

- Public overview page at `/`
- Auth-gated AI console at `/items`
- Cookie-based auth with `admin`, `power`, and `member` roles
- PostgreSQL-backed AI sessions, key-value memory, and structured memory facts
- Tool-calling runtime with provider abstraction
- Brave-backed web search plus readable page fetch
- Admin monitoring of user-owned sessions and memory

## Role Model

- `admin`: full access, including user management, ownership filters, and provider/model control
- `power`: normal scoped AI usage plus provider/model control
- `member`: normal scoped AI usage only; backend forces SiliconFlow `deepseek-ai/DeepSeek-V3.2`

Local development startup also ensures two admin users when the database is enabled:

- `admin` / `admin`
- `system` / `system`

## Repository Layout

```text
Backend/
  app/
  database/
  lib/
  public/
  scripts/
  config.example.json
  server.js

Frontend/
  public/
  src/
  package.json
  vite.config.ts

AI_CarryOn.md
AI_ProgressTracking.md
Claude_Assigned.md
Claude_CarryOn.md
```

## Quick Start

PowerShell note:

- If `npm` is blocked by execution policy, use `npm.cmd` instead.

### 1. Install dependencies

```bash
cd Backend
npm install
cd ../Frontend
npm install
```

### 2. Create local backend config

```powershell
cd Backend
Copy-Item config.example.json config.json
```

Then fill in:

- `auth.sessionSecret`
- `database.connection` when using PostgreSQL
- `aiService.braveSearch.apiKey` or `BRAVE_API_KEY`
- provider API keys in `aiService.providers.*.apiKey` or environment variables

`Backend/config.json` is intentionally git-ignored and should remain local-only.

### 3. Run the app

Backend:

```bash
cd Backend
npm run dev
```

Frontend:

```bash
cd Frontend
npm run dev
```

### 4. Build the frontend for Fastify hosting

```bash
cd Frontend
npm run build
```

This outputs into `Backend/public/dist`, which is also git-ignored.

## Main Endpoints

Public:

- `GET /api/ai/meta`

Auth:

- `GET /api/auth/bootstrap-status`
- `POST /api/auth/bootstrap-admin`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

Admin user management:

- `GET /api/users`
- `POST /api/users`
- `PATCH /api/users/:userId`

AI service:

- `GET /api/ai/sessions`
- `POST /api/ai/sessions`
- `GET /api/ai/sessions/:sessionId`
- `PATCH /api/ai/sessions/:sessionId`
- `DELETE /api/ai/sessions/:sessionId`
- `POST /api/ai/sessions/bulk-delete`
- `POST /api/ai/sessions/:sessionId/suggest-title`
- `POST /api/ai/sessions/:sessionId/messages`
- `GET /api/ai/memory`
- `POST /api/ai/memory/process-add`
- `POST /api/ai/memory/delete`
- `GET /api/ai/providers/:providerName/models`
- `PATCH /api/ai/config`

## Publish Safety

This repository is prepared to avoid committing local-only state:

- `Backend/config.json` is ignored
- backend logs are ignored
- backend session files are ignored
- built frontend assets are ignored
- `node_modules` is ignored
- `.history`, `.claude`, and editor-local folders are ignored

Before pushing, verify that no secrets were copied into tracked files such as README examples or frontend runtime config.

## Validation Status

Rechecked on 2026-04-17:

- frontend build succeeds
- backend boots successfully
- `admin` and `system` dev admins are ensured in the DB
- `power` can choose custom provider/model settings
- `member` is forced to SiliconFlow `deepseek-ai/DeepSeek-V3.2`

## Notes

- The project still contains `template_items` example routes as a lightweight backend sample.
- AI continuity and delegation docs remain in the repository because the project is being actively developed with AI-assisted handoff.
