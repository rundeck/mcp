/**
 * MCP App (ui:// resource) that renders Rundeck cards inside the chat: a job
 * card (options + Run), an execution card (status + log tail, auto-refresh) and
 * a runners list. One page for all three; the tool result's
 * `structuredContent.kind` picks the view. No external requests: data comes
 * from the host and actions go back through it, using the MCP Apps SDK
 * (`App` from @modelcontextprotocol/ext-apps). The browser code lives in
 * card-app/ and is bundled by scripts/build-card.mjs.
 */
import { CARD_SCRIPT } from "./card-app/bundle.gen.js";

const STYLE = `
:root{--bg:transparent;--card:#fff;--fg:#1f2328;--muted:#656d76;--line:#d0d7de;--accent:#0969da;--ok:#1a7f37;--bad:#cf222e;--run:#9a6700;--chip:#f6f8fa}
@media (prefers-color-scheme:dark){:root{--card:#161b22;--fg:#e6edf3;--muted:#8d96a0;--line:#30363d;--accent:#4493f8;--ok:#3fb950;--bad:#f85149;--run:#d29922;--chip:#21262d}}
*{box-sizing:border-box}html,body{background:var(--card)}body{margin:0;color:var(--fg);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:0 0 10px}.card:last-child{margin-bottom:0}
.top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
h1{font-size:15px;margin:0 0 2px;font-weight:600}.sub{color:var(--muted);font-size:12px}
.desc{margin:8px 0 0;color:var(--muted)}a{color:var(--accent);cursor:pointer;text-decoration:none}
.badge{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:12px;white-space:nowrap}
.dot{width:8px;height:8px;border-radius:50%;background:var(--muted)}.ok .dot{background:var(--ok)}.bad .dot{background:var(--bad)}.run .dot{background:var(--run)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.chip{background:var(--chip);border:1px solid var(--line);border-radius:6px;padding:1px 8px;font-size:12px;font-family:ui-monospace,Menlo,monospace}
table{width:100%;border-collapse:collapse;margin-top:10px}td{padding:4px 0;vertical-align:middle}td.k{color:var(--muted);width:34%;font-size:13px}
input,select{width:100%;font:inherit;color:var(--fg);background:var(--chip);border:1px solid var(--line);border-radius:6px;padding:4px 8px}
.actions{display:flex;gap:8px;margin-top:12px;align-items:center}
button{font:inherit;border-radius:6px;border:1px solid var(--line);background:var(--chip);color:var(--fg);padding:5px 14px;cursor:pointer;white-space:nowrap;flex:none}
button.link{background:none;border:0;padding:0;color:var(--accent)}button.link:focus-visible{outline:2px solid var(--accent);outline-offset:2px}button.primary{background:var(--accent);border-color:var(--accent);color:#fff}button:disabled{opacity:.5;cursor:default}
pre{background:var(--chip);border:1px solid var(--line);border-radius:6px;padding:8px;margin:10px 0 0;max-height:220px;overflow:auto;font:12px/1.4 ui-monospace,Menlo,monospace;white-space:pre-wrap}
.err{color:var(--bad);font-size:13px;margin-top:8px}.empty{color:var(--muted)}
`;

export const CARD_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${STYLE}</style></head><body><div id="root"><div class="card empty">Loading…</div></div>
<script>${CARD_SCRIPT}</script></body></html>`;
