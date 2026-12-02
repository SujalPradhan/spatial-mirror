import {fingerStates} from '../mirror/gestures';
import type {MirrorPoint} from '../mirror/contracts';

export const TELEPORT_HOLD_MS=400,TELEPORT_MS=600,TELEPORT_COOLDOWN_MS=700,TELEPORT_LEAVE_MS=1500;
const GRACE_MS=150,GAP=.45,SPREAD_DEG=18,LOOSE_GAP=.6,LOOSE_SPREAD_DEG=26,NO_MASK_TOP=.45,ABOVE_HEAD=.08,BELOW_HEAD=.3;

/** Index and middle straight and pressed together, ring and pinky down, tips up. Gives the fingertips as frame fractions, or null for any other hand. Sideways also accepts tips pointing level or diagonally, anything but down. */
export function twoFingers(points:MirrorPoint[],aspect=1,sideways=false):{x:number;y:number}|null {
 if(points?.length!==21)return null;
 const hand=points.map(p=>({x:p.x,y:p.y/aspect,z:p.z}));
 const palm=Math.hypot(hand[0].x-hand[9].x,hand[0].y-hand[9].y);if(palm<1e-5)return null;
 const [index,middle,ring,pinky]=fingerStates(hand);
 if(!index.extended||!middle.extended||ring.extended||pinky.extended)return null;
 const gap=Math.hypot(hand[8].x-hand[12].x,hand[8].y-hand[12].y)/palm;
 const u={x:hand[8].x-hand[5].x,y:hand[8].y-hand[5].y},v={x:hand[12].x-hand[9].x,y:hand[12].y-hand[9].y};
 const spread=Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y)/(Math.hypot(u.x,u.y)*Math.hypot(v.x,v.y)||1))))*180/Math.PI;
 if(gap>=(sideways?LOOSE_GAP:GAP)||spread>=(sideways?LOOSE_SPREAD_DEG:SPREAD_DEG))return null;
 if(sideways){
  const out=(tip:number,pip:number,mcp:number)=>Math.hypot(hand[tip].x-hand[0].x,hand[tip].y-hand[0].y)>Math.hypot(hand[pip].x-hand[0].x,hand[pip].y-hand[0].y)&&hand[tip].y-hand[mcp].y<.5*Math.hypot(hand[tip].x-hand[mcp].x,hand[tip].y-hand[mcp].y);
  if(!out(8,6,5)||!out(12,10,9))return null;
 }else if(hand[8].y>=hand[6].y||hand[12].y>=hand[10].y)return null;
 return {x:(points[8].x+points[12].x)/2,y:Math.min(points[8].y,points[12].y)};
}
/** Two fingers together with the tips up and level with the head. Points and headTop are fractions of the frame; headTop is null without a person mask. */
export function teleportPose(points:MirrorPoint[],headTop:number|null,aspect=1):boolean {
 const tip=twoFingers(points,aspect);if(!tip)return false;
 return headTop===null?tip.y<NO_MASK_TOP:tip.y>headTop-ABOVE_HEAD&&tip.y<headTop+BELOW_HEAD;
}

/** Fires once per hold, re-arms only after the pose has been gone longer than a short grace, and spends any hold that starts inside the cooldown. */
export class TeleportTrigger {
 private since:number|null=null;private seen=0;private fired=false;private last=-Infinity;
 constructor(private readonly grace=GRACE_MS){}
 /** How far through the hold, 0 to 1; 0 when idle or already fired. */
 progress(at:number,hold=TELEPORT_HOLD_MS){return this.since===null||this.fired||at-this.seen>this.grace?0:Math.min(1,(at-this.since)/hold);}
 update(active:boolean,at:number,hold=TELEPORT_HOLD_MS){
  if(!active){if(this.since!==null&&at-this.seen>=this.grace){this.since=null;this.fired=false;}return false;}
  if(this.since===null){this.since=at;if(at-this.last<TELEPORT_COOLDOWN_MS)this.fired=true;}
  this.seen=at;
  if(this.fired||at-this.since<hold)return false;
  this.fired=true;this.last=at;return true;
 }
 reset(){this.since=null;this.fired=false;}
}

export interface TeleportLook {alpha:number;scaleX:number;scaleY:number;flash:number}
const clamp=(x:number)=>Math.max(0,Math.min(1,x)),ease=(x:number)=>x*x*(3-2*x);
/** How the person is drawn t of the way through vanishing: flicker, squeeze into a bright streak, then a fading line. Coming back plays it in reverse. */
export function teleportLook(t:number,gone:boolean,reduced=false):TeleportLook {
 const p=clamp(t),k=gone?p:1-p;
 if(reduced)return {alpha:gone?0:1,scaleX:1,scaleY:1,flash:0};
 if(k<.45){const on=Math.floor(k*40)%2===0;return {alpha:on?1:.35,scaleX:1,scaleY:1,flash:0};}
 if(k<.85){const s=ease((k-.45)/.4);return {alpha:1,scaleX:1-.98*s,scaleY:1+.12*s,flash:s};}
 const f=1-(k-.85)/.15;return {alpha:0,scaleX:.02,scaleY:1.12,flash:f};
}

/** Top of the person in a mask's alpha, as a fraction of its height, or null when nobody is there. */
export function maskTop(alpha:Uint8ClampedArray,w:number,h:number):number|null {
 const need=Math.max(1,Math.round(w*.03));
 for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++)if(alpha[(y*w+x)*4+3]>128&&++n>=need)return y/h;}
 return null;
}
/** Horizontal middle of the person in a mask, as a fraction of its width; .5 when nobody is there. */
export function maskCentre(alpha:Uint8ClampedArray,w:number,h:number):number {
 let sum=0,n=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=alpha[(y*w+x)*4+3];sum+=a*x;n+=a;}
 return n>0?(sum/n+.5)/w:.5;
}
