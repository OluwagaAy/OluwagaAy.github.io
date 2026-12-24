/* Coach AY: menu, date-based offers, spot-the-phish, latest job, keyhole photo. */
{
const $=(s,r=document)=>r.querySelector(s);
const b=$('.burger'),m=$('.menu');
if(b&&m){
  const set=o=>{m.classList.toggle('open',o);b.setAttribute('aria-expanded',o);};
  b.addEventListener('click',()=>set(!m.classList.contains('open')));
  m.addEventListener('click',e=>{if(e.target.closest('a'))set(false);});
  document.addEventListener('click',e=>{if(!e.target.closest('.top'))set(false);});
  $('.top').addEventListener('focusout',e=>{if(e.relatedTarget&&!e.relatedTarget.closest('.top'))set(false);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&m.classList.contains('open')){set(false);b.focus();}});
}

/* Keyhole photo: moves a little with the mouse, like looking through a real keyhole. */
const key=$('#keyphoto');
if(key&&matchMedia('(hover:hover) and (prefers-reduced-motion: no-preference)').matches){
  let raf;$('.hero-home').addEventListener('pointermove',e=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{
    const x=e.clientX/innerWidth-.5,y=e.clientY/innerHeight-.5;key.setAttribute('transform',`translate(${(-x*18).toFixed(1)} ${(-y*12).toFixed(1)})`);});});
}

/* Spot the phish. data-w = why it is a warning sign. data-ok = fine on its own. */
const mail=$('#mail-demo');
if(mail){
  const hits=[...mail.querySelectorAll('[data-w]')],holes=[...document.querySelectorAll('.holes svg')],t=$('#why-t'),d=$('#why-d'),n=$('#found'),show=$('#showall');
  let found=0;
  const ask='Show me all five',t0=t.textContent,d0=d.textContent;
  const mark=el=>{if(el.classList.contains('hit'))return;el.classList.add('hit');el.setAttribute('aria-pressed','true');holes[found]?.classList.add('on');found++;n.textContent=`${found} of ${hits.length} found`;if(found===hits.length)show.textContent='Start again';};
  const reset=()=>{found=0;mail.querySelectorAll('button').forEach(b=>{b.classList.remove('hit','ok');b.setAttribute('aria-pressed','false');});holes.forEach(h=>h.classList.remove('on'));n.textContent=`0 of ${hits.length} found`;t.textContent=t0;d.textContent=d0;show.textContent=ask;};
  mail.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed','false'));
  mail.addEventListener('click',e=>{const el=e.target.closest('button');if(!el)return;
    if(el.dataset.w){const last=!el.classList.contains('hit')&&found===hits.length-1;mark(el);t.textContent=el.dataset.t;d.textContent=el.dataset.w+(last?' That was the last one. Would everyone on your team catch all five?':'');}
    else{el.classList.add('ok');el.setAttribute('aria-pressed','true');t.textContent='Not a warning sign on its own';d.textContent=el.dataset.ok;}});
  show.addEventListener('click',()=>{if(found===hits.length){reset();return;}hits.forEach(mark);t.textContent='All five are marked';d.textContent='Tap any yellow part to read why it matters.';});
}

/* Latest #JobOfTheDay, read from the public Tech-Jobs-Desk repo. If it can't load, the link to the channel stays. */
const job=$('#job');
if(job)(async()=>{
  const iso=t=>new Date(t+36e5).toISOString().slice(0,10); /* Lagos is UTC+1 all year */
  for(let i=0;i<10;i++){
    const day=iso(Date.now()-i*864e5);let md;
    try{const r=await fetch(`https://raw.githubusercontent.com/OluwagaAy/Tech-Jobs-Desk/main/jobs/${day}.md`);if(!r.ok)continue;md=await r.text();}catch(e){return;}
    const h=md.match(/^###\s+(.+)$/m);if(!h)continue;
    const p=h[1].split(',').map(x=>x.trim()),want=(md.match(/\*\*They want:\*\*\s*(.+)/)||[])[1]||'';
    $('#job-when').textContent='Job of the day, '+new Date(day+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
    $('#job-title').textContent=p[0];$('#job-co').textContent=p.slice(1).join(', ');
    const ul=$('#job-want');ul.replaceChildren(...want.replace(/[`*]/g,'').split(';').map(x=>x.trim()).filter(x=>x&&x.length<120).slice(0,4).map(x=>{const li=document.createElement('li');li.textContent=x[0].toUpperCase()+x.slice(1);return li;}));
    ul.hidden=$('#job-wh').hidden=!ul.children.length;
    const a=$('#job-apply');a.href='go.html?j='+day;a.textContent='See the job and apply';
    $('#job-cv').hidden=false;return;
  }
})();

/* Open a training when someone arrives with its #link. */
const openHash=()=>{const el=location.hash.length>1&&document.getElementById(location.hash.slice(1));if(el&&el.tagName==='DETAILS'){el.open=true;el.scrollIntoView();}};
addEventListener('hashchange',openHash);openHash();

/* The dotted portrait is 80 KB, so it loads only when someone scrolls near it. */
const pc=$('#pcloud');
if(pc){const po=new IntersectionObserver(([e])=>{if(!e.isIntersecting)return;po.disconnect();const s=document.createElement('script');s.src='js/portrait.js?v=3';document.body.append(s);},{rootMargin:'500px'});po.observe(pc);}
}
