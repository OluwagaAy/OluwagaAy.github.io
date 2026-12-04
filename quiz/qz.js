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
  const c = AV_COL[pick(AV_COL.length)], d = "#10201a", head = pick(11), eyes = pick(8), mouth = pick(7), extra = pick(10), sz = size||36, dl = (pick(40)/10).toFixed(1);
  let g = "";
  // ears / head extras behind the face
  if(head===1) g += `<path d="M22 40 L28 10 L46 30Z M78 40 L72 10 L54 30Z" fill="${c}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/><path d="M28 32 L30 19 L39 29Z M72 32 L70 19 L61 29Z" fill="#fff" opacity=".55"/>`;
  if(head===2) g += `<circle cx="27" cy="26" r="11" fill="${c}" stroke="${d}" stroke-width="3"/><circle cx="73" cy="26" r="11" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  if(head===3) g += `<ellipse cx="36" cy="18" rx="7" ry="17" fill="${c}" stroke="${d}" stroke-width="3"/><ellipse cx="64" cy="18" rx="7" ry="17" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  if(head===4) g += `<line x1="50" y1="22" x2="50" y2="8" stroke="${d}" stroke-width="3"/><circle cx="50" cy="7" r="5" fill="#ffd43b" stroke="${d}" stroke-width="3"/>`;
  if(head===5) g += `<path d="M38 26 Q30 14 26 8 M62 26 Q70 14 74 8" stroke="${d}" stroke-width="3" fill="none"/><circle cx="26" cy="8" r="5" fill="${c}" stroke="${d}" stroke-width="3"/><circle cx="74" cy="8" r="5" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  if(head===7) g += `<path d="M24 34 L20 14 L38 26Z M76 34 L80 14 L62 26Z" fill="${c}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  if(head===8) g += `<path d="M30 30 Q22 12 34 4 Q34 18 40 26Z M70 30 Q78 12 66 4 Q66 18 60 26Z" fill="#fff4e6" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  if(head===9) g += `<path d="M34 28 L38 8 L44 24 L50 4 L56 24 L62 8 L66 28Z" fill="#ff6b6b" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  if(head===10) g += `<path d="M20 48 Q12 30 22 22 Q26 34 30 38Z M80 48 Q88 30 78 22 Q74 34 70 38Z" fill="${c}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  // face shape
  if(head===4) g += `<rect x="18" y="22" width="64" height="62" rx="14" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  else if(head===6) g += `<path d="M18 56 Q18 18 50 18 Q82 18 82 56 V88 L72 80 L61 88 L50 80 L39 88 L28 80 L18 88Z" fill="${c}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  else g += `<ellipse cx="50" cy="56" rx="33" ry="31" fill="${c}" stroke="${d}" stroke-width="3"/>`;
  g += `<ellipse cx="42" cy="40" rx="14" ry="7" fill="#fff" opacity=".25"/>`;
  g += `<g class="av-eyes" style="animation-delay:-${dl}s">`;
  // eyes
  if(eyes===0) g += `<circle cx="38" cy="52" r="4.5" fill="${d}"/><circle cx="62" cy="52" r="4.5" fill="${d}"/>`;
  if(eyes===1) g += `<circle cx="37" cy="51" r="9" fill="#fff" stroke="${d}" stroke-width="2.5"/><circle cx="63" cy="51" r="9" fill="#fff" stroke="${d}" stroke-width="2.5"/><circle cx="39" cy="53" r="4" fill="${d}"/><circle cx="65" cy="53" r="4" fill="${d}"/>`;
  if(eyes===2) g += `<path d="M30 52 Q37 57 44 52 M56 52 Q63 57 70 52" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  if(eyes===3) g += `<circle cx="50" cy="49" r="12" fill="#fff" stroke="${d}" stroke-width="2.5"/><circle cx="52" cy="51" r="5.5" fill="${d}"/><circle cx="54" cy="48" r="1.8" fill="#fff"/>`;
  if(eyes===4) g += `<path d="M31 54 Q37 46 43 54 M57 54 Q63 46 69 54" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  if(eyes===5) g += `<circle cx="38" cy="52" r="4.5" fill="${d}"/><path d="M56 52 Q62 48 68 52" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  if(eyes===6) g += `<path d="M38 44 l2.4 5 5.4.6-4 3.7 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.7 5.4-.6z M62 44 l2.4 5 5.4.6-4 3.7 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.7 5.4-.6z" fill="#ffd43b" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>`;
  if(eyes===7) g += `<path d="M30 50 H44 M56 50 H70" stroke="${d}" stroke-width="3.5" stroke-linecap="round"/><circle cx="37" cy="54" r="3" fill="${d}"/><circle cx="63" cy="54" r="3" fill="${d}"/>`;
  g += `</g><g class="av-mouth">`;
  // mouth
  if(mouth===0) g += `<path d="M40 67 Q50 76 60 67" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  if(mouth===1) g += `<path d="M39 65 H61 Q60 79 50 79 Q40 79 39 65Z" fill="${d}"/><path d="M44 74 Q50 71 56 74 Q54 79 50 79 Q46 79 44 74Z" fill="#ff8787"/>`;
  if(mouth===2) g += `<path d="M41 67 Q50 74 59 67" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M47 70 V76 Q50 80 53 76 V70" fill="#ff8787" stroke="${d}" stroke-width="2"/>`;
  if(mouth===3) g += `<rect x="38" y="65" width="24" height="10" rx="5" fill="#fff" stroke="${d}" stroke-width="3"/><path d="M46 65 V75 M54 65 V75" stroke="${d}" stroke-width="2"/>`;
  if(mouth===4) g += `<ellipse cx="50" cy="70" rx="5" ry="6" fill="${d}"/>`;
  if(mouth===5) g += `<path d="M40 66 Q50 74 60 66" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M52 70 Q58 70 58 76 Q58 82 53 80 Q50 78 51 72Z" fill="#ff8787" stroke="${d}" stroke-width="2"/>`;
  if(mouth===6) g += `<path d="M38 66 Q50 74 62 66" stroke="${d}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M43 69 L45 75 L47 70 M53 70 L55 75 L57 69" fill="#fff" stroke="${d}" stroke-width="1.8" stroke-linejoin="round"/>`;
  g += `</g>`;
  // extras
  if(extra===1) g += `<ellipse cx="28" cy="63" rx="6" ry="3.5" fill="#ff6b9d" opacity=".55"/><ellipse cx="72" cy="63" rx="6" ry="3.5" fill="#ff6b9d" opacity=".55"/>`;
  if(extra===2 && eyes!==3) g += `<circle cx="37" cy="52" r="11" fill="none" stroke="${d}" stroke-width="3"/><circle cx="63" cy="52" r="11" fill="none" stroke="${d}" stroke-width="3"/><path d="M48 52 H52" stroke="${d}" stroke-width="3"/>`;
  if(extra===3) g += `<g fill="${d}" opacity=".45"><circle cx="28" cy="62" r="1.6"/><circle cx="33" cy="65" r="1.6"/><circle cx="27" cy="67" r="1.6"/><circle cx="72" cy="62" r="1.6"/><circle cx="67" cy="65" r="1.6"/><circle cx="73" cy="67" r="1.6"/></g>`;
  if(extra===4 && head!==4 && head!==5) g += `<path d="M38 28 L50 2 L62 28Z" fill="#ffd43b" stroke="${d}" stroke-width="3" stroke-linejoin="round"/><circle cx="50" cy="3" r="4" fill="#ff6b6b" stroke="${d}" stroke-width="2"/><path d="M42 20 L58 20" stroke="#ff6b6b" stroke-width="3"/>`;
  if(extra===5 && head!==4 && head!==5) g += `<path d="M50 26 L38 18 V34Z M50 26 L62 18 V34Z" fill="#f783ac" stroke="${d}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="50" cy="26" r="4" fill="#f783ac" stroke="${d}" stroke-width="2.5"/>`;
  if(extra===6 && eyes!==3) g += `<path d="M24 46 H76 V52 Q76 62 63 62 Q53 62 52 54 H48 Q47 62 37 62 Q24 62 24 52Z" fill="#10201a"/><path d="M30 49 L38 49" stroke="#fff" stroke-width="2" opacity=".6"/>`;
  if(extra===7 && head!==4) g += `<path d="M14 58 Q14 22 50 22 Q86 22 86 58" fill="none" stroke="${d}" stroke-width="4"/><rect x="8" y="52" width="12" height="20" rx="5" fill="#ff6b6b" stroke="${d}" stroke-width="3"/><rect x="80" y="52" width="12" height="20" rx="5" fill="#ff6b6b" stroke="${d}" stroke-width="3"/>`;
  if(extra===8 && head!==4 && head!==5) g += `<path d="M32 30 L36 14 L44 24 L50 10 L56 24 L64 14 L68 30Z" fill="#ffd43b" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`;
  if(extra===9) g += `<path d="M20 40 Q50 24 80 40 L80 46 Q50 32 20 46Z" fill="#4dabf7" stroke="${d}" stroke-width="2.5"/>`;
  return `<svg class="av" width="${sz}" height="${sz}" viewBox="0 0 100 100" aria-hidden="true" style="flex:none;vertical-align:middle;animation-delay:-${dl}s">${g}</svg>`;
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
    count(){ const c = ac(); if(!c) return; const t = c.currentTime; tone(880, t, 0.13, "square", 0.13); tone(1760, t, 0.06, "sine", 0.06); },
    countLast(){ const c = ac(); if(!c) return; const t = c.currentTime; tone(1320, t, 0.28, "square", 0.15); tone(2640, t, 0.12, "sine", 0.07); },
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

/* ---------- Live activities: poll, word cloud, open wall, rating, Q&A (shared by big screen and phones) ---------- */
const ACT_TYPES = ["poll","cloud","wall","rating","qa"];
const PAL = ["#2f6fed","#0f9d6b","#f08a24","#d6336c","#7b4bd6","#0ea5a4","#c48a00","#e5484d"];
const NOTE = ["#fff3b0","#c9f2dc","#ffd6e0","#d6e6ff","#ffe1c2","#e6dcff"];
const hashN = s => { let h = 7; for(const c of String(s)) h = (h*31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const MOOD = ["😟","🙁","😐","🙂","🤩"];
const ACT = {
  is: t => ACT_TYPES.includes(t),
  label: { poll:"📊 Poll", cloud:"☁️ Word cloud", wall:"📝 Open answers", rating:"⭐ Rating", qa:"🙋 Q&A" },
  waiting(big){ return `<div class="act-wait">${big ? "Waiting for the first answer" : "Be the first to answer"}<span class="dots"><i></i><i></i><i></i></span></div>`; },
  /* el: container; q: question {id,type,options,max}; agg: server results; o: {big, mine, onVote, onHide} */
  render(el, q, agg, o){
    o = o || {}; agg = agg || {};
    const kind = q.type, sig = kind + ":" + q.id;
    if(el.dataset.act !== sig){ el.dataset.act = sig; el.className = "act act-" + kind + (o.big ? " big" : ""); el.innerHTML = ""; el._seen = new Set(); }
    const n = agg.n || 0;
    if(kind === "poll"){
      const counts = agg.counts || (q.options||[]).map(() => 0), tot = counts.reduce((a,b) => a+b, 0), top = Math.max(0, ...counts);
      if(!el.querySelector(".ap-row")) el.innerHTML = (q.options||[]).map((op,k) => `<div class="ap-row" data-k="${k}" style="--c:${PAL[k%8]}"><div class="ap-lab"><span>${esc(op)}</span><b></b></div><div class="ap-bar"><i></i></div></div>`).join("");
      el.querySelectorAll(".ap-row").forEach(r => { const k = +r.dataset.k, c = counts[k] || 0, pct = tot ? Math.round(100*c/tot) : 0;
        r.querySelector("i").style.width = Math.max(pct, c ? 3 : 0) + "%"; r.querySelector("b").textContent = `${pct}%` + (o.big ? ` · ${c}` : "");
        r.classList.toggle("lead", tot > 0 && c === top); r.classList.toggle("mine", Array.isArray(o.mine) && o.mine.includes(k)); });
      return;
    }
    if(kind === "rating"){
      const mx = agg.max || q.max || 5, counts = agg.counts || Array(mx).fill(0), peak = Math.max(1, ...counts), avg = agg.avg;
      if(!el.querySelector(".ar-cols")) el.innerHTML = `<div class="ar-head"><div class="ar-avg"><span class="ar-mood"></span><b></b><small>/ ${mx} average</small></div></div>
        <div class="ar-cols">${counts.map((_,i) => `<div class="ar-col"><span class="ar-n"></span><div class="ar-bar"><i style="--c:${PAL[i%8]}"></i></div><span class="ar-k">${i+1}</span></div>`).join("")}</div>
        ${(q.options||[]).length >= 2 ? `<div class="ar-ends"><span>${esc(q.options[0])}</span><span>${esc(q.options[1])}</span></div>` : ""}`;
      el.querySelector(".ar-avg b").textContent = avg != null ? avg : "–";
      el.querySelector(".ar-mood").textContent = avg != null ? MOOD[Math.min(4, Math.floor((avg-1) / Math.max(mx-1,1) * 4.999))] : "🤔";
      el.querySelectorAll(".ar-col").forEach((c,i) => { c.querySelector("i").style.height = (100 * (counts[i]||0) / peak) + "%"; c.querySelector(".ar-n").textContent = counts[i] || ""; c.classList.toggle("mine", Array.isArray(o.mine) && o.mine[0] == i+1); });
      return;
    }
    if(kind === "cloud"){
      const words = (agg.words || []).slice(0, 60);
      if(!words.length){ if(!el.querySelector(".act-wait")) el.innerHTML = ACT.waiting(o.big); return; }
      el.querySelector(".act-wait")?.remove();
      let box = el.querySelector(".ac-box"); if(!box){ box = document.createElement("div"); box.className = "ac-box"; el.appendChild(box); }
      const max = words[0][1], min = words[words.length-1][1];
      const mineSet = new Set((Array.isArray(o.mine) ? o.mine : []).map(w => String(w).trim().toLowerCase()));
      const keep = new Set(words.map(w => w[0]));
      box.querySelectorAll(".ac-w").forEach(x => { if(!keep.has(x.dataset.w)) x.remove(); });
      const els = words.map(([w, c], i) => {
        let sp = box.querySelector(`[data-w="${CSS.escape(w)}"]`);
        if(!sp){ sp = document.createElement("span"); sp.dataset.w = w; sp.textContent = w; sp.className = "ac-w new"; sp.style.color = PAL[hashN(w) % 8]; box.appendChild(sp); setTimeout(() => sp.classList.remove("new"), 50); }
        sp.title = c + (c === 1 ? " vote" : " votes"); sp.classList.toggle("mine", mineSet.has(w));
        return { sp, w, t: max === min ? 0.6 : (c - min) / (max - min), rot: i > 0 && hashN(w + "r") % 4 === 0 };
      });
      /* spiral packing: biggest word in the middle, the rest placed outward without overlapping */
      const W = box.clientWidth || 600, H = box.clientHeight || 300;
      let scale = 1;
      for(let attempt = 0; attempt < 6; attempt++){
        const lo = (o.big ? 22 : 14) * scale, hi = (o.big ? 110 : 52) * scale, placed = []; let fitAll = true;
        for(const e of els){
          const fs = Math.max(11, Math.round(lo + (hi - lo) * Math.sqrt(e.t)));
          e.sp.style.fontSize = fs + "px"; e.sp.style.fontWeight = e.t > .5 ? 800 : e.t > .2 ? 700 : 600;
          const bw = e.sp.offsetWidth + 6, bh = e.sp.offsetHeight * 0.82 + 2, w = e.rot ? bh : bw, h = e.rot ? bw : bh;
          let ok = false;
          for(let k = 0; k < 900; k++){
            const a = k * 0.35, r = k * (o.big ? 1.6 : 1.1), x = r * Math.cos(a) * 1.5, y = r * Math.sin(a) * 0.85;
            if(Math.abs(x) + w / 2 > W / 2 || Math.abs(y) + h / 2 > H / 2) { if(r > Math.max(W, H)) break; continue; }
            if(placed.every(q => Math.abs(q.x - x) * 2 >= q.w + w || Math.abs(q.y - y) * 2 >= q.h + h)){ placed.push({ x, y, w, h }); e.x = x; e.y = y; ok = true; break; }
          }
          if(!ok){ fitAll = false; break; }
        }
        if(fitAll) break; scale *= 0.84;
      }
      els.forEach(e => { e.sp.style.transform = `translate(-50%,-50%) translate(${Math.round(e.x || 0)}px,${Math.round(e.y || 0)}px) rotate(${e.rot ? -90 : 0}deg)`; });
      return;
    }
    if(kind === "wall"){
      const notes = agg.notes || [];
      if(!notes.length){ if(!el.querySelector(".act-wait")) el.innerHTML = ACT.waiting(o.big); return; }
      el.querySelector(".act-wait")?.remove();
      let box = el.querySelector(".aw-box"); if(!box){ box = document.createElement("div"); box.className = "aw-box"; el.appendChild(box); }
      notes.slice().reverse().forEach(([id, t]) => { if(el._seen.has(id)) return; el._seen.add(id);
        const d = document.createElement("div"); d.className = "aw-note pop"; d.textContent = t;
        d.style.background = NOTE[id % NOTE.length]; d.style.setProperty("--r", ((hashN(id) % 7) - 3) + "deg"); box.prepend(d); });
      return;
    }
    if(kind === "qa"){
      const items = agg.items || [];
      if(!items.length){ el.innerHTML = ACT.waiting(o.big); return; }
      const voted = o.voted || new Set();
      el.innerHTML = `<div class="aq-list">${items.map((it, i) => `<div class="aq-item ${el._seen.has(it.id) ? "" : "pop"}" data-id="${it.id}">
          ${o.big ? `<span class="aq-rank">${i+1}</span>` : ""}<span class="aq-t">${esc(it.t)}</span>
          ${o.onVote ? `<button class="aq-v ${voted.has(it.id) ? "on" : ""}" data-v="${it.id}" aria-label="Upvote">👍 <b>${it.v}</b></button>` : `<span class="aq-v on">👍 <b>${it.v}</b></span>`}
          ${o.onHide ? `<button class="aq-x" data-x="${it.id}" title="Hide this question">✕</button>` : ""}</div>`).join("")}</div>`;
      items.forEach(it => el._seen.add(it.id));
      if(o.onVote) el.querySelectorAll("[data-v]").forEach(b => b.onclick = () => o.onVote(+b.dataset.v, b));
      if(o.onHide) el.querySelectorAll("[data-x]").forEach(b => b.onclick = () => o.onHide(+b.dataset.x));
      return;
    }
  }
};

/* ---------- Avatar playground: players wander, bump, chomp, hug, dance and laugh while they wait ---------- */
const PLAY = (() => {
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  function trickEl(av, cls, ms){ av.classList.remove(cls); void av.offsetWidth; av.classList.add(cls); setTimeout(() => av.classList.remove(cls), ms || 1300); }
  const SOLO = [["t-dance","💃"],["t-laugh","😂"],["t-jump","🎉"],["t-spin","🌀"],["t-sleep","💤"],["t-dance","🕺"],["t-laugh","🤣"],["t-jump","🔥"]];
  function create(stage, opts){
    opts = opts || {};
    const pets = new Map(); let timer = null, lastReal = 0;
    const W = () => Math.max(stage.clientWidth - 86, 10), H = () => Math.max(stage.clientHeight - 100, 10);
    const place = (p, x, y, fast) => { const nx = clamp(x, 0, W()), ny = clamp(y, 0, H()), moved = Math.abs(nx - (p.x||0)) + Math.abs(ny - (p.y||0)) > 8;
      p.x = nx; p.y = ny; p.el.style.transform = `translate(${p.x}px,${p.y}px)`; p.el.classList.toggle("flip", p.dir < 0);
      if(moved){ p.el.classList.add("walk"); clearTimeout(p.wt); p.wt = setTimeout(() => p.el.classList.remove("walk"), fast ? 800 : 1700); } };
    /* props for real attacks: a chomping mouth, a swinging pillow, a flying boxing glove, a tickling feather */
    const PROPS = {
      chomp: `<svg viewBox="0 0 120 100" width="120" height="100"><g class="jaw-top"><path d="M6 50 Q60 -18 114 50 Z" fill="#e8455a"/><path d="M18 50 l8 12 l8-12 l8 12 l8-12 l8 12 l8-12 l8 12 l8-12 l8 12 l8-12 l8 12" fill="#fff"/></g><g class="jaw-bot"><path d="M6 50 Q60 118 114 50 Z" fill="#c22f47"/><path d="M18 50 l8-12 l8 12 l8-12 l8 12 l8-12 l8 12 l8-12 l8 12 l8-12 l8 12 l8-12" fill="#fff"/><ellipse cx="60" cy="70" rx="22" ry="9" fill="#ff8fa0"/></g></svg>`,
      pillow: `<svg viewBox="0 0 110 70" width="130" height="84"><path d="M8 12 Q55 -2 102 12 Q112 35 102 58 Q55 72 8 58 Q-2 35 8 12 Z" fill="#f7f2ff" stroke="#c9b8f0" stroke-width="3"/><path d="M8 12 Q55 26 102 12 M8 58 Q55 44 102 58" stroke="#d9ccf7" stroke-width="2" fill="none"/><circle cx="8" cy="12" r="5" fill="#c9b8f0"/><circle cx="102" cy="12" r="5" fill="#c9b8f0"/><circle cx="8" cy="58" r="5" fill="#c9b8f0"/><circle cx="102" cy="58" r="5" fill="#c9b8f0"/></svg>`,
      bonk: `<span class="glove">🥊</span>`,
      tickle: `<span class="feather">🪶</span>`
    };
    const prop = (kind, x, y, cls, ms) => { const e = document.createElement("div"); e.className = "pg-prop " + cls; e.innerHTML = PROPS[kind]; e.style.left = x + "px"; e.style.top = y + "px"; stage.appendChild(e); setTimeout(() => e.remove(), ms || 1400); return e; };
    const say = (p, txt) => { const b = document.createElement("div"); b.className = "pet-say"; b.textContent = txt; p.el.appendChild(b); setTimeout(() => b.remove(), 1900); };
    const trick = (p, cls, ms) => trickEl(p.el.querySelector(".pet-av"), cls, ms);
    function sync(players){
      const ids = new Set(players.map(p => p.id));
      for(const [id, p] of pets) if(!ids.has(id)){ p.el.classList.add("leave"); setTimeout(() => p.el.remove(), 500); pets.delete(id); }
      players.slice(0, 60).forEach(pl => {
        if(pets.has(pl.id)) return;
        const el = document.createElement("div"); el.className = "pet";
        el.innerHTML = `<div class="pet-av enter"><div class="pet-body"><i class="leg ll"></i><i class="leg lr"></i><i class="arm al"></i><i class="arm ar"></i>${avatar(pl.name, opts.size || 66)}</div></div><div class="pet-name">${esc(pl.name)}</div>`;
        stage.appendChild(el);
        const p = { el, name: pl.name, dir: 1 }; pets.set(pl.id, p);
        place(p, Math.random() * W(), Math.random() * H());
        el.onclick = () => { trick(p, rnd(SOLO)[0]); say(p, rnd(["Hehe 😄","Hey! 👋","Wheee 🎉","Boop!"])); };
        setTimeout(() => say(p, rnd(["Hi! 👋","I'm here! 🙌","Let's gooo 🚀","Hello class 😄"])), 400);
      });
    }
    const burst = (p, emo) => { for(let i = 0; i < 7; i++){ const e = document.createElement("span"); e.className = "pg-burst"; e.textContent = emo;
        e.style.left = (p.x + 40) + "px"; e.style.top = (p.y + 30) + "px"; e.style.setProperty("--dx", (Math.random()*140-70) + "px"); e.style.setProperty("--dy", (-40-Math.random()*80) + "px");
        stage.appendChild(e); setTimeout(() => e.remove(), 1200); } };
    /* real moves sent from students' phones */
    function fight(fromId, toId, kind){
      const a = pets.get(fromId), b = pets.get(toId); if(!a || !b) return; lastReal = Date.now();
      a.dir = b.x >= a.x ? 1 : -1; a.el.style.transitionDuration = ".8s"; a.el.style.zIndex = 5;
      place(a, b.x - 64 * a.dir, b.y, true); setTimeout(() => { a.el.style.transitionDuration = ""; a.el.style.zIndex = ""; }, 900);
      say(a, { bonk:"🥊 Here I come!", chomp:"😋 Yum yum…", pillow:"🪶 Pillow fight!", tickle:"🤣 Tickle time!" }[kind] || "👊");
      setTimeout(() => say(b, "😱"), 500);
    }
    function resolve(fromId, toId, kind, hit){
      const a = pets.get(fromId), b = pets.get(toId); if(!a || !b) return; lastReal = Date.now();
      if(!hit){ trick(b, "t-jump"); say(b, "😎 Dodged!"); trick(a, "t-spin"); setTimeout(() => say(a, "😤 Missed!"), 300);
        b.dir = -a.dir; place(b, b.x + 90 * a.dir, b.y + (Math.random() - .5) * 60); return; }
      if(kind === "chomp"){
        const m = prop("chomp", b.x - 17, b.y - 18, "chomping", 2300); trick(a, "t-chomp", 1200); say(a, "😋 CHOMP!");
        setTimeout(() => trick(b, "t-eaten", 2000), 350); setTimeout(() => { m.classList.add("burp"); say(a, "😮‍💨 *burp*"); }, 1500);
        setTimeout(() => say(b, "😱 Let me out!"), 1900); }
      else if(kind === "tickle"){ const f = prop("tickle", b.x + 20, b.y + 10, "tickling", 1700); trick(a, "t-dance"); trick(b, "t-laugh", 1600); say(b, "🤣🤣 Stop it!"); }
      else if(kind === "pillow"){
        const pl = prop("pillow", a.x + (a.dir > 0 ? 40 : -30), a.y - 10, "swing" + (a.dir < 0 ? " left" : ""), 1000); trick(a, "t-punch", 700);
        setTimeout(() => { say(a, "🪶 FLUMP!"); trick(b, "t-bonked", 1400); burst(b, "🪶"); burst(b, "🪶"); }, 380); }
      else {
        const g = prop("bonk", a.x + 30, a.y + 14, "fly" + (a.dir < 0 ? " left" : ""), 700); g.style.setProperty("--dx", (b.x - a.x) + "px"); trick(a, "t-punch", 700);
        setTimeout(() => { say(a, "💥 POW!"); trick(b, "t-bonked", 1400); burst(b, "💥"); const st = prop("tickle", b.x + 14, b.y - 18, "stars", 1500); st.innerHTML = "💫"; }, 330);
        setTimeout(() => say(b, "😵‍💫"), 650); }
    }
    let starEl = null;
    function star(){ starGone(); starEl = document.createElement("div"); starEl.className = "pg-star";
      starEl.style.left = (20 + Math.random() * Math.max(W() - 220, 40)) + "px"; starEl.style.top = (30 + Math.random() * Math.max(H() - 60, 20)) + "px";
      starEl.innerHTML = "⭐<small>Grab it on your phone!</small>"; stage.appendChild(starEl); }
    function starTo(pid){ const p = pets.get(pid), el = starEl; starEl = null; if(!el) return;
      if(p){ el.classList.add("got"); el.style.left = (p.x + 20) + "px"; el.style.top = (p.y - 20) + "px"; setTimeout(() => { trick(p, "t-jump"); say(p, "⭐ +3!"); burst(p, "✨"); }, 600); }
      setTimeout(() => el.remove(), 900); }
    function starGone(){ if(starEl){ const el = starEl; starEl = null; el.classList.add("gone"); setTimeout(() => el.remove(), 500); } }
    function board(list){ let b = stage.querySelector(".pg-board"); if(!list.length){ if(b) b.remove(); return; }
      if(!b){ b = document.createElement("div"); b.className = "pg-board"; stage.appendChild(b); }
      b.innerHTML = `<b>🏆 Lobby champs</b>` + list.map((x, i) => `<div>${["🥇","🥈","🥉"][i]} ${avatar(x.name, 22)} <span>${esc(x.name)}</span> <em>${x.pts}</em></div>`).join(""); }
    function step(){
      const list = [...pets.values()]; if(!list.length) return;
      if(Date.now() - lastReal < 6000){ list.forEach(p => { if(Math.random() < .25) place(p, p.x + (Math.random() - .5) * 120, p.y + (Math.random() - .5) * 60); }); return; }
      list.forEach(p => { if(Math.random() < .5){ const dx = (Math.random() - .5) * 260; p.dir = dx < 0 ? -1 : 1; place(p, p.x + dx, p.y + (Math.random() - .5) * 140); } });
      const a = rnd(list);
      if(list.length >= 2 && Math.random() < .5){
        let b = a; while(b === a) b = rnd(list);
        a.dir = b.x >= a.x ? 1 : -1; place(a, b.x - 64 * a.dir, b.y);
        const kind = rnd(["bonk","chomp","hug","five","bonk","chomp"]);
        setTimeout(() => {
          if(kind === "bonk"){ trick(a, "t-punch", 700); say(a, "💥 POW!"); trick(b, "t-bonked", 1400); setTimeout(() => say(b, "😵‍💫"), 350); }
          else if(kind === "chomp"){ trick(a, "t-chomp", 1200); say(a, "😋 CHOMP!"); trick(b, "t-eaten", 2000); setTimeout(() => say(b, "😱 Hey!"), 250); }
          else if(kind === "hug"){ trick(a, "t-jump"); trick(b, "t-jump"); say(a, "🤗"); say(b, "❤️"); }
          else { trick(a, "t-spin"); trick(b, "t-spin"); say(a, "🙌 High five!"); }
        }, 1000);
      } else { const t = rnd(SOLO); trick(a, t[0], 1700); say(a, t[1]); }
    }
    if(opts.banner !== false){ const bn = document.createElement("div"); bn.className = "pg-banner";
      bn.innerHTML = `📱 <b>Students, look at your phone!</b> Pick a move and tap a classmate to attack 👊 · Hit <b>DODGE</b> 🛡️ · Grab the falling ⭐`; stage.appendChild(bn); }
    if(!calm()) timer = setInterval(() => { if(!document.hidden) step(); }, opts.every || 1700);
    return { sync, stop(){ clearInterval(timer); starGone(); }, count: () => pets.size, has: id => pets.has(id), fight, resolve, star, starTo, starGone, board };
  }
  /* Names (with avatars) parading across the screen: the Masters list. */
  function parade(names, ms){
    if(!names.length) return () => {};
    const ov = document.createElement("div"); ov.className = "parade";
    const lanes = Math.min(6, Math.max(2, Math.ceil(names.length / 2)));
    names.forEach((n, i) => {
      const d = document.createElement("div"); d.className = "parade-m";
      d.style.top = (16 + (i % lanes) * (70 / lanes)) + "vh";
      d.style.animationDelay = (i * 0.9) + "s"; d.style.animationDuration = (7 + (i % 3)) + "s";
      d.innerHTML = `<span class="parade-av">${avatar(n.name, 70)}</span><b>${esc(n.name)}</b><em>${n.pct}%</em>`;
      ov.appendChild(d);
    });
    document.body.appendChild(ov);
    const t = setTimeout(() => ov.remove(), ms || Math.min(30000, 9000 + names.length * 1000));
    return () => { clearTimeout(t); ov.remove(); };
  }
  function confetti(n){
    if(calm()) return;
    for(let i = 0; i < (n || 120); i++){ const c = document.createElement("i"); c.className = "qz-conf";
      c.style.left = Math.random() * 100 + "vw"; c.style.background = PAL[i % 8]; c.style.animationDelay = Math.random() * 1.2 + "s";
      c.style.animationDuration = 2.4 + Math.random() * 2 + "s"; c.style.setProperty("--x", (Math.random() * 200 - 100) + "px");
      document.body.appendChild(c); setTimeout(() => c.remove(), 5000); }
  }
  /* Lobby battle referee (runs on the teacher's screen). Phones send moves over the game channel. */
  function hostGame(chan, pg){
    let on = true, roster = [], star = null, sT = null, dT = null;
    const pts = {}, pend = new Map(), last = {};
    const name = id => (roster.find(p => p.id === id) || {}).name || "";
    const send = (event, payload) => { if(on) try{ chan.send({ type:"broadcast", event, payload }); }catch(e){} };
    const add = (id, n) => { pts[id] = (pts[id] || 0) + n; };
    const drawBoard = () => pg.board(Object.entries(pts).filter(([id, v]) => v > 0 && name(id)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, v]) => ({ name: name(id), pts: v })));
    const atk = a => {
      if(!on || !a || !a.id || !pg.has(a.from) || !pg.has(a.to) || a.from === a.to) return;
      const now = Date.now(); if(now - (last[a.from] || 0) < 1200) return; last[a.from] = now;
      const kind = ["bonk","chomp","pillow","tickle"].includes(a.kind) ? a.kind : "bonk";
      pg.fight(a.from, a.to, kind); pend.set(a.id, { a, dodged: false });
      setTimeout(() => { const p = pend.get(a.id); pend.delete(a.id); if(!on || !p) return;
        const hit = !p.dodged; add(hit ? a.from : a.to, 1); pg.resolve(a.from, a.to, kind, hit); drawBoard();
        send("res", { id: a.id, from: a.from, to: a.to, hit, kind, pts: { [a.from]: pts[a.from] || 0, [a.to]: pts[a.to] || 0 } }); }, 2000);
    };
    const dodge = d => { const p = d && pend.get(d.id); if(p && p.a.to === d.pid) p.dodged = true; };
    const grab = g => { if(!on || !star || !g || g.id !== star.id || !pg.has(g.pid)) return;
      star = null; clearTimeout(sT); add(g.pid, 3); pg.starTo(g.pid); drawBoard();
      send("starwon", { id: g.id, pid: g.pid, name: name(g.pid), pts: pts[g.pid] }); schedule(); };
    function drop(){ if(!on) return; if(roster.length < 2) return schedule();
      star = { id: Math.random().toString(36).slice(2, 9) }; pg.star(); send("star", { id: star.id });
      sT = setTimeout(() => { if(star){ const id = star.id; star = null; pg.starGone(); send("starwon", { id, pid: null }); } schedule(); }, 7000); }
    function schedule(){ clearTimeout(dT); dT = setTimeout(drop, 11000 + Math.random() * 9000); }
    chan.on("broadcast", { event:"atk" }, m => atk(m.payload))
        .on("broadcast", { event:"dodge" }, m => dodge(m.payload))
        .on("broadcast", { event:"grab" }, m => grab(m.payload));
    const hb = setInterval(() => { if(roster.length) send("roster", { list: roster }); }, 5000);
    let sig = ""; schedule();
    return { send, champ(){ const top = Object.entries(pts).filter(([id, v]) => v > 0 && name(id)).sort((a, b) => b[1] - a[1])[0]; return top ? { id: top[0], name: name(top[0]) } : null; },
      roster(list){ roster = list.map(p => ({ id: p.id, name: p.name })); const s = roster.map(p => p.id).join(","); if(s !== sig){ sig = s; send("roster", { list: roster }); } },
      stop(){ on = false; clearTimeout(dT); clearTimeout(sT); clearInterval(hb); pg.starGone(); }, _test: { atk, dodge, grab, drop } };
  }
  return { create, parade, confetti, trick: trickEl, SOLO, hostGame };
})();

const LOGO = `<svg viewBox="0 -1.5 67 67" aria-hidden="true"><rect y="-1.5" width="67" height="67" rx="15" fill="#06130f"/><path d="M5 50 L16.5 14 H23.5 L35 50 H27 L20 27 L13 50 Z" fill="#fff"/><circle cx="20" cy="40" r="2.7" fill="#19c37d"/><path d="M18.9 41 H21.1 L21.9 47 H18.1 Z" fill="#19c37d"/><path d="M37 14 H45 L49.5 25 L54 14 H62 L53.5 32 V50 H45.5 V32 Z" fill="#fff"/></svg>`;

const TYPE_LABEL = { mcq:"Multiple choice", msq:"Checkbox (more than one)", blank:"Type the answer", open:"Open-ended", poll:"Poll", cloud:"Word cloud", wall:"Open answers wall", rating:"Rating scale", qa:"Q&A" };

/* Last-5-seconds countdown: a beep and a big pulsing number for 5, 4, 3, 2, 1. Call it on every timer tick. */
const CD = (() => {
  let key = "", lastN = null;
  function update(k, left, big){
    if(k !== key){ key = k; lastN = null; }
    const n = Math.ceil(left);
    if(left <= 0 || n > 5){ if(n > 5) lastN = null; return; }
    if(n === lastN) return; lastN = n;
    SFX.play(n === 1 ? "countLast" : "count");
    document.querySelectorAll(".qz-cd").forEach(x => x.remove());
    const el = document.createElement("div"); el.className = "qz-cd" + (big ? " big" : "") + (n <= 2 ? " hot" : ""); el.textContent = n;
    document.body.appendChild(el); setTimeout(() => el.remove(), 950);
  }
  function reset(){ key = ""; lastN = null; }
  return { update, reset };
})();
window.QZ = { sb, $, esc, KEYS, modal, closeModal, toast, friendly, rpc, shuffle, LOGO, TYPE_LABEL, avatar, sfx: SFX, react: REACT, act: ACT, play: PLAY, countdown: CD };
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
