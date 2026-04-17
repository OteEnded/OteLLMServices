# Frontend

React + Vite frontend for Ote's LLM Services.

## What It Does

- Loads runtime config from `public/config.json` with fallback to `public/config.example.json`.
- Uses React Router for a small starter UI.
- Talks to the Fastify AI API and related metadata/session endpoints.
- Builds directly into `../Backend/public/dist` for Fastify to serve.

## Run

```bash
npm install
npm run dev
```

PowerShell note:

- If `npm` is blocked on Windows by execution policy, run `npm.cmd install`, `npm.cmd run dev`, and `npm.cmd run build` instead.

Build for backend hosting:

```bash
npm run build
```

## Starter Pages

- `/`: overview and runtime status
- `/items`: AI console for authenticated chat, session management, memory tools, and role-aware provider/model controls

## Config

Runtime config shape:

```json
{
  "app": {
    "name": "Ote's LLM Services",
    "subtitle": "Fastify hosts the agent runtime, API routes, session memory, and the local test console."
  },
  "api": {
    "base_url": ""
  }
}
```

Use `api.base_url` when the frontend should call a different backend origin in development or deployment.

The deployed config currently points to `https://llmservices.otenization.com` for remote testing.

## AI Console Notes

The `/items` page currently supports:

- authenticated access for the AI console while the overview page stays public
- switching provider and model for `admin` and `power`
- hiding or disabling provider/model selection for `member`, who is fixed to the backend default model
- listing, creating, loading, and deleting sessions
- sending chat messages to the live AI runtime
- rendering assistant replies as Markdown by default when they appear to be Markdown, with a per-message toggle back to plain text
- showing assistant thinking content above the final answer when the provider returns reasoning text
- inspecting tool traces
- using an assistant that can search the web and fetch a selected page when current information is needed
- using backend tools for safe math, current time lookups, JSON parsing/stringifying, example database actions, and two-layer DB-backed long-term memory (free-form key-value with optional namespace plus structured `(subject, attribute, value)` facts) with list/search/delete support