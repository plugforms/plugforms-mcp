# @plugforms/mcp

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-plugforms-plugforms-mcp-690ec4ee/badge.svg)](https://www.tensorblock.co/mcp/servers/github-plugforms-plugforms-mcp-690ec4ee)

Official MCP server for **PlugForms** — by AI Business Box. Gives any AI agent
(Claude, ChatGPT, Cursor, ...) 4 tools that take a site from "no lead form" to
"working form + instant alerts + Lead Inbox + AI-search files" in under a minute.

- npm: https://www.npmjs.com/package/@plugforms/mcp
- GitHub: https://github.com/plugforms/plugforms-mcp
- Product: https://plugforms.com

## Run it

```bash
npx -y @plugforms/mcp
```

## The 4 tools

| Tool | What it does |
|------|--------------|
| `create_site` | Provisions a PlugForms site in ~2 seconds (zero-click: no signup, no captcha, no credit card). Returns `site_id`, `api_key`, `form_endpoint`, `inbox_url`, next steps, and a copy-paste HTML form snippet. |
| `get_form_snippet` | Returns the copy-paste-ready HTML lead form for a site (spam-protected, with "How did you find us?" attribution). |
| `generate_ai_files` | Generates `/llms.txt`, `/ai-info.html` and crawler-friendly `robots.txt` (JSON-LD-style structured facts, GPTBot/ClaudeBot/PerplexityBot/Google-Extended explicitly Allowed), ready to commit to the site repo. |
| `list_leads` | Lists leads: name, email, phone, message, attribution, status (New/Contacted/Won). |

Design rules (the 4 "bot-effortless" rules):
1. **Zero-click signup/provisioning** — `create_site` needs no account.
2. **Deterministic JSON outputs** — the API returns stable JSON; the server renders it deterministically.
3. **Clear copy-paste snippets** — every response includes paste-ready artifacts.
4. **Self-documenting schemas** — every tool parameter carries a `.describe()`.

## Setup

```jsonc
// claude_desktop_config.json / mcp config
{
  "mcpServers": {
    "plugforms": {
      "command": "node",
      "args": ["/absolute/path/to/plugforms-mcp/index.mjs"],
      "env": {
        "PLUGFORMS_BASE": "https://plugforms.com", // optional, this is the default
        "PLUGFORMS_API_KEY": "<site api_key>"               // optional; per-tool api_key arg overrides
      }
    }
  }
}
```

Requires Node >= 18 (uses global `fetch`). Install deps with `npm install`.

## Typical flow

1. `create_site` with `{ "name": "Portfolio Homes NW", "domain": "portfoliohomesnw.com", "business_facts": {...}, "notify_target": "you@example.com" }`
2. Paste the returned `form_snippet` into the site.
3. `generate_ai_files`, commit the three files to the site repo.
4. `list_leads` whenever you want the inbox contents (also browsable at `inbox_url`).

## Local verification

```bash
node verify.mjs
```

Spawns the real server over stdio, asserts `initialize` + `tools/list` returns
exactly the 4 tools with self-documenting schemas, then calls all four tool
handlers against a local mock of the PlugForms API spec (see
`netlify/functions/plugforms.mjs` in the parent site repo: `/api/sites`,
`/api/form-snippet/:id`, `/api/ai-files/:id`, `/api/leads/:id`) — including the
error paths (unknown site → error with `how_to_fix`). Exits 0 only if every
check passes.

## License

MIT — AI Business Box.
