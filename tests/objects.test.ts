import {test} from 'node:test';
import assert from 'node:assert/strict';
import {APPLE_BODY,OBJECT_FADE_MS,ObjectTracker,appleScale,damp,handCentre,type Box,type Pt} from '../extension/objects';

const ASPECT=4/3,W=.12,H=.3,LATENCY=60;
const box=(cx:number,cy:number,w=W,h=H):Box=>({x:cx-w/2,y:cy-h/2,w,h});
const centre=(b:Box)=>({x:b.x+b.w/2,y:b.y+b.h/2});
const hand=(c:Pt):Pt[]=>Array.from({length:21},(_,i)=>({x:c.x+((i%5)-2)*.004,y:c.y+((i%3)-1)*.004}));
let seed=7;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296-.5;};
const std=(a:number[])=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length);};

interface Run {path:(t:number)=>Pt;every:number;noise?:number;hands?:boolean;handEvery?:number;detectUntil?:number;sizeNoise?:number;from?:number;to:number}
/** 30 fps output; detections and hand results arrive with a capture latency; returns the drawn state per frame. */
function run(tr:ObjectTracker,o:Run){
 const out:{t:number;c:Pt|null;alpha:number;box:Box|null}[]=[];let nextDet=o.from??0,nextHand=o.from??0;
 for(let t=o.from??0;t<=o.to;t+=1000/30){
  const at=t-LATENCY;
  const det=t>=nextDet&&t<=(o.detectUntil??Infinity),hnd=o.hands&&t>=nextHand;
  if(det||hnd){
   const p=o.path(Math.max(0,at)),n=o.noise??0,sn=o.sizeNoise??0;
   const boxes=det?[box(p.x+rnd()*2*n,p.y+rnd()*2*n,W*(1+rnd()*2*sn),H*(1+rnd()*2*sn))]:null;
   tr.update(boxes,hnd?[hand(p)]:[],t,at,ASPECT);
   if(det)nextDet+=o.every;if(hnd)nextHand+=o.handEvery??50;
  }
  const g=tr.get(t)[0];out.push({t,c:g?centre(g):null,alpha:g?.alpha??0,box:g??null});
 }
 return out;
}
const err=(r:ReturnType<typeof run>,path:(t:number)=>Pt,from:number,to:number)=>{
 const e=r.filter(f=>f.t>=from&&f.t<=to&&f.c).map(f=>{const p=path(f.t);return Math.hypot((f.c!.x-p.x)*ASPECT,f.c!.y-p.y)/Math.max(W*ASPECT,H);});
 return e.reduce((a,b)=>a+b,0)/e.length;
};

test('critically damped step never overshoots', () => {
 let x=1,v=0,min=1;
 for(let i=0;i<200;i++){[x,v]=damp(x,v,.15,1/30);min=Math.min(min,x);}
 assert.ok(min>=-1e-3);assert.ok(Math.abs(x)<1e-3);
});

test('a step in the detections is followed with a small overshoot', () => {
 for(const step of [.05,.1,.2]){
  const tr=new ObjectTracker(),path=(t:number)=>({x:t<1000?.3:.3+step,y:.5});
  const r=run(tr,{path,every:100,to:2500});
  const after=r.filter(f=>f.t>1000+LATENCY&&f.c);
  const over=Math.max(...after.map(f=>f.c!.x-.3-step));
  assert.ok(over<step*.6,`step ${step} overshoot ${over}`);
  assert.ok(Math.abs(r.find(f=>f.t>=2400)!.c!.x-.3-step)<.01);
  const settle=after.find(f=>Math.abs(f.c!.x-.3-step)<.01)!;assert.ok(settle.t-1000<1200,`step ${step} settled at ${settle.t-1000} ms`);
 }
});

test('noisy detections are drawn much steadier than they arrive', () => {
 const tr=new ObjectTracker(),path=()=>({x:.4,y:.5}),n=.01;
 const r=run(tr,{path,every:100,noise:n,sizeNoise:.2,to:6000}).filter(f=>f.t>1000);
 const dx=r.slice(1).map((f,i)=>f.c!.x-r[i].c!.x),raw=n*2/Math.sqrt(12)*Math.sqrt(2);
 assert.ok(std(dx)<raw*.5,`drawn step std ${std(dx)} vs raw ${raw}`);
 const w=r.map(f=>f.box!.w);assert.ok(std(w)<W*.2*2/Math.sqrt(12)*.3,`size std ${std(w)}`);
});

test('a moving phone is tracked with small lag on slow detections', () => {
 const tr=new ObjectTracker(),path=(t:number)=>({x:.3+.4*Math.sin(t/1000*1.5)*.5,y:.5});
 const r=run(tr,{path,every:150,to:6000});
 assert.ok(err(r,path,1500,6000)<.25,`err ${err(r,path,1500,6000)}`);
});

test('the hand holding the phone carries the box between detections', () => {
 const path=(t:number)=>({x:.2+t*.0003,y:.5});
 const lone=run(new ObjectTracker(),{path,every:300,detectUntil:900,to:1700});
 const held=run(new ObjectTracker(),{path,every:300,detectUntil:900,hands:true,to:1700});
 const a=err(held,path,1000,1550),b=err(lone,path,1000,1550);
 assert.ok(a<.12,`with hand ${a}`);assert.ok(a<b,`with hand ${a}, without ${b}`);
 });

test('a hand far from the box does not move it', () => {
 const tr=new ObjectTracker();
 for(let t=0;t<1000;t+=100)tr.update([box(.3,.5)],[hand({x:.8,y:.2})],t,t-LATENCY,ASPECT);
 const before=centre(tr.get(1000)[0]);
 for(let t=1000;t<1300;t+=50)tr.update(null,[hand({x:.8+(t-1000)*.001,y:.2})],t,t-LATENCY,ASPECT);
 const after=centre(tr.get(1300)[0]);
 assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<.01);
});

test('without a hand the box coasts on a decaying velocity and then goes', () => {
 const V=.0002,path=(t:number)=>({x:.2+t*V,y:.5});
 const r=run(new ObjectTracker(),{path,every:100,detectUntil:1500,to:4000,noise:0});
 const after=r.filter(f=>f.t>1600&&f.c);
 assert.ok(after.length>3);
 const dx=after.at(-1)!.c!.x-after[0].c!.x,dt=after.at(-1)!.t-after[0].t;
 assert.ok(dx>0&&dx<V*dt*.9,`moved ${dx} in ${dt} ms`);
 assert.ok(after.at(-1)!.t<3000);
 assert.equal(r.at(-1)!.c,null);
});

test('hold, then fade: no flicker on a single miss, gone shortly after the hold', () => {
 const tr=new ObjectTracker();
 for(let t=0;t<=1000;t+=100)tr.update([box(.4,.5)],[],t,t-LATENCY,ASPECT);
 tr.update([],[],1100,1100-LATENCY,ASPECT);
 assert.equal(tr.get(1100)[0].alpha,1);
 tr.update([],[],1200,1200-LATENCY,ASPECT);assert.equal(tr.get(1200)[0].alpha,1);
 let t=1200;let hold=0;
 for(;t<2200;t+=33){const g=tr.get(t)[0];if(!g||g.alpha<1)break;hold=t-1000;}
 assert.ok(hold>=600&&hold<=800,`held ${hold} ms`);
 let end=t;for(;t<3000;t+=33){if(!tr.get(t).length){end=t;break;}}
 assert.ok(end-(1000+hold)<=OBJECT_FADE_MS+70,`faded in ${end-1000-hold} ms`);
 assert.equal(tr.get(5000).length,0);
});

test('fades in over the fade time once the second detection confirms the lock', () => {
 const tr=new ObjectTracker();tr.update([box(.4,.5)],[],0,-LATENCY,ASPECT);
 assert.equal(tr.get(0).length,0);assert.equal(tr.get(60).length,0);
 tr.update([box(.4,.5)],[],100,100-LATENCY,ASPECT);
 const a:number[]=[];for(let t=100;t<=400;t+=1000/30)a.push(tr.get(t).length?tr.get(t)[0].alpha:0);
 assert.equal(a[0],0);assert.ok(a[2]>0&&a[2]<1);
 const full=a.findIndex(v=>v>=1)*1000/30;assert.ok(full>=OBJECT_FADE_MS-40&&full<=OBJECT_FADE_MS+70,`full at ${full}`);
});

test('a detection seen once is never drawn', () => {
 const tr=new ObjectTracker();let drawn=0;
 for(let t=0;t<=3000;t+=33){
  if(t===300)tr.update([box(.4,.5)],[],t,t-LATENCY,ASPECT);else if(t%100<33)tr.update([],[],t,t-LATENCY,ASPECT);
  drawn+=tr.get(t).length;
 }
 assert.equal(drawn,0);
});

test('four missed detections in a row never dim or move the box', () => {
 for(const every of [100,160]){
  const tr=new ObjectTracker();let t=0;
  for(;t<=1500;t+=every)tr.update([box(.4,.5)],[],t,t-LATENCY,ASPECT);
  const start=t;let min=1,moved=0;
  for(;t<start+4*every;t+=33){if(t%every<33)tr.update([],[],t,t-LATENCY,ASPECT);const g=tr.get(t)[0];min=Math.min(min,g?.alpha??0);if(g)moved=Math.max(moved,Math.abs(centre(g).x-.4));}
  assert.equal(min,1,`every ${every}`);assert.ok(moved<.01,`moved ${moved}`);
  tr.update([box(.4,.5)],[],t,t-LATENCY,ASPECT);assert.equal(tr.get(t)[0].alpha,1);
 }
});

test('box size noise of 20% is drawn within 12% of the true size when single boxes are off by 20%', () => {
 seed=5;const tr=new ObjectTracker();let worst=0;
 for(let t=0;t<=6000;t+=33){
  if(t%100<33)tr.update([box(.4,.5,W*(1+rnd()*.4),H*(1+rnd()*.4))],[],t,t-LATENCY,ASPECT);
  const g=tr.get(t)[0];if(g&&t>1500)worst=Math.max(worst,Math.abs(g.w/W-1),Math.abs(g.h/H-1));
 }
 assert.ok(worst<.12,`size off by ${worst}`);
});

test('the hold follows the detection rate', () => {
 const hold=(every:number)=>{
  const tr=new ObjectTracker();for(let t=0;t<=2000;t+=every)tr.update([box(.4,.5)],[],t,t-LATENCY,ASPECT);
  let t=2000;while(t<6000&&tr.get(t).some(g=>g.alpha>=1))t+=10;return t-2000;
 };
 assert.ok(hold(300)>hold(100));
});

test('the apple covers the long side of a tall phone and of a wide one', () => {
 for(const b of [box(.5,.5,.12,.3),box(.5,.5,.3,.12),box(.5,.5,.2,.2)]){
  const s=appleScale(b);assert.ok(s*APPLE_BODY>=Math.max(b.w,b.h));assert.ok(s>=Math.max(b.w,b.h));
 }
});

test('hand centre is the palm and fingertip mean', () => {
 const c=handCentre(hand({x:.5,y:.4}));assert.ok(Math.abs(c.x-.5)<.01&&Math.abs(c.y-.4)<.01);
});

test('one stray detection moves the box by less than 15% of its offset, a confirmed move re-locks', () => {
 for(const off of [.12,.2,-.15]){
  const tr=new ObjectTracker();let dev=0;
  for(let t=0;t<=3000;t+=33){
   const k=Math.round(t/99);
   if(t%99<33)tr.update([box(.4+(k===15?off:0),.5)],[],t,t-LATENCY,ASPECT);
   const g=tr.get(t)[0];if(g&&t>1500)dev=Math.max(dev,Math.abs(centre(g).x-.4));
  }
  assert.ok(dev<Math.abs(off)*.15,`offset ${off}: moved ${dev}`);
 }
 const tr=new ObjectTracker();
 for(let t=0;t<=1000;t+=100)tr.update([box(.4,.5)],[],t,t-LATENCY,ASPECT);
 for(let t=1100;t<=1500;t+=100)tr.update([box(.6,.5)],[],t,t-LATENCY,ASPECT);
 let x=0;for(let t=1500;t<=1700;t+=33)x=centre(tr.get(t)[0]).x;
 assert.ok(Math.abs(x-.6)<.02,`re-locked at ${x}`);
});

test('slow noisy motion is drawn no more jittery than a heavy moving average', () => {
 const path=(t:number)=>({x:.4+.05*Math.sin(t/1000*.8),y:.5}),n=.006;
 seed=11;const tr=new ObjectTracker(),r=run(tr,{path,every:100,noise:n,sizeNoise:.1,to:8000}).filter(f=>f.t>1500&&f.c);
 const step=(a:number[])=>std(a.slice(1).map((v,i)=>v-a[i]));
 let m=.4;seed=11;const ema:number[]=[];
 for(let t=0;t<=8000;t+=100){m+=(path(t-LATENCY).x+rnd()*2*n-m)*.5;if(t>=1500)ema.push(m);}
 const every3=r.filter((_,i)=>i%3===0).map(f=>f.c!.x);
 const ours=step(every3),theirs=step(ema);
 assert.ok(ours<=theirs,`ours ${ours} vs ema ${theirs}`);
});

test('exactly one apple is drawn through a far jump of a single phone', () => {
 for(const [from,to] of [[.2,.8],[.7,.3],[.4,.55]]){
  const tr=new ObjectTracker();
  for(let t=0;t<=1000;t+=33)tr.update([box(from,.5)],[],t,t-LATENCY,ASPECT);
  let max=0,locked=-1;
  for(let t=1033;t<=3000;t+=33){tr.update([box(to,.5)],[],t,t-LATENCY,ASPECT);const g=tr.get(t);max=Math.max(max,g.length);if(locked<0&&g.length===1&&Math.abs(centre(g[0]).x-to)<.02)locked=t-1000;}
  assert.equal(max,1);assert.ok(locked>0&&locked<500,`locked at ${locked}`);
 }
});

test('two apples are drawn only when two phones are detected in the same result', () => {
 const tr=new ObjectTracker();
 for(let t=0;t<=1000;t+=100)tr.update([box(.25,.5),box(.75,.5)],[],t,t-LATENCY,ASPECT);
 assert.equal(tr.get(1000).length,2);
 for(let t=1100;t<=2000;t+=100)tr.update([box(.25,.5)],[],t,t-LATENCY,ASPECT);
 assert.equal(tr.get(2100).length,1);
});
