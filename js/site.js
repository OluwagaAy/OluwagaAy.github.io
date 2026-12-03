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
