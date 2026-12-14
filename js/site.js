/* shared: mobile menu, reveal on scroll, hero network */
(()=>{
const b=document.querySelector('.burger'),m=document.querySelector('.menu');
if(b&&m){b.addEventListener('click',()=>{const o=m.classList.toggle('open');b.setAttribute('aria-expanded',o);});
  m.addEventListener('click',e=>{if(e.target.closest('a'))m.classList.remove('open');});}
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}}),{threshold:.12});
document.querySelectorAll('.reveal').forEach(el=>io.observe(el));
document.querySelectorAll('[data-count]').forEach(el=>{const n=+el.dataset.count,s=el.dataset.suffix||'';el.textContent=n+s;if(reduce)return;
  const o=new IntersectionObserver(([e])=>{if(!e.isIntersecting)return;o.disconnect();let t0;const st=ts=>{t0??=ts;const p=Math.min(1,(ts-t0)/1100);el.textContent=Math.round(n*(1-(1-p)**3))+s;if(p<1)requestAnimationFrame(st);};requestAnimationFrame(st);},{threshold:.5});o.observe(el);});
const cv=document.getElementById('net');if(!cv)return;
const cx=cv.getContext('2d');let W,H,nodes=[],raf;
function size(){const r=cv.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;cv.width=W*d;cv.height=H*d;cx.setTransform(d,0,0,d,0,0);
  let s=7;const rnd=()=>(s=s*16807%2147483647)/2147483647;nodes=Array.from({length:Math.round(Math.min(70,W*H/16000))},()=>({x:rnd()*W,y:rnd()*H,vx:(rnd()-.5)*.22,vy:(rnd()-.5)*.22,r:1+rnd()*1.8}));}
function frame(){cx.clearRect(0,0,W,H);
  for(const a of nodes){a.x+=a.vx;a.y+=a.vy;if(a.x<0||a.x>W)a.vx*=-1;if(a.y<0||a.y>H)a.vy*=-1;}
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const a=nodes[i],c=nodes[j],d=Math.hypot(a.x-c.x,a.y-c.y);if(d<130){cx.strokeStyle=`rgba(25,195,125,${(1-d/130)*.25})`;cx.beginPath();cx.moveTo(a.x,a.y);cx.lineTo(c.x,c.y);cx.stroke();}}
  cx.fillStyle='rgba(25,195,125,.8)';for(const a of nodes){cx.beginPath();cx.arc(a.x,a.y,a.r,0,7);cx.fill();}
  if(!reduce)raf=requestAnimationFrame(frame);}
size();new ResizeObserver(()=>{size();if(reduce)frame();}).observe(cv);frame();
})();

/* hero photo deck: story-style crossfade, tap/swipe/keys, pauses on hover or when hidden */
(()=>{const d=document.getElementById('deck');if(!d)return;const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const F=[...d.querySelectorAll('figure')],bars=d.querySelector('.bars'),DUR=reduce?8000:6500;let i=0,t=null,left=DUR,start=0,paused=false;
bars.innerHTML=F.map(()=>'<i><b></b></i>').join('');const B=[...bars.children];d.style.setProperty('--dur',DUR+'ms');
const load=k=>{const im=F[k%F.length].querySelector('img');if(im.dataset.src){im.src=im.dataset.src;delete im.dataset.src;}};
const show=k=>{i=(k+F.length)%F.length;load(i);load(i+1);
  F.forEach((f,n)=>{f.classList.toggle('on',n===i);if(n===i){const im=f.querySelector('img');im.style.animation='none';im.offsetWidth;im.style.animation='';}});
  B.forEach((b,n)=>{b.className=n<i?'done':'';const x=b.firstChild;x.style.animation='none';x.offsetWidth;x.style.animation='';});B[i].className='now';
  d.setAttribute('aria-label',"Photos from Coach AY's trainings, "+(i+1)+' of '+F.length);left=DUR;arm();};
const arm=()=>{clearTimeout(t);if(paused)return;start=Date.now();t=setTimeout(()=>show(i+1),left);};
const pause=p=>{if(p===paused)return;paused=p;d.classList.toggle('paused',p);if(p){clearTimeout(t);left=Math.max(300,left-(Date.now()-start));}else arm();};
d.querySelector('.next').onclick=()=>show(i+1);d.querySelector('.prev').onclick=()=>show(i-1);
d.addEventListener('mouseenter',()=>pause(true));d.addEventListener('mouseleave',()=>pause(false));
d.addEventListener('focusin',()=>pause(true));d.addEventListener('focusout',()=>pause(false));
d.addEventListener('keydown',e=>{if(e.key==='ArrowRight')show(i+1);if(e.key==='ArrowLeft')show(i-1);});
let x0=null;d.addEventListener('touchstart',e=>{x0=e.touches[0].clientX;},{passive:true});
d.addEventListener('touchend',e=>{if(x0==null)return;const dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>40){show(i+(dx<0?1:-1));}},{passive:true});
document.addEventListener('visibilitychange',()=>pause(document.hidden));
show(0);})();

/* hero particle portrait (Coach AY) */
(()=>{const C=document.getElementById('pface');if(!C||!window.AY_PORTRAIT)return;
const D=window.AY_PORTRAIT,ctx=C.getContext('2d');
const PAL=D.pal.map(h=>{h=h.replace('#','');return[parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];});
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let W,H,DPR,P=[],mouse={x:-1e4,y:-1e4,on:false};
function layout(){const r=C.getBoundingClientRect();DPR=Math.min(2,devicePixelRatio||1);W=r.width;H=r.height;C.width=W*DPR;C.height=H*DPR;ctx.setTransform(DPR,0,0,DPR,0,0);
  const a=D.aspect,fill=1.12;let pw,ph;if(W/H>a){ph=H*fill;pw=ph*a;}else{pw=W*fill;ph=pw/a;}
  const ox=(W-pw)/2,oy=(H-ph)/2,keep=P;
  P=D.pts.map((p,i)=>{const o=keep[i],tx=ox+p[0]*pw,ty=oy+p[1]*ph,c=PAL[p[2]];
    return{x:o?o.x:W/2+(Math.random()-.5)*W*1.4,y:o?o.y:H/2+(Math.random()-.5)*H*1.4,tx,ty,vx:0,vy:0,r:c[0],g:c[1],b:c[2]};});
  if(reduce){P.forEach(p=>{p.x=p.tx;p.y=p.ty;});draw();}}
function scatter(px,py){for(const p of P){const dx=p.x-px,dy=p.y-py,d=Math.hypot(dx,dy)||1,f=Math.min(28,3800/d);p.vx+=dx/d*f;p.vy+=dy/d*f;}}
function draw(){ctx.clearRect(0,0,W,H);ctx.globalCompositeOperation='lighter';for(const p of P){ctx.fillStyle='rgba('+p.r+','+p.g+','+p.b+',.9)';ctx.fillRect(p.x,p.y,1.6,1.6);}ctx.globalCompositeOperation='source-over';}
function tick(){for(const p of P){let ax=(p.tx-p.x)*.05,ay=(p.ty-p.y)*.05;if(mouse.on){const dx=p.x-mouse.x,dy=p.y-mouse.y,d2=dx*dx+dy*dy;if(d2<6000){const d=Math.sqrt(d2)||1,f=(78-d)*.16;ax+=dx/d*f;ay+=dy/d*f;}}p.vx=(p.vx+ax)*.8;p.vy=(p.vy+ay)*.8;p.x+=p.vx;p.y+=p.vy;}draw();requestAnimationFrame(tick);}
addEventListener('resize',layout);
C.addEventListener('pointermove',e=>{const r=C.getBoundingClientRect();mouse.x=e.clientX-r.left;mouse.y=e.clientY-r.top;mouse.on=true;});
C.addEventListener('pointerleave',()=>mouse.on=false);
C.addEventListener('pointerdown',e=>{const r=C.getBoundingClientRect();scatter(e.clientX-r.left,e.clientY-r.top);});
layout();if(!reduce)tick();})();
