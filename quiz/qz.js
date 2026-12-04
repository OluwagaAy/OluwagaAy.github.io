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

/* Install as an app (phones and computers) */
(function(){
  if("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/quiz/sw.js", { scope:"/quiz/" }).catch(()=>{}));
  let deferred = null;
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; show(); });
  function show(){
    if(standalone() || document.getElementById("qzInstall")) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
    if(!deferred && !ios) return;
    try{ if(localStorage.getItem("qz_noinstall") === "1") return; }catch(e){}
    const b = document.createElement("div"); b.id = "qzInstall";
    b.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:70;background:#fff;color:#10201a;border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 12px 36px rgba(0,0,0,.35);max-width:520px;margin:0 auto;font-size:15px";
    b.innerHTML = `<img src="/quiz/icons/icon-192.png" width="40" height="40" style="border-radius:10px" alt=""><div style="flex:1"><b>Get the AY Quiz app</b><br><span style="color:#5a6b63;font-size:13px">${ios ? 'Tap Share, then "Add to Home Screen".' : "Install it on your phone. Free, no store needed."}</span></div>
      ${ios ? "" : '<button class="btn sm" id="qzInst">Install</button>'}<button aria-label="Close" id="qzNo" style="border:0;background:none;font-size:22px;color:#5a6b63;cursor:pointer">×</button>`;
    document.body.appendChild(b);
    const i = document.getElementById("qzInst"); if(i) i.onclick = async () => { b.remove(); deferred.prompt(); deferred = null; };
    document.getElementById("qzNo").onclick = () => { b.remove(); try{ localStorage.setItem("qz_noinstall","1"); }catch(e){} };
  }
  window.addEventListener("load", () => setTimeout(show, 2500));
})();
