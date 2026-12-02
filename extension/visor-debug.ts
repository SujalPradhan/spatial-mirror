import {templeZones,type Head,type VisorRead} from '../src/ink/visor';
import type {MirrorPoint} from '../src/mirror/contracts';

export interface DebugHand {points:MirrorPoint[];read:VisorRead}
export interface DebugInfo {hands:DebugHand[];head:Head|null;headSource:string;progress:number;hold:number;on:boolean;tracker:string;fps:number}
const BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

/** A ring that fills round the hand while a visor sign is being held. x and y are fractions of the output frame. */
export function drawHold(c:CanvasRenderingContext2D,w:number,h:number,x:number,y:number,p:number){
 if(p<=0)return;
 const r=Math.max(18,w*.04),cx=x*w,cy=y*h;
 c.save();c.lineWidth=Math.max(4,w*.008);c.lineCap='round';
 c.strokeStyle='rgba(0,0,0,.45)';c.lineWidth*=2;c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.stroke();c.lineWidth/=2;
 c.strokeStyle='#fff';c.beginPath();c.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+Math.PI*2*p);c.stroke();c.restore();
}
/** Hand skeletons, head box, temple zones, the guess and the hold progress, over the outgoing video. Mirrored fractions become canvas fractions through fx. */
export function drawDebug(c:CanvasRenderingContext2D,w:number,h:number,info:DebugInfo,fx:(x:number)=>number){
 c.save();c.lineWidth=2;c.font=`${Math.max(12,Math.round(w*.022))}px system-ui,sans-serif`;
 const box=(x0:number,y0:number,x1:number,y1:number,col:string,label?:string)=>{
  const a=fx(x0),b=fx(x1),l=Math.min(a,b)*w,t=y0*h;c.strokeStyle=col;c.strokeRect(l,t,Math.abs(b-a)*w,(y1-y0)*h);
  if(label){c.fillStyle=col;c.fillText(label,l+3,t+14);}
 };
 const aspect=w/h;
 if(info.head){
  const hd=info.head,cx=1-hd.cx;
  box(cx-hd.w/2,hd.top,cx+hd.w/2,hd.top+hd.w*aspect*1.2,'#0a84ff','head');
  const z=templeZones(hd,aspect);box(z.left.x0,z.left.y0,z.left.x1,z.left.y1,'#ffd60a','temple');box(z.right.x0,z.right.y0,z.right.x1,z.right.y1,'#ffd60a','temple');
 }
 for(const hand of info.hands){
  const hot=hand.read.kind!==null;c.strokeStyle=hot?'#00e5ff':'#ff453a';c.fillStyle=c.strokeStyle;
  c.beginPath();for(const [a,b] of BONES){c.moveTo(fx(hand.points[a].x)*w,hand.points[a].y*h);c.lineTo(fx(hand.points[b].x)*w,hand.points[b].y*h);}c.stroke();
  for(const p of hand.points){c.beginPath();c.arc(fx(p.x)*w,p.y*h,3,0,Math.PI*2);c.fill();}
  const t=hand.points[9];c.fillText(hand.read.kind?hand.read.kind+' '+hand.read.place:hand.read.why,fx(t.x)*w+8,t.y*h-8);
 }
 const lines=[`visor ${info.on?'ON':'off'}  hold ${Math.round(info.progress*100)}%  need ${info.hold} ms`,`head: ${info.head?info.headSource:'none (no person mask)'}`,`hands ${info.hands.length}  tracker ${info.tracker}  ${info.fps} fps`,...info.hands.map(x=>x.read.kind?`guess: ${x.read.kind} ${x.read.place}`:`guess: none (${x.read.why})`)];
 c.fillStyle='rgba(0,0,0,.6)';c.fillRect(6,6,w*.46,lines.length*(Math.round(w*.022)+5)+8);c.fillStyle='#fff';
 lines.forEach((l,i)=>c.fillText(l,12,24+i*(Math.round(w*.022)+5)));
 c.restore();
}
