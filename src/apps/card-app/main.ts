/**
 * Browser entry of the Rundeck card. Bundled by scripts/build-card.mjs into the
 * ui://rundeck/card page; talks to the host through the MCP Apps SDK (`App`).
 * Not imported by the server.
 */
import { App } from "@modelcontextprotocol/ext-apps";
import { cardHtml, isRunning, runPrompt, type CardData } from "./view.js";

const root = document.getElementById("root")!;
const app = new App({ name: "rundeck-cards", version: "0.2.0" }, {}, { autoResize: true });
let timer: ReturnType<typeof setTimeout> | undefined;

/** A tool result marked isError is the tool's answer (nothing more to try); a thrown error means the call itself failed. */
class ToolError extends Error {}

async function callTool(name: string, args: Record<string, unknown>): Promise<CardData | undefined> {
  const r = await app.callServerTool({ name, arguments: args });
  if (r.isError) {
    const first = r.content?.[0];
    throw new ToolError(first && first.type === "text" ? first.text : "Tool error");
  }
  return r.structuredContent as CardData | undefined;
}

function render(d: CardData | undefined): void {
  const html = cardHtml(d);
  if (html === undefined || !d) return;
  root.innerHTML = html;
  root.querySelectorAll<HTMLElement>("[data-url]").forEach((a) => {
    a.onclick = () => void app.openLink({ url: a.getAttribute("data-url")! }).catch(() => undefined);
  });
  if (d.kind === "job") wireJob(d);
  if (d.kind === "execution") wireExecution(d);
}

function readOptions(): { opts: Record<string, string>; secure: Set<string> } {
  const opts: Record<string, string> = {};
  const secure = new Set<string>();
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-opt]").forEach((el) => {
    const name = el.getAttribute("data-opt")!;
    if (el.hasAttribute("data-secure")) secure.add(name);
    const value =
      el instanceof HTMLSelectElement && el.multiple
        ? Array.from(el.selectedOptions, (o) => o.value).join(el.getAttribute("data-delim") || ",")
        : el.value;
    if (value !== "") opts[name] = value;
  });
  return { opts, secure };
}

function wireJob(d: CardData): void {
  const button = document.getElementById("run") as HTMLButtonElement;
  const err = document.getElementById("err")!;
  button.onclick = async () => {
    button.disabled = true;
    button.textContent = "Starting…";
    const { opts, secure } = readOptions();
    const args: Record<string, unknown> = { job_id: d.id, options: opts };
    if (d.instance) args.instance = d.instance;
    try {
      render(await callTool("run_job", args));
    } catch (e) {
      if (e instanceof ToolError) {
        button.disabled = false;
        button.textContent = "Run job";
        err.textContent = e.message;
        return;
      }
      // Only here the host could not call the tool at all, so nothing was started: hand it to chat.
      const prompt = runPrompt(d, opts, secure);
      try {
        await app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] });
        button.textContent = "Sent to chat";
      } catch {
        button.disabled = false;
        button.textContent = "Run job";
        err.textContent = "This app cannot run tools from the card. Reply in chat: " + prompt;
      }
    }
  };
}

function wireExecution(d: CardData): void {
  (document.getElementById("refresh") as HTMLButtonElement).onclick = () => poll(d.id, d.instance, 0);
  clearTimeout(timer);
  if (isRunning(d.status)) timer = setTimeout(() => poll(d.id, d.instance, 0), 3000);
}

function poll(id: unknown, instance: string | undefined, fails: number): void {
  const args: Record<string, unknown> = { execution_id: String(id) };
  if (instance) args.instance = instance;
  callTool("execution_status", args)
    .then(render)
    .catch((e) => {
      // Keep polling through transient failures (backing off), but stop once the card's instance is gone.
      if (e instanceof ToolError && /different Rundeck instance/.test(e.message)) return;
      clearTimeout(timer);
      if (fails < 10) timer = setTimeout(() => poll(id, instance, fails + 1), Math.min(30000, 3000 * 2 ** fails));
    });
}

app.ontoolresult = (params) => render(params.structuredContent as CardData | undefined);
void app.connect();
