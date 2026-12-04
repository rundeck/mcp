/**
 * Pure HTML renderers for the Rundeck card (no DOM access), so they can be
 * unit-tested in Node. main.ts wires them to the page and to the MCP Apps host.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
export type CardData = Record<string, any>;

export function esc(s: unknown): string {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Status → badge colour. Negative states first: "Unhealthy" contains "healthy". */
export function cls(status: unknown): "bad" | "ok" | "run" | "" {
  const st = String(status || "").toLowerCase();
  if (/fail|abort|unhealthy|timedout|error|disconnect|never|inactive|offline/.test(st)) return "bad";
  if (/succeed|healthy|^ok$|connected|active|online/.test(st)) return "ok";
  if (/run|schedul|queued|pending/.test(st)) return "run";
  return "";
}

export function badge(status: unknown): string {
  return `<span class="badge ${cls(status)}"><span class="dot"></span>${esc(status || "unknown")}</span>`;
}

export function link(url: unknown, text?: string): string {
  // A native button (keyboard-focusable); main.ts opens the URL through the host.
  return url ? `<button type="button" class="link" data-url="${esc(url)}">${esc(text || "Open in Rundeck")} ↗</button>` : "";
}

/** First paragraph of a job/runner description. */
export function summary(text: unknown): string {
  return String(text || "").split(/\n\s*---\s*\n|\n\s*\n/)[0].trim();
}

export function isRunning(status: unknown): boolean {
  return /running|scheduled|queued/i.test(String(status || ""));
}

function optionInput(o: CardData): string {
  const name = esc(o.name);
  // The option name labels the control for screen readers (the table cell is not a <label>).
  const label = ` aria-label="${name}"`;
  const placeholder = o.required ? "required" : "optional";
  // Secure options are always a password field, even with enforced choices: their value must never be shown.
  if (o.secure) {
    return `<input data-opt="${name}"${label} data-secure="1" type="password" autocomplete="off" value="" placeholder="${placeholder}">`;
  }
  if (o.enforced && Array.isArray(o.values) && o.values.length) {
    const multi = !!o.multivalued;
    const delim = o.delimiter || ",";
    const selected = multi ? String(o.value || "").split(delim) : [String(o.value || "")];
    // An optional single-value option keeps an empty choice so it can stay unset.
    const empty = !multi && !o.required ? `<option value=""${o.value ? "" : " selected"}></option>` : "";
    const opts = o.values
      .map((v: unknown) => `<option value="${esc(v)}"${selected.includes(String(v)) ? " selected" : ""}>${esc(v)}</option>`)
      .join("");
    return `<select data-opt="${name}"${label}${multi ? ` multiple data-delim="${esc(delim)}"` : ""}>${empty}${opts}</select>`;
  }
  return `<input data-opt="${name}"${label} value="${esc(o.value || "")}" placeholder="${placeholder}">`;
}

export function jobHtml(d: CardData): string {
  const rows = (d.options || [])
    .map((o: CardData) => `<tr><td class="k">${esc(o.name)}${o.required ? " *" : ""}</td><td>${optionInput(o)}</td></tr>`)
    .join("");
  const last = d.lastExecution
    ? `<div class="sub" style="margin-top:8px">Last run: ${badge(d.lastExecution.status)} ${esc(d.lastExecution.date || "")} ${link(d.lastExecution.permalink, "#" + d.lastExecution.id)}</div>`
    : "";
  return (
    `<div class="card"><div class="top"><div><div class="sub">${esc(d.project)}${d.group ? " · " + esc(d.group) : ""}</div><h1>${esc(d.name)}</h1></div><span class="badge">Rundeck job</span></div>` +
    (d.description ? `<p class="desc">${esc(summary(d.description))}</p>` : "") +
    (rows ? `<table>${rows}</table>` : "") +
    last +
    `<div class="actions"><button class="primary" id="run">Run job</button>${link(d.permalink)}</div><div class="err" id="err"></div></div>`
  );
}

/**
 * Chat message used only when the host cannot call tools from the card. Secure
 * values are never included, and the instance tag lets run_job reject a stale card.
 */
export function runPrompt(d: CardData, opts: Record<string, string>, secure: Set<string>): string {
  const label = Object.keys(opts)
    .map((k) => `${k}=${secure.has(k) ? "(secure, not shown)" : opts[k]}`)
    .join(", ");
  return (
    `Yes, run the Rundeck job ${d.project} → ${d.group ? d.group + "/" : ""}${d.name} (job_id ${d.id})` +
    (label ? ` with ${label}` : "") +
    "." +
    (d.instance ? ` Pass instance "${d.instance}" to run_job.` : "")
  );
}

export function executionHtml(d: CardData): string {
  return (
    `<div class="card"><div class="top"><div><div class="sub">${esc(d.project)} · execution #${esc(d.id)}</div><h1>${esc(d.title || "Execution")}</h1></div>${badge(d.status)}</div>` +
    "<table>" +
    (d.node ? `<tr><td class="k">Node</td><td><span class="chip">${esc(d.node)}</span></td></tr>` : "") +
    (d.user ? `<tr><td class="k">Started by</td><td>${esc(d.user)}</td></tr>` : "") +
    (d.duration ? `<tr><td class="k">Duration</td><td>${esc(d.duration)}</td></tr>` : "") +
    "</table>" +
    (d.log ? `<pre>${esc(d.log)}</pre>` : "") +
    `<div class="actions"><button id="refresh">${isRunning(d.status) ? "Refreshing…" : "Refresh"}</button>${link(d.permalink)}</div></div>`
  );
}

export function runnersHtml(d: CardData): string {
  const cards = (d.runners || [])
    .map((r: CardData) => {
      const rows =
        (r.projects && r.projects.length
          ? `<tr><td class="k">Projects</td><td>${r.projects.map((p: unknown) => `<span class="chip">${esc(p)}</span>`).join(" ")}</td></tr>`
          : "") +
        (r.node ? `<tr><td class="k">Node filter</td><td><span class="chip">name: ${esc(r.node)}</span></td></tr>` : "") +
        (r.details || []).map((x: [string, string]) => `<tr><td class="k">${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join("");
      return (
        `<div class="card"><div class="top"><div><div class="sub">Rundeck runner</div><h1>${esc(r.name)}</h1></div>${badge(r.status)}</div>` +
        (r.description ? `<p class="desc">${esc(summary(r.description))}</p>` : "") +
        (r.tags && r.tags.length ? `<div class="chips">${r.tags.map((t: unknown) => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : "") +
        (rows ? `<table>${rows}</table>` : "") +
        "</div>"
      );
    })
    .join("");
  return (
    cards ||
    '<div class="card"><h1>No runners found</h1><p class="desc">No runners are visible in this project. Runners need Rundeck Enterprise.</p></div>'
  );
}

export function cardHtml(d: CardData | undefined): string | undefined {
  if (!d) return undefined;
  if (d.kind === "job") return jobHtml(d);
  if (d.kind === "execution") return executionHtml(d);
  if (d.kind === "runners") return runnersHtml(d);
  return '<div class="card empty">Nothing to show.</div>';
}
