// navigator-chat: AI chat for the Dreamfree Navigator home page.
// Order of work: origin check -> input check -> crisis check (no model call) -> limits ->
// program matching (code, from the verified sheet) -> Claude (Haiku 5.5) -> reply cleaning.
// If anything fails, the visitor gets a guided, no-AI reply. Nothing here stores message text.
import Anthropic from "npm:@anthropic-ai/sdk@1.17.0";
import * as L from "./lib.mjs";

import { AsyncLocalStorage } from "node:async_hooks";
// Comma-separated list of website addresses allowed to use the chat.
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGIN") ?? "https://micevans.github.io").split(",").map((s) => s.trim()).filter(Boolean);
// The request origin for the current request, so each response names the right site.
const requestOrigin = new AsyncLocalStorage();
const CHAT_ENABLED = (Deno.env.get("CHAT_ENABLED") ?? "true") === "true";
const DAILY_CAP = parseInt(Deno.env.get("DAILY_CAP") ?? "1500", 10);
const SHEET_CSV_URL = Deno.env.get("SHEET_CSV_URL") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SALT = Deno.env.get("CHAT_SALT") ?? "change-this-salt";
const MODEL = "claude-haiku-5-5";
const VISITOR_LIMIT = 20;   // AI replies per visitor per hour
const WINDOW_MINUTES = 60;

let sheetCache: { at: number; rows: Record<string, string>[] } | null = null;

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": (requestOrigin.getStore() && ALLOWED_ORIGINS.includes(requestOrigin.getStore() as string) ? requestOrigin.getStore() as string : ALLOWED_ORIGINS[0]),
    "Access-Control-Allow-Headers": "content-type, apikey, authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(), "content-type": "application/json; charset=utf-8" }
  });
}

async function rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(args)
  });
  if (!res.ok) throw new Error(`rpc ${name} failed: ${res.status}`);
  return res.json();
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The verified sheet, cached for five minutes.
async function loadRows(): Promise<Record<string, string>[]> {
  if (sheetCache && Date.now() - sheetCache.at < 5 * 60 * 1000) return sheetCache.rows;
  if (!SHEET_CSV_URL) return [];
  const res = await fetch(SHEET_CSV_URL, { cache: "no-store" });
  if (!res.ok) throw new Error("sheet unavailable");
  const rows = L.parseCsv(await res.text());
  sheetCache = { at: Date.now(), rows };
  return rows;
}

function guidedReply(lang: string, selection: unknown, extra: Record<string, unknown> = {}) {
  const text = lang === "es"
    ? "El asistente no está disponible en este momento. Puedes elegir tus necesidades arriba y ver los programas abajo."
    : "The assistant is taking a break. You can still pick your needs above and see the matches below.";
  return { aiAvailable: false, text, selection, crisis: false, offerNavigator: true, ...extra };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (!ALLOWED_ORIGINS.includes(req.headers.get("origin") ?? "")) return json({ error: "This service is not available from this site." }, 403);
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Send a JSON body." }, 400); }
  const problem = L.validateRequest(body);
  if (problem) return json({ error: problem }, 400);

  const lang = body.lang === "es" ? "es" : "en";
  const selection = L.mergeSelection({ needs: [] }, body.selection || {});
  const latest: string = body.messages[body.messages.length - 1].content;

  // Safety first: fixed script, no model call, no counters.
  if (L.detectCrisis(latest)) return json({ ...L.crisisReply(lang), selection, aiAvailable: true, text: L.crisisReply(lang).text }, 200);

  if (!CHAT_ENABLED) return json(guidedReply(lang, selection, { reason: "disabled" }));

  // Limits: per visitor (hashed) and a rolling daily cap for everyone.
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const ua = req.headers.get("user-agent") ?? "";
  const visitor = await sha256Hex(`${SALT}|${ip}|${ua}`);
  try {
    const okVisitor = await rpc("chat_check_limit", { p_bucket: `v:${visitor}`, p_limit: VISITOR_LIMIT, p_window_minutes: WINDOW_MINUTES });
    if (okVisitor !== true) {
      return json(guidedReply(lang, selection, {
        reason: "visitor_limit",
        text: lang === "es"
          ? "Llegaste al límite del chat por ahora. Puedes seguir viendo los programas arriba. Intenta de nuevo en una hora, o habla con un Navigator."
          : "You've reached the chat limit for now. You can still see the matches above. Try again in an hour, or talk to a Navigator."
      }));
    }
    const okDay = await rpc("chat_check_limit", { p_bucket: "day:all", p_limit: DAILY_CAP, p_window_minutes: 1440 });
    if (okDay !== true) return json(guidedReply(lang, selection, { reason: "daily_cap" }));
  } catch {
    return json(guidedReply(lang, selection, { reason: "limits_unavailable" }));
  }

  // Programs come from the verified sheet, chosen by code.
  let candidates: ReturnType<typeof L.candidatesFor> = [];
  try {
    candidates = L.candidatesFor(await loadRows(), selection);
  } catch {
    return json(guidedReply(lang, selection, { reason: "sheet_unavailable" }));
  }

  try {
    const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") ?? "" });
    // Call 1: record the needs the visitor mentioned (tool only, no visible text).
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 300,
      output_config: { effort: "low" },
      system: `${L.systemPrompt(lang)}\n\n${L.candidateBlock(candidates)}`,
      tools: [{
        name: "update_selection",
        description: "Record the needs the visitor mentioned, using only the allowed values.",
        strict: true,
        input_schema: {
          type: "object",
          properties: {
            needs: { type: "array", items: { type: "string", enum: L.NEEDS } },
            age_group: { type: "string", enum: [...L.AGE_GROUPS, ""] },
            zip: { type: "string" }
          },
          required: ["needs", "age_group", "zip"],
          additionalProperties: false
        }
      }],
      tool_choice: { type: "auto" },
      messages: body.messages.slice(-8).map((m: { role: "user" | "assistant"; content: string }) => ({ role: m.role, content: m.content }))
    });

    await rpc("chat_record_usage", { p_input: msg.usage.input_tokens, p_output: msg.usage.output_tokens }).catch(() => null);

    // Call 1 only records needs, so a long text reply here is fine; only a refusal stops the chat.
    if (msg.stop_reason === "refusal") {
      return json(guidedReply(lang, selection, { reason: "refusal" }));
    }

    let updated = selection;
    for (const block of msg.content) {
      if (block.type === "tool_use" && block.name === "update_selection") {
        updated = L.mergeSelection(updated, block.input as Record<string, unknown>);
      }
    }

    // Matches for the updated selection, chosen by code.
    const finalCandidates = L.candidatesFor(await loadRows(), updated);

    // Call 2: write the explanation. No tools, so the model must answer in text.
    const explain = await client.messages.create({
      model: MODEL,
      max_tokens: 400,
      output_config: { effort: "low" },
      system: `${L.systemPrompt(lang)}\n\nThe visitor's current needs: ${updated.needs.join(", ") || "none yet"}.\n\n${L.candidateBlock(finalCandidates)}`,
      messages: body.messages.slice(-8).map((m: { role: "user" | "assistant"; content: string }) => ({ role: m.role, content: m.content }))
    });
    await rpc("chat_record_usage", { p_input: explain.usage.input_tokens, p_output: explain.usage.output_tokens }).catch(() => null);

    const said = explain.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
    const fallback = lang === "es"
      ? (finalCandidates.length ? "Estos son los programas para lo que elegiste." : "Ahora mismo no encuentro programas para eso. Puedes hablar con un Navigator.")
      : (finalCandidates.length ? "Here are the programs for what you chose." : "I can't find programs for that right now. You can talk to a Navigator.");
    const text = L.sanitizeReply(said || fallback, finalCandidates);
    // Program details for the cards under the reply. Only verified fields are sent.
    const programs = finalCandidates.map((c) => ({
      name: c.name, organization: c.organization, need: c.need, cost: c.cost, hours: c.hours,
      phone: c.phone, website: c.website, source_url: c.source_url, description: c.description
    }));
    return json({ aiAvailable: true, text, reply: text, selection: updated, crisis: false, offerNavigator: finalCandidates.length === 0, matches: finalCandidates.length, programs });
  } catch (err) {
    // Log the error type only, never message text.
    const detail = err instanceof Anthropic.APIError ? `API ${err.status}` : "unknown";
    console.error("chat model call failed:", detail);
    return json(guidedReply(lang, selection, { reason: "model_unavailable", detail }));
  }
}

Deno.serve((req: Request) => requestOrigin.run(req.headers.get("origin"), () => handle(req)));
