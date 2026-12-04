/* Coach AY Quiz — shared helpers (player and host pages). */
(function(){
"use strict";
const SUPABASE_URL = "https://fxxnqdrmankpogtuiuqe.supabase.co";
const SUPABASE_KEY = "sb_publishable_gQV1yRqkXvhnqIzQOS8srQ_vHF7bGYS";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const KEYS = "ABCDEFGH";

function modal(html, opts){
  closeModal();
  const m = document.createElement("div"); m.className = "mback"; m.id = "qzModal";
  m.innerHTML = `<div class="mbox" role="dialog" aria-modal="true">${(opts&&opts.noClose)?"":'<button class="x" aria-label="Close">×</button>'}${html}</div>`;
  document.body.appendChild(m);
  m.addEventListener("click", e => { if(!(opts&&opts.noClose) && (e.target===m || e.target.closest(".x"))) closeModal(); });
  return m;
}
function closeModal(){ const m = $("qzModal"); if(m) m.remove(); }
let toastT;
function toast(msg){ let t = $("qzToast"); if(!t){ t = document.createElement("div"); t.id="qzToast"; t.className="toast"; document.body.appendChild(t); }
  t.textContent = msg; t.classList.remove("hide"); clearTimeout(toastT); toastT = setTimeout(()=>t.classList.add("hide"), 2600); }

function friendly(e){
  const m = (e && (e.message || e.error_description || e)) + "";
  if(/Failed to fetch|NetworkError/i.test(m)) return "Network problem. Check your internet and try again.";
  return m.replace(/^.*?ERROR:\s*/,"");
}
async function rpc(name, args){
  const { data, error } = await sb.rpc(name, args || {});
  if(error) throw new Error(friendly(error));
  return data;
}
// Stable shuffle (same order every time for the same seed)
function seeded(seed){ let h = 2166136261; for(const c of String(seed)){ h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
function shuffle(arr, seed){ const r = seeded(seed), a = arr.slice(); for(let i=a.length-1;i>0;i--){ const j = Math.floor(r()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

const LOGO = `<svg viewBox="0 -1.5 67 67" aria-hidden="true"><rect y="-1.5" width="67" height="67" rx="15" fill="#06130f"/><path d="M5 50 L16.5 14 H23.5 L35 50 H27 L20 27 L13 50 Z" fill="#fff"/><circle cx="20" cy="40" r="2.7" fill="#19c37d"/><path d="M18.9 41 H21.1 L21.9 47 H18.1 Z" fill="#19c37d"/><path d="M37 14 H45 L49.5 25 L54 14 H62 L53.5 32 V50 H45.5 V32 Z" fill="#fff"/></svg>`;

const TYPE_LABEL = { mcq:"Multiple choice", msq:"Checkbox (more than one)", blank:"Type the answer", open:"Open-ended", poll:"Poll" };

window.QZ = { sb, $, esc, KEYS, modal, closeModal, toast, friendly, rpc, shuffle, LOGO, TYPE_LABEL };
})();
