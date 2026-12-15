# StockPilot Inventory & Orders MCP — publish checklist (official MCP Registry + Glama)

Server name (permanent, cannot rename): `io.github.danielpanda19960118/stockpilot-mcp`
npm package: `stockpilot-mcp-server` (check the name is still free on npm before publishing)
Registry: https://registry.modelcontextprotocol.io (preview; metadata only)

## Order matters
npm package first (registry verifies the package carries `mcpName`),
then registry publish, then Glama auto-imports (about hourly), then claim.

## Step 1 — GitHub repo (user, ~2 min)
1. Create public repo `danielpanda19960118/stockpilot-mcp` on github.com.
2. Push this folder (needs a write deploy key added by you, same as
   previous repos) or upload a zip of it.
3. Add the `NPM_TOKEN` secret (repo Settings > Secrets and variables >
   Actions) if you want the included publish workflow to publish to npm.

## Step 2 — npm publish (user account required)
1. Create/log in at npmjs.com (free). Enable 2FA if prompted.
2. Either run the "Publish to npm" workflow (workflow_dispatch, uses the
   `NPM_TOKEN` secret), or on your computer in this folder: `npm login`,
   then `npm publish --access public`.
   (Never paste an npm token in chat; use secure entry or the repo secret.)
3. Verify: https://www.npmjs.com/package/stockpilot-mcp-server shows
   version 1.0.0 and the README.

## Step 3 — Official MCP Registry (user GitHub auth)
1. Install mcp-publisher: download from
   https://github.com/modelcontextprotocol/registry/releases
   (Windows zip) or `brew install mcp-publisher` on Mac.
2. In this folder: `mcp-publisher validate` (checks server.json).
3. `mcp-publisher login github` → open https://github.com/login/device,
   enter the code, authorize. This grants the
   `io.github.danielpanda19960118/*` namespace.
4. `mcp-publisher publish`
5. Verify: registry API search for
   `io.github.danielpanda19960118/stockpilot-mcp` returns the listing.

## Step 4 — Glama (auto + claim)
1. Wait ~1 hour; search glama.ai/mcp/servers for "stockpilot".
   Glama imports from the official registry and also crawls GitHub;
   `glama.json` in the repo root names you as maintainer.
2. Sign in to Glama with GitHub, open the listing, run Claim ownership.
3. Improve grades: MIT license (done), README (done), tool descriptions
   (done). Optional paid Boost later — skip for now.

## Step 5 — Claude / ChatGPT directories (later, needs remote server)
- Claude connectors directory and OpenAI plugin directory accept remote
  HTTPS MCP servers, not local stdio packages. That means hosting this
  server behind a public HTTPS endpoint (e.g. Cloudflare Worker) first.
  Do this only after registry traffic proves demand.

## Listing copy (paste-ready)
- Title: StockPilot Inventory & Orders
- Registry description (<=100 chars): Check stock, low-stock alerts, reorder plans and order fulfilment from products or CSV.
- Website/demo: https://stockpilot-demo-2re.pages.dev
- Funnel line: Free local tools; warehouses, order workflow + team hosting in the StockPilot rental from $299/mo, 14-day paid pilot credited to month one.

## Rules to remember
- Every registry publish needs a NEW version (1.0.1, 1.1.0...); published
  versions are immutable. Bump package.json + server.json together.
- Name cannot be renamed; a new name = a second listing.
- Registry is in preview; data resets are possible before GA.
