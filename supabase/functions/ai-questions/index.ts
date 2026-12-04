// QuizPadi — write quiz questions with AI (Groq, Google Gemini, OpenRouter).
//   POST {topic, count, difficulty, types[], audience, avoid[]}  (signed-in trainer)
//   → { questions: [{type, text, options, answer, explain, time_sec}] } in the editor's own format.
// Secrets (set by the account owner in Supabase > Edge Functions > Secrets):
//   GEMINI_API_KEY  — from Google AI Studio (aistudio.google.com/apikey)
//   GEMINI_MODEL    — optional; defaults to gemini-3.8-flash, falls back to gemini-3.5-flash-lite
//   GROQ_API_KEY    — optional backup (free tier, console.groq.com): gpt-oss and Qwen models, answers in seconds
//   OPENROUTER_API_KEY — optional backup (openrouter.ai): free models (IDs ending in :free; the free list changes often)
//   GROQ_MODELS / OPENROUTER_MODELS — optional comma lists to override the backup models
// Order: Groq → Gemini → OpenRouter. A provider without a key is skipped.
// Who can use it: MAPELEAD staff, free accounts and paying trainers. Free-trial trainers are asked to subscribe.
import { createClient } from "npm:@supabase/supabase-js@2";

const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const MODELS = [Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash", "gemini-3.5-flash-lite"];
const GROQ_KEY = Deno.env.get("GROQ_API_KEY") ?? "";
const OR_KEY = Deno.env.get("OPENROUTER_API_KEY") ?? "";
const GROQ_MODELS = (Deno.env.get("GROQ_MODELS") || "openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b").split(",").map((x) => x.trim()).filter(Boolean);
const OR_MODELS = (Deno.env.get("OPENROUTER_MODELS") || "nvidia/nemotron-3.5-super-vl:free,nvidia/nemotron-3-ultra-550b-a55b:free,google/gemma-4-31b-it:free").split(",").map((x) => x.trim()).filter(Boolean);
const DAILY_LIMIT = 40;        // AI requests per trainer per day
const MAX_PER_CALL = 30;       // questions per request
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ALLOWED = ["https://quizpadi.com", "https://www.quizpadi.com", "https://coachay.ng", "https://www.coachay.ng", "http://localhost:8765", "http://localhost:8766"];

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return { "Access-Control-Allow-Origin": ALLOWED.includes(o) ? o : ALLOWED[0], "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

// OpenAPI-style schema (supported by every current Gemini model).
const SCHEMA = {
  type: "OBJECT",
  properties: {
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          type: { type: "STRING", format: "enum", enum: ["mcq", "msq", "blank", "open"] },
          text: { type: "STRING" },
          options: { type: "ARRAY", items: { type: "STRING" } },
          correct: { type: "ARRAY", items: { type: "INTEGER" } },
          accepted_answers: { type: "ARRAY", items: { type: "STRING" } },
          explanation: { type: "STRING" },
          seconds: { type: "INTEGER" },
        },
        required: ["type", "text", "options", "correct", "accepted_answers", "explanation", "seconds"],
        propertyOrdering: ["type", "text", "options", "correct", "accepted_answers", "explanation", "seconds"],
      },
    },
  },
  required: ["questions"],
};

const TYPE_NAMES: Record<string, string> = { mcq: "multiple choice (one correct option)", msq: "checkbox (two or more correct options)",
  blank: "fill-in-the-blank (short typed answer)", open: "open-ended (no single right answer)" };

function prompt(p: { topic: string; count: number; difficulty: string; types: string[]; audience: string; avoid: string[] }) {
  return `You are an experienced exam writer for professional IT, cybersecurity and business training in Nigeria and worldwide.
Write exactly ${p.count} quiz questions from the material below.

Audience: ${p.audience || "adult learners on a professional training course"}
Difficulty: ${p.difficulty}
Question types to use: ${p.types.map((t) => TYPE_NAMES[t]).join("; ")}. Mix them if more than one is listed.

Rules:
- Every question must be answerable from the material (or standard knowledge of the topic) and have one clearly defensible answer.
- Multiple choice: exactly 4 options. Checkbox: 4 or 5 options with 2 or 3 correct.
- Make wrong options plausible: similar length and style to the right one, no "all of the above", no joke options, no giveaways in wording.
- Spread the correct option position evenly across A, B, C and D; the correct option must not usually be the longest.
- "correct" holds zero-based option indexes. For fill-in-the-blank and open-ended, options and correct are empty.
- Fill-in-the-blank: put ____ in the question and list 1-3 accepted spellings in accepted_answers. Otherwise accepted_answers is empty.
- explanation: 1-2 plain sentences saying why the answer is right (and, where useful, why a tempting option is wrong).
- seconds: 20 for quick recall, 30-45 for applied questions, 60-90 for scenarios.
- Plain text only, no markdown, no numbering, no "Question 1:".
${p.avoid.length ? `- Do not repeat or closely reword these existing questions:\n${p.avoid.map((q) => `  • ${q}`).join("\n")}` : ""}

MATERIAL / TOPIC:
"""
${p.topic}
"""`;
}

// deno-lint-ignore no-explicit-any
function clean(raw: any, allowed: string[]) {
  const out = [];
  for (const q of Array.isArray(raw?.questions) ? raw.questions : []) {
    const type = allowed.includes(q?.type) ? q.type : null;
    const text = String(q?.text ?? "").trim();
    if (!type || !text) continue;
    const time_sec = Math.min(Math.max(parseInt(q?.seconds, 10) || 30, 10), 300);
    const explain = String(q?.explanation ?? "").trim() || null;
    if (type === "mcq" || type === "msq") {
      const options = (Array.isArray(q.options) ? q.options : []).map((o: unknown) => String(o).trim()).filter(Boolean).slice(0, 8);
      let answer = [...new Set((Array.isArray(q.correct) ? q.correct : []).map(Number).filter((n: number) => Number.isInteger(n) && n >= 0 && n < options.length))] as number[];
      if (options.length < 2 || !answer.length) continue;
      answer = type === "mcq" ? [answer[0]] : answer.sort((a, b) => a - b);
      out.push({ type, text, options, answer, explain, time_sec, points: 1, image: null });
    } else if (type === "blank") {
      const answer = (Array.isArray(q.accepted_answers) ? q.accepted_answers : []).map((a: unknown) => String(a).trim()).filter(Boolean).slice(0, 5);
      if (!answer.length) continue;
      out.push({ type, text, options: [], answer, explain, time_sec, points: 1, image: null });
    } else {
      out.push({ type, text, options: [], answer: null, explain, time_sec: Math.max(time_sec, 60), points: 1, image: null });
    }
  }
  return out;
}

// Gemini: the main model, then lighter Gemini models when Google is busy.
async function geminiTry(text: string) {
  if (!KEY) throw new Error("no gemini key");
  let last = "";
  const models = [...new Set([...MODELS, "gemini-flash-lite-latest", "gemini-flash-latest"])];
  const started = Date.now();
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  for (const model of models) {
    if (Date.now() - started > ((GROQ_KEY || OR_KEY) ? 50000 : 100000)) break; // leave time for the backup providers
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.7 },
      }),
      signal: AbortSignal.timeout((GROQ_KEY || OR_KEY) ? 35000 : 45000),
    }).catch(() => null);
    if (!r) { last = "Google AI took too long to answer (high demand)."; console.error(model, "timeout"); continue; }
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      const out = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      try { return { model, data: JSON.parse(out) }; } catch { last = "The AI reply was not in the expected format."; continue; }
    }
    last = j?.error?.message ?? `Gemini error ${r.status}`;
    console.error(model, r.status, last);
    if ([429, 500, 503, 504].includes(r.status)) { await sleep(500); continue; }                          // busy: next model
    if ([400, 404].includes(r.status) && /model|not found|not supported/i.test(last)) continue;           // model unavailable: next model
    if (r.status === 401 || r.status === 403) throw new Error("The Google AI key was rejected. Check GEMINI_API_KEY in Supabase.");
    throw new Error(last);
  }
  throw new Error(last || "The AI could not write questions right now.");
}

// OpenAI-style chat APIs (Groq, OpenRouter). Asks for JSON and reads it back even if the model adds extra text.
const JSON_SHAPE = `Reply with ONLY a JSON object, no prose, in this exact shape:
{"questions":[{"type":"mcq|msq|blank|open","text":"...","options":["..."],"correct":[0],"accepted_answers":["..."],"explanation":"...","seconds":30}]}`;
function parseLoose(t: string) {
  t = t.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i >= 0 && j > i) return JSON.parse(t.slice(i, j + 1));
  throw new Error("bad json");
}
async function chatTry(name: string, url: string, key: string, models: string[], text: string, started: number) {
  let last = "";
  for (const model of models) {
    const left = 140000 - (Date.now() - started);   // the server stops a request at ~150s
    if (left < 15000) break;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "HTTP-Referer": "https://quizpadi.com", "X-Title": "QuizPadi" },
      body: JSON.stringify({ model, temperature: 0.7, max_tokens: 8000, response_format: { type: "json_object" },
        messages: [{ role: "system", content: JSON_SHAPE }, { role: "user", content: text }] }),
      signal: AbortSignal.timeout(Math.min(name === "groq" ? 40000 : 55000, left)),
    }).catch(() => null);
    if (!r) { last = `${name} took too long`; console.error(name, model, "timeout"); continue; }
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      try { return { model: `${name}:${model}`, data: parseLoose(String(j?.choices?.[0]?.message?.content ?? "")) }; }
      catch { last = `${name} reply was not valid JSON`; console.error(name, model, "bad json"); continue; }
    }
    last = j?.error?.message ?? `${name} error ${r.status}`;
    console.error(name, model, r.status, last);
    if (r.status === 401 || r.status === 403) break;   // bad key: skip this provider
  }
  throw new Error(last || `${name} unavailable`);
}
async function gemini(text: string) {
  const started = Date.now(); const errs: string[] = [];
  // Groq first: it answers in a few seconds. Gemini next, then OpenRouter's free models.
  if (GROQ_KEY) { try { return await chatTry("groq", "https://api.groq.com/openai/v1/chat/completions", GROQ_KEY, GROQ_MODELS, text, started); } catch (e) { errs.push((e as Error).message); } }
  if (KEY && Date.now() - started < 60000) { try { return await geminiTry(text); } catch (e) { errs.push((e as Error).message); } }
  if (OR_KEY) { try { return await chatTry("openrouter", "https://openrouter.ai/api/v1/chat/completions", OR_KEY, OR_MODELS, text, started); } catch (e) { errs.push((e as Error).message); } }
  console.error("all providers failed", errs);
  throw new Error("Our AI helpers are all very busy right now. Please try again in a minute, or ask for fewer questions.");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "POST only." }, 405);
  if (!KEY && !GROQ_KEY && !OR_KEY) return json(req, { error: "AI questions are being switched on. Please try again later." }, 503);

  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(jwt);
  const email = u?.user?.email?.toLowerCase();
  if (!email) return json(req, { error: "Please sign in again." }, 401);

  const { data: st, error: se } = await db.rpc("qz_trainer_state", { e: email });
  if (se) return json(req, { error: se.message }, 500);
  if (!(st?.staff || st?.status === "free" || st?.state === "paid"))
    return json(req, { error: st?.state === "trial" ? "Writing questions with AI is part of the paid plan. Subscribe to unlock it." : "Subscribe to use AI questions.", upgrade: true }, 402);

  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await db.from("qz_ai_usage").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return json(req, { error: `You've used today's ${DAILY_LIMIT} AI requests. Try again tomorrow.` }, 429);

  // deno-lint-ignore no-explicit-any
  const b: any = await req.json().catch(() => ({}));
  const topic = String(b?.topic ?? "").trim().slice(0, 30000);
  if (topic.length < 3) return json(req, { error: "Tell the AI the topic, or paste your notes." }, 400);
  const count_ = Math.min(Math.max(parseInt(b?.count, 10) || 10, 1), MAX_PER_CALL);
  const types = (Array.isArray(b?.types) ? b.types : ["mcq"]).filter((t: string) => t in TYPE_NAMES);
  const difficulty = ["easy", "medium", "hard", "mixed"].includes(b?.difficulty) ? b.difficulty : "medium";
  const audience = String(b?.audience ?? "").trim().slice(0, 200);
  const avoid = (Array.isArray(b?.avoid) ? b.avoid : []).map((q: unknown) => String(q).trim()).filter(Boolean).slice(0, 60).map((q: string) => q.slice(0, 200));

  try {
    const { model, data } = await gemini(prompt({ topic, count: count_, difficulty: difficulty === "mixed" ? "a mix of easy, medium and hard" : difficulty, types: types.length ? types : ["mcq"], audience, avoid }));
    const questions = clean(data, types.length ? types : ["mcq"]).slice(0, count_);
    await db.from("qz_ai_usage").insert({ email, model, asked: count_, made: questions.length });
    if (!questions.length) return json(req, { error: "The AI didn't return usable questions. Try adding more detail to the topic." }, 502);
    return json(req, { questions, model });
  } catch (e) {
    console.error(e);
    return json(req, { error: (e as Error).message }, 502);
  }
});
