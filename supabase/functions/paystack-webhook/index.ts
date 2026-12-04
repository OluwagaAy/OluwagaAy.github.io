// Paystack webhook for CV Tailor (and router for QuizPadi trainer payments).
// Paystack calls this URL after every payment. When the payment is for CV Tailor Pro,
// the person's CV Tailor email gets Pro for another 31 days (renewals stack on top).
// QuizPadi payments (metadata.purpose = "coachay_quiz_trainer" or "quizpadi_pack") are passed on,
// unchanged and still signed, to the `paystack` function, because Paystack allows only one webhook URL.
// Every CV Tailor event is logged in public.payments; a payment reference is only ever counted once.
//
// Needs one secret, set in Supabase > Edge Functions > Secrets:
//   PAYSTACK_SECRET_KEY = your Paystack LIVE secret key (sk_live_...)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
// "Verify JWT" must be OFF for this function, because Paystack does not send a Supabase token.

import { createClient } from "npm:@supabase/supabase-js@2";

const PRO_DAYS = 31;
const PRO_PAGE_SLUG = "coachay-cv-pro";
const PRO_PLAN_NAME = "cv tailor pro";
const QUIZ_PURPOSES = ["coachay_quiz_trainer", "quizpadi_pack"];   // QuizPadi plans and practice packs

const enc = new TextEncoder();
const isEmail = (s: unknown): s is string =>
  typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

async function hmacSha512Hex(key: string, body: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// deno-lint-ignore no-explicit-any
function cvTailorEmail(data: any): string | null {
  const fields = data?.metadata?.custom_fields;
  if (Array.isArray(fields)) {
    for (const f of fields) {
      const label = `${f?.display_name ?? ""} ${f?.variable_name ?? ""}`.toLowerCase();
      if (label.includes("cv tailor") || label.includes("cv_tailor")) {
        if (isEmail(f?.value)) return String(f.value).trim().toLowerCase();
      }
    }
  }
  const payer = data?.customer?.email;
  return isEmail(payer) ? String(payer).trim().toLowerCase() : null;
}

// deno-lint-ignore no-explicit-any
function isProPayment(data: any): boolean {
  const planName = String(data?.plan?.name ?? data?.plan_object?.name ?? "").toLowerCase();
  if (planName.includes(PRO_PLAN_NAME)) return true;
  const referrer = String(data?.metadata?.referrer ?? "").toLowerCase();
  return referrer.includes(PRO_PAGE_SLUG);
}

// deno-lint-ignore no-explicit-any
function quizPurpose(data: any): boolean {
  let m = data?.metadata;
  if (typeof m === "string") { try { m = JSON.parse(m); } catch { m = null; } }
  return QUIZ_PURPOSES.includes(m?.purpose);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok", { status: 200 });

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) return new Response("not configured", { status: 500 });

  const raw = await req.text();
  const given = (req.headers.get("x-paystack-signature") ?? "").toLowerCase();
  const expected = await hmacSha512Hex(secret, raw);
  if (!given || !safeEqual(given, expected)) return new Response("bad signature", { status: 401 });

  // deno-lint-ignore no-explicit-any
  let evt: any;
  try { evt = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }

  const data = evt?.data ?? {};

  // QuizPadi payment (plan or practice pack): hand the original signed body to the quiz's own function.
  if (quizPurpose(data)) {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/paystack?action=webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-paystack-signature": req.headers.get("x-paystack-signature") ?? "" },
      body: raw,
    });
    return new Response(await r.text(), { status: r.status });
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const reference = String(data?.reference ?? data?.subscription_code ?? data?.id ?? crypto.randomUUID());
  const email = cvTailorEmail(data);
  const pro = evt?.event === "charge.success" && data?.status === "success" && isProPayment(data);

  // Log once per reference. A repeat delivery of the same payment stops here.
  const { error: logErr } = await db.from("payments").insert({
    reference: `${evt?.event ?? "event"}:${reference}`,
    event: evt?.event ?? null,
    email: isEmail(data?.customer?.email) ? String(data.customer.email).toLowerCase() : null,
    cvt_email: email,
    amount_kobo: typeof data?.amount === "number" ? data.amount : null,
    plan_code: data?.plan?.plan_code ?? null,
    page: data?.metadata?.referrer ?? null,
    raw: evt,
  });
  if (logErr) {
    if (logErr.code === "23505") return new Response("already processed", { status: 200 });
    console.error("log failed", logErr);
    return new Response("log failed", { status: 500 });
  }

  if (pro && email) {
    const { data: row } = await db.from("pro_access").select("pro_until").eq("email", email).maybeSingle();
    const now = Date.now();
    const start = row?.pro_until ? Math.max(new Date(row.pro_until).getTime(), now) : now;
    const until = new Date(start + PRO_DAYS * 86400000).toISOString();
    const { error } = await db.from("pro_access").upsert({
      email,
      pro_until: until,
      plan: data?.plan?.name ?? "CV Tailor Pro",
      last_reference: reference,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      console.error("pro upsert failed", error);
      // Remove the log row so Paystack's automatic retry can grant Pro next time.
      await db.from("payments").delete().eq("reference", `${evt?.event ?? "event"}:${reference}`);
      return new Response("update failed", { status: 500 });
    }
  }

  return new Response("ok", { status: 200 });
});
