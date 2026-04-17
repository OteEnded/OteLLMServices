# Backend

Fastify backend for Ote's LLM Services.

## What It Does

- Boots a Fastify server with plugin-based registration.
- Serves the built frontend from `public/dist`.
- Exposes the AI runtime under `/api/ai` and keeps the older example API under `/api/template-items`.
- Keeps database support optional through `config.json`.
- Preserves logging, cron, websocket, and Sequelize starter structure from the original Fastify template.

## Run

```bash
npm install
npm run dev
```

PowerShell note:

- If `npm` is blocked on Windows by execution policy, run `npm.cmd install` and `npm.cmd run dev` instead.

Production start:

```bash
npm run start
```

## Config

- Local runtime file: `config.json`
- Shared example file: `config.example.json`

Main sections:

- `app.port`: Fastify port
- `logging`: message, request, and Sequelize query logging
- `database.enabled`: turn DB integration on or off
- `database.sync`: Sequelize sync behavior
- `database.seed.force_template_items_sync`: force the example seed set
- `aiService.activeProvider`: active LLM provider
- `aiService.braveSearch`: Brave Search API key and env override name
- `aiService.providers`: provider config for Ollama/OpenAI-compatible backends

## API

AI service:

- `GET /api/ai/meta` (public overview metadata)
- `PATCH /api/ai/config`
- `GET /api/ai/providers/:providerName/models`
- `GET /api/ai/sessions`
- `POST /api/ai/sessions`
- `GET /api/ai/sessions/:sessionId`
- `DELETE /api/ai/sessions/:sessionId`
- `POST /api/ai/sessions/:sessionId/messages`

Other endpoints:

- `GET /api/auth/bootstrap-status`
- `POST /api/auth/bootstrap-admin`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/users`
- `POST /api/users`
- `PATCH /api/users/:userId`
- `GET /api/health`
- `GET /api/template/meta`
- `GET /api/template-items`
- `POST /api/template-items`
- `PATCH /api/template-items/:id`

## Auth And Roles

- Roles are `admin`, `power`, and `member`.
- `admin` can manage users, monitor all ownership-scoped AI data, and change provider/model config.
- `power` can use the AI console with custom provider/model choices, but stays scoped to their own data.
- `member` is scoped to their own data and is forced by the backend onto SiliconFlow `deepseek-ai/DeepSeek-V3.2`.

When the database is enabled for local development, startup auto-ensures two admin test accounts:

- `admin` / `admin`
- `system` / `system`

## Web Search Tooling

The AI runtime exposes Brave-backed search tools:

- `search_web`: search the public web and return result snippets
- `fetch_url_content`: fetch and extract readable page text from a chosen result URL

Brave API key lookup order:

1. `aiService.braveSearch.apiKey` in `Backend/config.json`
2. `BRAVE_API_KEY` environment variable

This keeps Brave search configuration inside the backend runtime instead of depending on an external reference folder.

## Built-In AI Tools

The backend AI runtime currently exposes these core tools:

- `add`: basic numeric addition
- `calculate`: safe arithmetic expression evaluation without `eval`
- `log`: append a message to the backend tool log
- `get_current_time`: current server time with optional timezone formatting
- `parse_json`: parse a JSON string into structured data
- `stringify_json`: format structured data as JSON
- `set_memory`: store a durable key-value memory entry in PostgreSQL (optional `namespace`)
- `get_memory`: fetch a durable memory entry by exact key (optional `namespace`)
- `list_memories`: list stored memories with optional `namespace`/`prefix` filters
- `search_memory`: search durable memory entries by partial key/value text with fuzzy-ish ranking
- `delete_memory`: remove a durable memory entry by key
- `upsert_memory_fact`: store a structured durable fact as `(subject, attribute, value)` with unique `(subject, attribute)` upsert
- `get_memory_facts`: retrieve structured facts by subject, attribute, or fuzzy query (at least one filter required)
- `delete_memory_fact`: remove a structured fact by id or subject+attribute pair
- `get_service_overview`: inspect runtime/provider/database state
- `list_template_items`: list example DB-backed template items
- `create_template_item`: create an example template item
- `update_template_item`: update an example template item
- `search_web`: Brave-backed public web search
- `fetch_url_content`: fetch readable content from a public URL

## Database Notes

- When `database.enabled` is `false`, the server still runs and serves the frontend.
- DB-backed example routes return setup guidance until the database is enabled and configured.
- The long-term AI memory tools depend on the database and use two tables in the project schema: `ai_memories` for free-form key-value entries (with `namespace::key` composite key) and `ai_memory_facts` for structured `(subject, attribute, value)` triples with a unique `(subject, attribute)` index.
- The example model is `TemplateItems`, intended to be replaced by your real project models.

Reset and reseed the example table:

```bash
npm run db:reset-seed
```

## Frontend Integration

- Vite builds into `Backend/public/dist`.
- Any non-API route falls back to the frontend `index.html`.
- This lets Fastify serve both API and production frontend from one deployable backend.
