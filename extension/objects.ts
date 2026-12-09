export interface Box {x:number;y:number;w:number;h:number}
export interface Pt {x:number;y:number}
export interface Drawn extends Box {id:number;alpha:number;hand:boolean}
export const OBJECT_FADE_MS=150,OBJECT_MISSES=5,OBJECT_HOLD_MIN_MS=700,OBJECT_CONFIRM=2,APPLE_FIT=1.12,APPLE_BODY=.933;
const FC_MIN=1.5,FC_BETA=20,DEADBAND=.01,VEL_DEADBAND=.04,VEL_LEAK=.6,GATE=.35,GAIN_OUT=.1,GAIN_HAND_SCALE=.5,GAIN_HAND_SHIFT=.5,GAIN_SIZE=.15,GAIN_VEL=.6,EASE_FREE_MS=60,EASE_HAND_MS=170,SIZE_MS=300,COAST_MS=250,HAND_STALE_MS=250,HAND_GRACE_MS=150,MAX_AGE_MS=250,MAX_SPEED=.0015;
const SIZE_WINDOW=5;
const median=(a:number[])=>[...a].sort((x,y)=>x-y)[a.length>>1];
const PALM=[0,1,5,9,13,17,4,8,12,16,20];

/** Palm and fingertip centroid of one hand. */
export function handCentre(l:Pt[]):Pt{
 const p=PALM.map(i=>l[i]).filter(Boolean);
 return {x:p.reduce((a,q)=>a+q.x,0)/(p.length||1),y:p.reduce((a,q)=>a+q.y,0)/(p.length||1)};
}
/** One critically damped step of a value toward zero; no overshoot. */
export function damp(x:number,v:number,time:number,dt:number):[number,number]{
 const om=2/time,a=om*dt,e=1/(1+a+.48*a*a+.235*a*a*a),t=(v+om*x)*dt;
 return [(x+t)*e,(v-om*t)*e];
}
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const soft=(v:number,db:number)=>Math.sign(v)*Math.max(0,Math.abs(v)-db);

interface Track {
 id:number;x:number;y:number;w:number;h:number;vx:number;vy:number;
 ex:number;ey:number;evx:number;evy:number;sw:number;sh:number;
 seen:number;alpha:number;hits:number;sizes:Pt[];rx:number;ry:number;cand:Pt|null;z:Pt&{at:number}|null;hand:Pt&{at:number}|null;anchor:{b:Pt;h:Pt}|null;
}

/**
 * Phone boxes for every output frame. Detections correct a state that is moved by the hand holding the
 * phone (or coasts on a decaying velocity); the drawn centre eases to that state with a critically damped
 * spring, the size is filtered much harder, and the box fades in, holds through missed detections and fades out.
 */
export class ObjectTracker {
 private tracks:Track[]=[];private next=1;private interval=150;private lastDet=0;private clock=0;
 /** boxes is null when the detector did not run on this result; at is the time the frame was captured. */
 update(boxes:Box[]|null,hands:Pt[][],now:number,at:number,aspect:number){
  this.advance(now);
  const age=clamp(now-at,0,MAX_AGE_MS),centres=hands.map(handCentre);
  const dist=(a:Pt,b:Pt)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y),span=(t:Track)=>Math.max(t.w*aspect,t.h);
  if(boxes){if(this.lastDet){const gap=clamp(now-this.lastDet,30,600);this.interval+=(gap-this.interval)*(gap>this.interval?1:.3);}this.lastDet=now;}
  const back=(t:Track):Pt=>({x:t.x-t.vx*age,y:t.y-t.vy*age});
  const handed=new Map<Track,Pt>();
  for(const t of this.tracks){
   if(t.hand&&at-t.hand.at>HAND_STALE_MS){t.hand=null;t.anchor=null;}
   const ref=t.hand??back(t);let best:Pt|null=null,bd=span(t);
   for(const c of centres){const d=dist(c,ref);if(d<bd){bd=d;best=c;}}
   if(!best)continue;
   const dt=t.hand?at-t.hand.at:0;
   if(t.hand&&dt>=20){const k=.6;t.vx+=(clamp((best.x-t.hand.x)/dt,-MAX_SPEED,MAX_SPEED)-t.vx)*k;t.vy+=(clamp((best.y-t.hand.y)/dt,-MAX_SPEED,MAX_SPEED)-t.vy)*k;}
   if(!t.hand||dt>=20)t.hand={...best,at};
   handed.set(t,best);
  }
  const fuse=(t:Track,z:Pt,k:number)=>{
   const p=back(t),fx=p.x+(z.x-p.x)*k,fy=p.y+(z.y-p.y)*k,nx=fx+t.vx*age,ny=fy+t.vy*age;
   t.ex-=nx-t.x;t.ey-=ny-t.y;t.x=nx;t.y=ny;return {x:fx,y:fy};
  };
  for(const [t,c] of handed){
   if(!t.anchor){t.anchor={b:back(t),h:c};continue;}
   if(boxes)continue;
   fuse(t,{x:t.anchor.b.x+c.x-t.anchor.h.x,y:t.anchor.b.y+c.y-t.anchor.h.y},GAIN_HAND_SHIFT);
  }
  if(!boxes)return;
  const free=[...this.tracks],rest:{b:Box;z:Pt}[]=[],pairs:{t:Track;b:Box;z:Pt}[]=[];
  for(const b of boxes){
   const z={x:b.x+b.w/2,y:b.y+b.h/2};let best=-1,bd=Infinity;
   free.forEach((t,i)=>{const d=dist(back(t),z);if(d<bd&&d<span(t)){bd=d;best=i;}});
   if(best<0)rest.push({b,z});else pairs.push({t:free.splice(best,1)[0],b,z});
  }
  for(const r of rest){
   let best=-1,bd=Infinity;
   free.forEach((t,i)=>{const d=dist(back(t),r.z);if(d<bd){bd=d;best=i;}});
   if(best>=0)pairs.push({t:free.splice(best,1)[0],...r});
   else this.tracks.push({id:this.next++,x:r.z.x,y:r.z.y,w:r.b.w,h:r.b.h,vx:0,vy:0,ex:0,ey:0,evx:0,evy:0,sw:r.b.w,sh:r.b.h,seen:now,alpha:0,hits:1,sizes:[{x:r.b.w,y:r.b.h}],rx:0,ry:0,cand:null,z:{...r.z,at},hand:null,anchor:null});
  }
  for(const {t,b,z} of pairs){
   const c=handed.get(t),p=back(t),sp=span(t);
   t.seen=now;
   if(dist(p,z)>GATE*sp){
    if(t.cand&&dist(t.cand,z)<GATE*sp){
     fuse(t,z,1);t.vx=0;t.vy=0;t.rx=0;t.ry=0;t.cand=null;t.anchor=null;t.z={...z,at};t.w=b.w;t.h=b.h;
    }else{t.cand=z;fuse(t,z,GAIN_OUT);}
    continue;
   }
   t.cand=null;
   const db=DEADBAND*sp,rx=soft(z.x-p.x,db/aspect),ry=soft(z.y-p.y,db),vx=soft(z.x-p.x,VEL_DEADBAND*sp/aspect),vy=soft(z.y-p.y,VEL_DEADBAND*sp),dtz=t.z?at-t.z.at:0;
   if(!c&&dtz>=40&&dtz<=600){
    if(vx*t.rx>0)t.vx=clamp(t.vx+GAIN_VEL*vx/dtz,-MAX_SPEED,MAX_SPEED);
    if(vy*t.ry>0)t.vy=clamp(t.vy+GAIN_VEL*vy/dtz,-MAX_SPEED,MAX_SPEED);
    if(vx===0)t.vx*=VEL_LEAK;if(vy===0)t.vy*=VEL_LEAK;
    t.rx=vx;t.ry=vy;
   }
   const te=clamp(dtz||this.interval,30,600)/1000,tau=1/(2*Math.PI*(FC_MIN+FC_BETA*Math.hypot(t.vx*aspect,t.vy)*1000/sp)),k=te/(te+tau);
   t.z={...z,at};
   const f=fuse(t,{x:p.x+rx,y:p.y+ry},c?k*GAIN_HAND_SCALE:k);
   t.anchor=c?{b:f,h:c}:null;
   t.hits++;t.sizes.push({x:b.w,y:b.h});if(t.sizes.length>SIZE_WINDOW)t.sizes.shift();
   t.w+=(median(t.sizes.map(q=>q.x))-t.w)*GAIN_SIZE;t.h+=(median(t.sizes.map(q=>q.y))-t.h)*GAIN_SIZE;
  }
 }
 private hold(){return Math.max(OBJECT_HOLD_MIN_MS,OBJECT_MISSES*this.interval);}
 private advance(now:number){
  const dt=this.clock?clamp(now-this.clock,0,100):0;this.clock=now;
  if(!dt)return;
  const hold=this.hold();
  for(const t of this.tracks){
   t.x+=t.vx*dt;t.y+=t.vy*dt;
   if(!(t.hand&&now-t.hand.at<HAND_GRACE_MS)&&now-t.seen>this.interval*1.5){const d=Math.exp(-dt/COAST_MS);t.vx*=d;t.vy*=d;}
   const ease=t.hand&&now-t.hand.at<HAND_GRACE_MS?EASE_HAND_MS:EASE_FREE_MS;
   [t.ex,t.evx]=damp(t.ex,t.evx,ease/1000,dt/1000);[t.ey,t.evy]=damp(t.ey,t.evy,ease/1000,dt/1000);
   const g=1-Math.exp(-dt/SIZE_MS);t.sw+=(t.w-t.sw)*g;t.sh+=(t.h-t.sh)*g;
   t.alpha=clamp(t.alpha+(now-t.seen<=hold&&t.hits>=OBJECT_CONFIRM?dt:-dt)/OBJECT_FADE_MS,0,1);
  }
  this.tracks=this.tracks.filter(t=>t.alpha>0||now-t.seen<=hold);
 }
 get(now:number):Drawn[]{
  this.advance(now);
  return this.tracks.filter(t=>t.alpha>0).map(t=>({id:t.id,alpha:t.alpha,hand:!!t.hand&&now-t.hand.at<HAND_GRACE_MS,x:t.x+t.ex-t.sw/2,y:t.y+t.ey-t.sh/2,w:t.sw,h:t.sh}));
 }
 reset(){this.tracks=[];this.clock=0;this.lastDet=0;this.interval=150;}
}

/** Apple size in output pixels: the body is taller than the long side of the box, so a tall phone is covered end to end. */
export const appleScale=(b:Box)=>Math.max(b.w,b.h)*APPLE_FIT;

/** A flat apple that covers the box: red body, brown stem, green leaf. */
export function drawApple(c:CanvasRenderingContext2D,b:Box,alpha=1){
 const s=appleScale(b),cx=b.x+b.w/2,cy=b.y+b.h/2;
 c.save();c.globalAlpha*=alpha;c.translate(cx,cy-.033*s);c.scale(s,s);
 c.beginPath();
 c.moveTo(0,-.36);
 c.bezierCurveTo(.12,-.5,.5,-.46,.5,-.04);
 c.bezierCurveTo(.5,.3,.28,.5,.12,.5);
 c.bezierCurveTo(.05,.5,.03,.46,0,.46);
 c.bezierCurveTo(-.03,.46,-.05,.5,-.12,.5);
 c.bezierCurveTo(-.28,.5,-.5,.3,-.5,-.04);
 c.bezierCurveTo(-.5,-.46,-.12,-.5,0,-.36);
 c.closePath();
 const g=c.createRadialGradient(-.15,-.15,.04,0,0,.6);g.addColorStop(0,'#ff5b4d');g.addColorStop(.6,'#d81e1e');g.addColorStop(1,'#9c1010');
 c.fillStyle=g;c.fill();c.lineWidth=.012;c.strokeStyle='#6e0b0b';c.stroke();
 c.beginPath();c.ellipse(-.22,-.2,.07,.12,.6,0,Math.PI*2);c.fillStyle='rgba(255,255,255,.35)';c.fill();
 c.beginPath();c.moveTo(0,-.34);c.quadraticCurveTo(.02,-.46,.07,-.56);c.lineWidth=.04;c.lineCap='round';c.strokeStyle='#5a3a1a';c.stroke();
 c.beginPath();c.moveTo(.04,-.46);c.bezierCurveTo(.1,-.62,.28,-.64,.34,-.58);c.bezierCurveTo(.28,-.44,.12,-.4,.04,-.46);c.closePath();
 c.fillStyle='#3fa34d';c.fill();
 c.restore();
}
