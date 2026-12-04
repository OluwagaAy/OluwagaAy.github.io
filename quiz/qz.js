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


/* Cartoon characters for players: the same nickname always gets the same character */
const AV_COL = ["#ff6b6b","#ffa94d","#ffd43b","#69db7c","#38d9a9","#3bc9db","#4dabf7","#748ffc","#9775fa","#da77f2","#f783ac","#a9e34b","#ff8787","#63e6be"];
function avatar(seed, size){
  const r = seeded(String(seed||"?").trim().toLowerCase()), pick = n => Math.floor(r()*n);
  const c = AV_COL[pick(AV_COL.length)], d = "#10201a", head = pick(8), eyes = pick(5), mouth = pick(5), extra = pick(6), sz = size||36;
  let g = "";
  // ears / head extras behind the face
  if(head===1) g += `<path d="M22 40 L28 10 L46 30Z M78 40 L72 10 L54 30Z" fill="${c}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/><path d="M28 32 L30 19 L39 29Z M72 32 L70 19 L61 29Z" fill="#fff" opacity=".55"/>`;
  if(head===2) g += `<circle cx="27" cy="26" r="11" fill="${c}" stroke="${d}" stroke-width="3"/><circle cx="73" cy="26" r="11" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  if(head===3) g += `<ellipse cx="36" cy="18" rx="7" ry="17" fill="${c}" stroke="${d}" stroke-width="3"/><ellipse cx="64" cy="18" rx="7" ry="17" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  if(head===4) g += `<line x1="50" y1="22" x2="50" y2="8" stroke="${d}" stroke-width="3"/><circle cx="50" cy="7" r="5" fill="#ffd43b" stroke="${d}" stroke-width="3"/>`;
  if(head===5) g += `<path d="M38 26 Q30 14 26 8 M62 26 Q70 14 74 8" stroke="${d}" stroke-width="3" fill="none"/><circle cx="26" cy="8" r="5" fill="${c}" stroke="${d}" stroke-width="3"/><circle cx="74" cy="8" r="5" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  if(head===7) g += `<path d="M24 34 L20 14 L38 26Z M76 34 L80 14 L62 26Z" fill="${c}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  // face shape
  if(head===4) g += `<rect x="18" y="22" width="64" height="62" rx="14" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  else if(head===6) g += `<path d="M18 56 Q18 18 50 18 Q82 18 82 56 V88 L72 80 L61 88 L50 80 L39 88 L28 80 L18 88Z" fill="${c}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  else g += `<ellipse cx="50" cy="56" rx="33" ry="31" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  g += `<ellipse cx="42" cy="40" rx="14" ry="7" fill="#fff" opacity=".25"/>`;
  // eyes
  if(eyes===0) g += `<circle cx="38" cy="52" r="4.5" fill="${d}"/><circle cx="62" cy="52" r="4.5" fill="${d}"/>`;
  if(eyes===1) g += `<circle cx="37" cy="51" r="9" fill="#fff" stroke="${d}" stroke-width="2.5"/><circle cx="63" cy="51" r="9" fill="#fff" stroke="${d}" stroke-width="2.5"/><circle cx="39" cy="53" r="4" fill="${d}"/><circle cx="65" cy="53" r="4" fill="${d}"/>`;
  if(eyes===2) g += `<path d="M30 52 Q37 57 44 52 M56 52 Q63 57 70 52" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  if(eyes===3) g += `<circle cx="50" cy="49" r="12" fill="#fff" stroke="${d}" stroke-width="2.5"/><circle cx="52" cy="51" r="5.5" fill="${d}"/><circle cx="54" cy="48" r="1.8" fill="#fff"/>`;
  if(eyes===4) g += `<path d="M31 54 Q37 46 43 54 M57 54 Q63 46 69 54" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  // mouth
  if(mouth===0) g += `<path d="M40 67 Q50 76 60 67" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  if(mouth===1) g += `<path d="M39 65 H61 Q60 79 50 79 Q40 79 39 65Z" fill="${d}"/><path d="M44 74 Q50 71 56 74 Q54 79 50 79 Q46 79 44 74Z" fill="#ff8787"/>`;
  if(mouth===2) g += `<path d="M41 67 Q50 74 59 67" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M47 70 V76 Q50 80 53 76 V70" fill="#ff8787" stroke="${d}" stroke-width="2"/>`;
  if(mouth===3) g += `<rect x="38" y="65" width="24" height="10" rx="5" fill="#fff" stroke="${d}" stroke-width="3"/><path d="M46 65 V75 M54 65 V75" stroke="${d}" stroke-width="2"/>`;
  if(mouth===4) g += `<ellipse cx="50" cy="70" rx="5" ry="6" fill="${d}"/>`;
  // extras
  if(extra===1) g += `<ellipse cx="28" cy="63" rx="6" ry="3.5" fill="#ff6b9d" opacity=".55"/><ellipse cx="72" cy="63" rx="6" ry="3.5" fill="#ff6b9d" opacity=".55"/>`;
  if(extra===2 && eyes!==3) g += `<circle cx="37" cy="52" r="11" fill="none" stroke="${d}" stroke-width="3"/><circle cx="63" cy="52" r="11" fill="none" stroke="${d}" stroke-width="3"/><path d="M48 52 H52" stroke="${d}" stroke-width="3"/>`;
  if(extra===3) g += `<g fill="${d}" opacity=".45"><circle cx="28" cy="62" r="1.6"/><circle cx="33" cy="65" r="1.6"/><circle cx="27" cy="67" r="1.6"/><circle cx="72" cy="62" r="1.6"/><circle cx="67" cy="65" r="1.6"/><circle cx="73" cy="67" r="1.6"/></g>`;
  if(extra===4 && head!==4 && head!==5) g += `<path d="M38 28 L50 2 L62 28Z" fill="#ffd43b" stroke="${d}" stroke-width="3" stroke-linejoin="round"/><circle cx="50" cy="3" r="4" fill="#ff6b6b" stroke="${d}" stroke-width="2"/><path d="M42 20 L58 20" stroke="#ff6b6b" stroke-width="3"/>`;
  if(extra===5 && head!==4 && head!==5) g += `<path d="M50 26 L38 18 V34Z M50 26 L62 18 V34Z" fill="#f783ac" stroke="${d}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="50" cy="26" r="4" fill="#f783ac" stroke="${d}" stroke-width="2.5"/>`;
  return `<svg class="av" width="${sz}" height="${sz}" viewBox="0 0 100 100" aria-hidden="true" style="flex:none;vertical-align:middle">${g}</svg>`;
}

/* Sounds and music (made in the browser, no files to download) */
const SFX = (() => {
  let ctx = null, master = null, musicGain = null, loop = null, step = 0, nextT = 0, track = null;
  const key = "qz_sound";
  let on = (() => { try{ return localStorage.getItem(key) !== "0"; }catch(e){ return true; } })();
  function ac(){ if(!ctx){ const C = window.AudioContext || window.webkitAudioContext; if(!C) return null; ctx = new C(); master = ctx.createGain(); master.gain.value = on ? 0.9 : 0; master.connect(ctx.destination); musicGain = ctx.createGain(); musicGain.gain.value = 0.32; musicGain.connect(master); }
    if(ctx.state === "suspended") ctx.resume(); return ctx; }
  function tone(f, t, d, type, vol, dest, slide){ const c = ac(); if(!c) return; const o = c.createOscillator(), g = c.createGain();
    o.type = type||"sine"; o.frequency.setValueAtTime(f, t); if(slide) o.frequency.exponentialRampToValueAtTime(slide, t+d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol||0.3, t+0.012); g.gain.exponentialRampToValueAtTime(0.0001, t+d);
    o.connect(g); g.connect(dest||master); o.start(t); o.stop(t+d+0.05); }
  function noise(t, d, vol, dest){ const c = ac(); if(!c) return; const b = c.createBuffer(1, c.sampleRate*d, c.sampleRate), x = b.getChannelData(0);
    for(let i=0;i<x.length;i++) x[i] = (Math.random()*2-1) * (1 - i/x.length); const s = c.createBufferSource(), g = c.createGain(), hp = c.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = 6000; g.gain.value = vol||0.08; s.buffer = b; s.connect(hp); hp.connect(g); g.connect(dest||master); s.start(t); }
  const N = m => 440 * Math.pow(2, (m-69)/12);
  const fx = {
    correct(){ const c = ac(); if(!c) return; const t = c.currentTime; [72,76,79,84].forEach((m,i) => tone(N(m), t+i*0.07, 0.22, "triangle", 0.28)); tone(N(96), t+0.3, 0.35, "sine", 0.12); },
    wrong(){ const c = ac(); if(!c) return; const t = c.currentTime; tone(196, t, 0.22, "sawtooth", 0.16, null, 160); tone(147, t+0.2, 0.38, "sawtooth", 0.16, null, 110); },
    timeout(){ const c = ac(); if(!c) return; const t = c.currentTime; [0,0.14,0.28].forEach(d => tone(330, t+d, 0.09, "square", 0.1)); },
    join(){ const c = ac(); if(!c) return; const t = c.currentTime; tone(N(79), t, 0.08, "sine", 0.22, null, N(91)); tone(N(91), t+0.07, 0.12, "triangle", 0.14); },
    tick(){ const c = ac(); if(!c) return; tone(1200, c.currentTime, 0.04, "square", 0.05); },
    start(){ const c = ac(); if(!c) return; const t = c.currentTime; [60,64,67,72,76,79].forEach((m,i) => tone(N(m), t+i*0.06, 0.25, "triangle", 0.2)); noise(t+0.36, 0.5, 0.1); },
    fanfare(){ const c = ac(); if(!c) return; const t = c.currentTime; [[67,0,.18],[67,.18,.12],[67,.3,.12],[72,.42,.6],[76,.42,.6],[79,.42,.6],[74,1.1,.18],[76,1.28,.18],[79,1.46,.18],[84,1.64,1.1],[88,1.64,1.1],[79,1.64,1.1]]
      .forEach(([m,d,l]) => tone(N(m), t+d, l, "triangle", 0.18)); [0.42,1.64].forEach(d => noise(t+d, 0.7, 0.12)); }
  };
  // Two looping tracks: chill for the lobby, upbeat for the game
  const TRACKS = {
    lobby: { bpm: 96, chords: [[57,60,64,67],[53,57,60,64],[48,52,55,59],[55,59,62,66]], bassOct: -12, arp: [0,2,1,3,2,1,3,2], lead: [76,null,74,null,72,null,71,74, 72,null,69,null,67,null,null,null] },
    game:  { bpm: 128, chords: [[57,60,64],[53,57,60],[48,52,55],[55,59,62]], bassOct: -24, arp: [0,1,2,1,0,2,1,2], lead: [69,72,76,72,74,null,72,null, 67,71,74,71,72,null,null,null] }
  };
  function schedule(){ const c = ctx; if(!c || !track) return; const T = TRACKS[track], s16 = 60 / T.bpm / 4;
    while(nextT < c.currentTime + 0.25){ const bar = Math.floor(step/16) % T.chords.length, ch = T.chords[bar], i = step % 16;
      if(i % 2 === 0) tone(N(ch[T.arp[(i/2)%8] % ch.length] + 12), nextT, s16*1.8, "triangle", 0.07, musicGain);
      if(i % 4 === 0) tone(N(ch[0] + T.bassOct + 12), nextT, s16*3.2, "sine", 0.22, musicGain);
      if(track === "game"){ if(i % 4 === 0) tone(120, nextT, 0.12, "sine", 0.35, musicGain, 45); if(i % 4 === 2) noise(nextT, 0.05, 0.05, musicGain); }
      else if(i === 8) noise(nextT, 0.08, 0.035, musicGain);
      const ld = T.lead[(step % 32) >> 1]; if(i % 2 === 0 && ld && (step % 64) >= 32) tone(N(ld), nextT, s16*1.6, "sine", 0.06, musicGain);
      nextT += s16; step++; } }
  function music(name){ if(track === name) return; stopMusic(); const c = ac(); if(!c) return; track = name; step = 0; nextT = c.currentTime + 0.1; loop = setInterval(schedule, 60); schedule(); }
  function stopMusic(){ clearInterval(loop); loop = null; track = null; }
  function setOn(v){ on = v; try{ localStorage.setItem(key, v ? "1" : "0"); }catch(e){} if(master) master.gain.value = v ? 0.9 : 0; }
  function play(name){ if(!on) return; try{ fx[name] && fx[name](); }catch(e){} }
  // A little speaker button you can drop anywhere: <span class="sndbtn"></span>
  function button(){ return `<button type="button" class="sndbtn" aria-label="Sound on or off" title="Sound on/off" onclick="QZ.sfx.toggle(this)" style="border:0;background:#ffffff1f;color:inherit;border-radius:9px;padding:4px 9px;font-size:16px;cursor:pointer">${on?"🔊":"🔇"}</button>`; }
  function toggle(b){ setOn(!on); ac(); document.querySelectorAll(".sndbtn").forEach(x => x.textContent = on ? "🔊" : "🔇"); }
  // Unlock audio on the first tap (phones need a tap before sound can play)
  ["pointerdown","keydown"].forEach(ev => addEventListener(ev, () => { if(on) ac(); }, { once:true, capture:true }));
  return { play, music, stopMusic, button, toggle, get on(){ return on; } };
})();

/* Lobby fun: emoji reactions and quick cheers that float up on everyone's screen (never in exams) */
const REACT = (() => {
  const EMO = ["👋","😂","🔥","👏","😎","💪","🎉","❤️","🤯","😅","🙏","🚀"];
  const CHEERS = ["Let's go! 🚀","I'm ready 💪","Good luck all 🍀","Bring it on 🔥","Hi everyone 👋","Coach AY 🙌"];
  let last = 0;
  function css(){ if(document.getElementById("qzReactCss")) return; const st = document.createElement("style"); st.id = "qzReactCss";
    st.textContent = `.qz-float{position:fixed;bottom:-60px;z-index:80;pointer-events:none;text-align:center;animation:qzUp var(--d,3.6s) cubic-bezier(.2,.7,.3,1) forwards}
.qz-float .e{display:block;font-size:var(--s,40px);line-height:1;animation:qzWob 1.2s ease-in-out infinite alternate}
.qz-float .t{display:inline-block;margin-top:4px;font:600 12px/1.2 Inter,system-ui,sans-serif;color:#fff;background:#0b1f18cc;border-radius:999px;padding:3px 9px;white-space:nowrap}
.qz-float.msg .e{font-size:calc(var(--s,40px)*.5);background:#fff;color:#10201a;border-radius:16px;padding:8px 12px;font-weight:700;font-family:Inter,system-ui,sans-serif;box-shadow:0 8px 24px #0005}
@keyframes qzUp{0%{transform:translateY(0) scale(.6);opacity:0}10%{opacity:1;transform:translateY(-12vh) scale(1.05)}80%{opacity:1}100%{transform:translateY(-92vh) scale(1);opacity:0}}
@keyframes qzWob{from{transform:rotate(-8deg)}to{transform:rotate(8deg)}}
.qz-rbar{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:18px auto 0;max-width:460px}
.qz-rbar button{border:0;background:#ffffff16;border-radius:14px;font-size:26px;width:48px;height:48px;cursor:pointer;transition:transform .12s}
.qz-rbar button:active{transform:scale(1.3)}
.qz-rbar .ch{font:600 13px Inter,system-ui,sans-serif;color:#fff;width:auto;height:auto;padding:8px 12px;border-radius:999px}
@media (prefers-reduced-motion:reduce){.qz-float,.qz-float .e{animation-duration:.01s}}`;
    document.head.appendChild(st); }
  function float(m, big){ if(!m || !m.e) return; css();
    if(document.querySelectorAll(".qz-float").length > 40) return;
    const d = document.createElement("div"), isMsg = m.e.length > 4; d.className = "qz-float" + (isMsg ? " msg" : "");
    d.style.left = (6 + Math.random()*82) + "vw"; d.style.setProperty("--d", (3.2 + Math.random()*1.4) + "s"); d.style.setProperty("--s", (big ? 64 : 40) + "px");
    const e = document.createElement("span"); e.className = "e"; e.textContent = m.e; d.appendChild(e);
    if(m.n){ const t = document.createElement("span"); t.className = "t"; t.textContent = String(m.n).slice(0,24); d.appendChild(document.createElement("br")); d.appendChild(t); }
    document.body.appendChild(d); setTimeout(() => d.remove(), 5200); }
  // Buttons for the lobby. send(payload) broadcasts it; we also show it on our own screen.
  function bar(){ css(); return `<div class="qz-rbar" id="qzRbar">${EMO.map(x=>`<button type="button" data-r="${x}" aria-label="Send ${x}">${x}</button>`).join("")}</div>
    <div class="qz-rbar" style="margin-top:10px">${CHEERS.map(x=>`<button type="button" class="ch" data-r="${x}">${x}</button>`).join("")}</div>`; }
  function bind(root, name, send){ (root||document).querySelectorAll(".qz-rbar button").forEach(b => b.onclick = () => {
      const now = Date.now(); if(now - last < 700) return; last = now;
      const m = { e: b.dataset.r, n: name }; float(m); try{ send(m); }catch(e){} SFX.play("join"); }); }
  return { float, bar, bind };
})();

const LOGO = `<svg viewBox="0 -1.5 67 67" aria-hidden="true"><rect y="-1.5" width="67" height="67" rx="15" fill="#06130f"/><path d="M5 50 L16.5 14 H23.5 L35 50 H27 L20 27 L13 50 Z" fill="#fff"/><circle cx="20" cy="40" r="2.7" fill="#19c37d"/><path d="M18.9 41 H21.1 L21.9 47 H18.1 Z" fill="#19c37d"/><path d="M37 14 H45 L49.5 25 L54 14 H62 L53.5 32 V50 H45.5 V32 Z" fill="#fff"/></svg>`;

const TYPE_LABEL = { mcq:"Multiple choice", msq:"Checkbox (more than one)", blank:"Type the answer", open:"Open-ended", poll:"Poll" };

window.QZ = { sb, $, esc, KEYS, modal, closeModal, toast, friendly, rpc, shuffle, LOGO, TYPE_LABEL, avatar, sfx: SFX, react: REACT };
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
