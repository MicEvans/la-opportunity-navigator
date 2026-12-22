// invite-staff: customer success (or the platform owner) invites a staff member to one organization.
// The caller's own sign-in decides what is allowed. The service key is read from the platform's
// built-in environment and is never returned to the browser or written anywhere.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGIN") ?? "https://dreamfreenow.com")
  .split(",").map((s) => s.trim()).filter(Boolean);
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const HOURLY_LIMIT = 30;

function corsFor(origin: string): Record<string, string> {
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, origin: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsFor(origin), "content-type": "application/json; charset=utf-8" },
  });
}

function cleanText(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") return new Response(null, { headers: corsFor(origin) });
  if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: "This service is not available from this site." }, 403, origin);
  if (req.method !== "POST") return json({ error: "Use POST." }, 405, origin);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Sign in first." }, 401, origin);

  // Act as the caller: row-level security and the database functions check who they are.
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: allowed, error: roleErr } = await asCaller.rpc("is_customer_success_or_admin");
  if (roleErr || allowed !== true) return json({ error: "Only customer success or the platform owner can invite staff." }, 403, origin);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Send the invitation details." }, 400, origin); }

  const email = cleanText(body.email, 254).toLowerCase();
  const firstName = cleanText(body.first_name, 60);
  const lastName = cleanText(body.last_name, 60);
  const orgId = cleanText(body.org_id, 64);
  const role = cleanText(body.role, 40);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "Enter a valid work email address." }, 400, origin);
  if (!firstName || !lastName) return json({ error: "Enter the person's first and last name." }, 400, origin);
  if (!orgId || !role) return json({ error: "Choose an organization and a role." }, 400, origin);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  // Rate limit per caller, using the audit log (no personal details stored there).
  const { data: caller } = await asCaller.auth.getUser();
  const callerId = caller?.user?.id;
  if (!callerId) return json({ error: "Sign in first." }, 401, origin);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin.from("audit_log").select("id", { count: "exact", head: true })
    .eq("user_id", callerId).eq("action", "invite").gte("at", since);
  if ((count ?? 0) >= HOURLY_LIMIT) return json({ error: "Too many invitations in the last hour. Try again later." }, 429, origin);

  // Check the role fits the organization before sending anything. The database check repeats this.
  const { data: fits, error: fitErr } = await asCaller.rpc("validate_staff_role", { p_org: orgId, p_role: role });
  if (fitErr || fits !== true) return json({ error: "That role does not fit this organization. Partner staff need a verified partner." }, 400, origin);

  const redirectTo = new URL("account.html", origin).href;
  const { data: invited, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { first_name: firstName, last_name: lastName },
  });
  if (inviteErr || !invited?.user) {
    const msg = /already/i.test(inviteErr?.message ?? "")
      ? "That email already has an account. Ask the customer success manager to check it."
      : "The invitation could not be sent. Try again, or check the email address.";
    return json({ error: msg }, 400, origin);
  }

  // Name and email on the profile, then the role and organization through the validated function.
  await admin.from("profiles").update({ first_name: firstName, last_name: lastName, email }).eq("id", invited.user.id);
  const { error: setErr } = await asCaller.rpc("set_staff_member", { p_user: invited.user.id, p_org: orgId, p_role: role });
  if (setErr) return json({ error: "The invitation was sent, but the role could not be saved. Set it on the organization page." }, 500, origin);

  await admin.from("audit_log").insert({ org_id: orgId, user_id: callerId, action: "invite", table_name: "profiles", record_id: invited.user.id });
  return json({ ok: true, message: "Invitation sent. They will get an email to set a password." }, 200, origin);
});
