// QuizPadi — trainer subscriptions with Paystack.
//   POST ?action=init     (signed-in trainer) → Paystack checkout link at today's price
//   POST ?action=verify   {reference}        → confirms a payment and adds 30 days (monthly) or 365 days (yearly)
//   POST ?action=webhook  (Paystack)          → same, signed with the secret key
// Secret needed (set by the account owner in Supabase): PAYSTACK_SECRET_KEY
import { createClient } from "npm:@supabase/supabase-js@2";

const SK = Deno.env.get("PAYSTACK_SECRET_KEY") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ALLOWED = ["https://quizpadi.com", "https://www.quizpadi.com", "https://coachay.ng", "https://www.coachay.ng", "http://localhost:8765"];
const PURPOSE = "coachay_quiz_trainer";

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return { "Access-Control-Allow-Origin": ALLOWED.includes(o) ? o : ALLOWED[0], "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
// Send the trainer back to the site they paid from (coachay.ng/quiz or quizpadi.com).
function backTo(req: Request) {
  const o = req.headers.get("origin") ?? "";
  if (!ALLOWED.includes(o)) return "https://quizpadi.com/host.html";
  return /coachay\.ng$|localhost:8765$/.test(o) ? `${o}/quiz/host.html` : `${o}/host.html`;
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

async function paystack(path: string, init?: RequestInit) {
  const r = await fetch("https://api.paystack.co" + path, { ...init, headers: { Authorization: `Bearer ${SK}`, "Content-Type": "application/json" } });
  return await r.json();
}

// Check a transaction with Paystack and, if it is a genuine trainer payment, add 30 or 365 days.
async function settle(reference: string) {
  const v = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  const d = v?.data;
  if (!v?.status || !d) return { ok: false, error: "Payment not found." };
  if (d.status !== "success") return { ok: false, error: `Payment ${d.status ?? "not completed"}.` };
  const m = typeof d.metadata === "string" ? JSON.parse(d.metadata || "{}") : (d.metadata ?? {});
  if (m.purpose !== PURPOSE || !m.email) return { ok: false, error: "Not a QuizPadi payment." };
  if (Number(d.amount) !== Number(m.expected)) return { ok: false, error: "Amount does not match." };
  const { data, error } = await db.rpc("qz_apply_payment", { p_email: m.email, p_ref: d.reference, p_amount: Number(d.amount) / 100,
    p_currency: d.currency ?? "NGN", p_channel: d.channel ?? null, p_raw: { id: d.id, paid_at: d.paid_at, customer: d.customer?.email, gateway_response: d.gateway_response, period: m.period ?? "month" },
    p_days: Number(m.days) === 365 ? 365 : 30 });
  if (error) return { ok: false, error: error.message };
  return data;
}

async function hmac512(key: string, body: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const action = new URL(req.url).searchParams.get("action");
  if (!SK) return json(req, { error: "Payments are not switched on yet. Please try again later." }, 503);

  if (action === "webhook") {
    const raw = await req.text();
    if ((await hmac512(SK, raw)) !== req.headers.get("x-paystack-signature")) return new Response("bad signature", { status: 401 });
    const ev = JSON.parse(raw);
    if (ev?.event === "charge.success" && ev?.data?.reference) await settle(ev.data.reference);
    return new Response("ok");
  }

  // Everything else needs a signed-in user
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(jwt);
  const email = u?.user?.email?.toLowerCase();
  if (!email) return json(req, { error: "Please sign in again." }, 401);

  if (action === "init") {
    const body = await req.json().catch(() => ({}));
    const yearly = body?.period === "year";
    const { data: price } = await db.rpc("qz_price");
    const naira = Number(yearly ? price.yearly : price.amount);
    const days = yearly ? Number(price.yearly_days) : Number(price.days);
    const kobo = Math.round(naira * 100);
    const label = `${yearly ? "Yearly" : "Monthly"}${price.deal ? " · December Bonus Deal" : ""}`;
    const r = await paystack("/transaction/initialize", { method: "POST", body: JSON.stringify({
      email, amount: kobo, currency: "NGN", callback_url: backTo(req),
      metadata: { purpose: PURPOSE, email, expected: kobo, days, period: yearly ? "year" : "month", plan: label,
        custom_fields: [{ display_name: "Plan", variable_name: "plan", value: `QuizPadi trainer · ${label} · ${days} days · ₦${naira.toLocaleString()}` }] } }) });
    if (!r?.status) return json(req, { error: r?.message ?? "Could not start the payment." }, 502);
    return json(req, { url: r.data.authorization_url, reference: r.data.reference });
  }

  if (action === "verify") {
    const { reference } = await req.json().catch(() => ({}));
    if (!reference) return json(req, { error: "Missing reference." }, 400);
    const out = await settle(String(reference));
    return json(req, out, (out as { ok?: boolean }).ok ? 200 : 400);
  }
  return json(req, { error: "Unknown action." }, 400);
});
