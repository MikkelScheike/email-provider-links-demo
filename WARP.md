# WARP.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Commands

- Setup
  - Use Node from `.nvmrc` / `.node-version` (engines: Node 25.2.1).
  - Install deps: `npm install` (CI/build uses `npm ci`).
- Local dev server
  - Start: `npm run dev` (builds public assets, then starts `node server.js`).
  - Open: http://localhost:3000 (configurable via `PORT`, default 3000).
- Build assets
  - `npm run build` copies the public HTML, CSS, JS, favicon, and manifest files into `public/`.
- Production start
  - `npm start` (builds public assets, then starts `node server.js`).
- Linting/formatting
  - Not configured.
- Tests
  - `npm test` builds public assets and runs `node --test`.
- Deploy (Render.com)
  - See `render.yaml`. Build: `npm ci`; Start: `npm start`; Health check: `/api/health`.

## High-level architecture

- Runtime and packaging
  - ESM project (`"type": "module"`). Primary entry is `server.js`; `index.js` imports `./server.js` as a deployment fallback.
  - Key deps: `express` (HTTP/API), `@mikkelscheike/email-provider-links` (email provider detection), `simple-icons` (SVG icons). `esbuild` is present as a devDependency but not used in scripts.

- Server (Express) — `server.js`
  - Static files: Express serves only the `public/` directory. Server source, package metadata, and `node_modules` are not downloadable.
  - API endpoints
    - `POST /api/detect-provider` — accepts a JSON object with an email string, applies a modest per-IP rate limit, calls `getEmailProvider` with server-side defaults, and returns a public result plus a `_meta` block `{ detectionTime, timestamp, libraryVersion }`.
    - `GET /api/icon/:iconName` — returns SVGs for an allowlisted set of icon names. Uses a custom `microsoftoutlook.svg` when iconName is `outlook`/`microsoft`; otherwise maps common names to `simple-icons`. Responses are cached (`Cache-Control: public, max-age=86400`).
    - `GET /api/health` — simple health probe used by Render.
  - Responses include basic security headers, including a content security policy for this demo.
  - Port: `PORT` env var or `3000`.

- Frontend (no framework)
  - Document — `index.html`: signup form UI, loads `styles.css` and `script-api.js`.
  - Behavior — `script-api.js`:
    - Reads the email input and calls `POST /api/detect-provider` with the email only.
    - Escapes untrusted values before writing them into the page, including the behind-the-scenes JSON panel.
    - Renders provider details (including detection method and timing) and provides an “Open inbox” button that opens an HTTPS `loginUrl` in an isolated tab.
    - Fetches provider icons via `GET /api/icon/:iconName` with emoji fallbacks.
    - Handles loading/disabled button states and toggles a “raw response” block.
  - Styling — `styles.css`: layout and component styles for the demo UI.

- Build and deploy
  - Build step copies selected assets to `public/`. The Express server serves only that directory.
  - Render configuration in `render.yaml` defines environment, commands, and health check.

## Important project files

- `package.json` — scripts, dependencies, Node engine.
- `server.js` — Express app and API.
- `index.html`, `styles.css`, `script-api.js` — demo UI.
- `render.yaml` — Render.com service config.
- `microsoftoutlook.svg` — custom Outlook icon used by the icon API.

## Notes for agents

- If you introduce linting, update `package.json` scripts and this file accordingly.
- The server serves static files from `public/`; if you change asset locations, update `npm run build`.
- The icon endpoint relies on a name mapping; add to `SIMPLE_ICON_MAP` and `ICON_ALLOWLIST` in `server.js` when supporting new providers.
