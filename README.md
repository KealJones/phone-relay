# phone-relay

Lets Claude drive a real browser tab on a phone (built for iPhone Safari) live: run JavaScript, read the page,
tap, type, take screenshots, read the console, and show you a message card with a reply box. Made to test
WebGPU models on the actual device instead of a desktop emulation, which doesn't have the phone's memory or GPU limits.

One Cloudflare Worker, `worker.js`, with no build step:

- **`/p/<PAGE_KEY>`** is the page you open on the phone. A full-screen iframe ("stage") holds whatever Claude
  loads, and a bar shows the connection and a Keep awake button. Add `?coi=1` for a cross-origin isolated page.
- **`/agent.js?k=<PAGE_KEY>`** is the in-page agent. It connects to `/ws`, runs commands and sends console
  output back. Any page can load it with a script tag.
- **`/ws`** is the WebSocket. A Durable Object (`Hub`) keeps the connected tabs, each tab's last 1000 log lines and
  the commands waiting for an answer.
- **`/mcp/<MCP_KEY>`** is the MCP server (JSON-RPC over POST). Add it as a custom connector. Tools: `list_devices`,
  `page_url` (the phone link, so a session can hand it out), `device_info`, `run_js`, `snapshot`, `click`, `type`, `screenshot` (html2canvas), `set_html`, `open_url`,
  `reload`, `say`, `status`, `get_logs`.
- **`/run.js`** serves `run_js` code as a script, for pages whose CSP blocks eval.
- **Everything else** mirrors `MIRROR_ORIGIN` (optional) with the agent injected, so your own site runs top-level
  on the relay's origin with the relay attached. That's the way to test a real app, not just a page in the iframe:
  `https://phone-relay.<you>.workers.dev/some/path` loads `MIRROR_ORIGIN/some/path`. Unset, those paths are 404.

## Deploy

```sh
npx wrangler deploy
npx wrangler secret put MCP_KEY    # any long random string
npx wrangler secret put PAGE_KEY   # another one
```

To mirror a site, set `MIRROR_ORIGIN` under `[vars]` in `wrangler.toml` (for example `https://example.com`).
The mirror strips the site's CSP header and adds `'unsafe-eval'` to a CSP meta tag so `run_js` works, so point it
only at a site you own.

Then add `https://phone-relay.<you>.workers.dev/mcp/<MCP_KEY>` as a connector. On the phone, open
`/p/<PAGE_KEY>` and keep Safari in front.

## Things to know

- Both keys are the only access control. Anyone with the MCP URL can run code in your phone's tab; anyone with the
  page key can connect a tab or run code through `/run.js`.
- If the phone locks or Safari goes to the background, the tab goes offline until it's in front again. iOS also
  kills tabs that use too much memory. `get_logs` flags a reload that wasn't asked for.
- `say` puts a card over the page. `status` sets a progress strip (step n of m, keep this tab open, done) that stays
  up without blocking the page.
- The page has a **Message Claude** button while it's connected. The relay can't wake an idle session, so messages
  (and `say` replies) wait at the relay and get attached to Claude's next tool result, whatever the tool. The phone
  shows when each one was delivered. They're also logged with `src: "user"`.
- Every tool call shows on the phone as it happens: a dot and a line say what Claude is doing right now (running
  code, reading the page, waiting on logs) or how long it's been quiet. Tap it for the last 20 steps with timings.
  The relay only sees tool calls, so thinking or work elsewhere just shows as quiet.
- A page on the relay's own origin opened in the stage (a mirror page) doesn't start a second connection; the page
  around it drives it. If another tab takes over the same connection, the old one stops retrying until it's in front.
- `node test.mjs` checks the status, message and activity logic.
