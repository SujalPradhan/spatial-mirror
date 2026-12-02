import {twoFingers} from './teleport';
import {fingerStates} from '../mirror/gestures';
import type {MirrorPoint} from '../mirror/contracts';

/** The head in raw camera orientation, as fractions of the frame: top row, horizontal centre and width. */
export interface Head {top:number;cx:number;w:number}
export type Place='forehead'|'left'|'right';
export const VISOR_FINGERS_MS=500,VISOR_PALM_MS=900,VISOR_GRACE_MS=450,PALM_STILL=.35,VISOR_BEAM_MS=800,VISOR_CAPTION_MS=3000,PHRASE_MAX=60,PHRASE_DEFAULT='My team',VISOR_WIDTH=1.05;
const FOREHEAD_HALF=.25,EDGE_IN=.35,EDGE_OUT=.35,TEMPLE_MIN=.1,TEMPLE_MAX=.85,ABOVE_HEAD=.08,BELOW_HEAD=.3,EYE_DROP=.1,EYE_MIN=.35,EYE_MAX=.8;
const clamp=(x:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));

/** A rectangle in raw camera orientation, as fractions of the frame. */
export interface Box {x0:number;y0:number;x1:number;y1:number}
/** The box around a hand's landmarks (mirrored, as the tracker hands them on) in raw mask orientation, grown by a fraction of the hand's size. */
export function handBox(points:MirrorPoint[],grow=.15):Box|null {
 if(!points?.length)return null;
 const xs=points.map(p=>1-p.x),ys=points.map(p=>p.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),g=Math.max(x1-x0,y1-y0)*grow;
 return {x0:x0-g,y0:y0-g,x1:x1+g,y1:y1+g};
}
/** Whether a hand reaches into the head's neighbourhood: from the top of the head to 1.2 head widths down, and 0.9 head widths either side of its middle. */
export function handNearHead(box:Box|null,head:Head|null,aspect=1){
 if(!box||!head)return false;
 return box.x1>head.cx-.9*head.w&&box.x0<head.cx+.9*head.w&&box.y1>head.top&&box.y0<head.top+1.2*head.w*aspect;
}

/** Longest run of person pixels in one mask row, as [start,end), ignoring pixels inside the excluded pixel boxes. */
function run(a:Uint8ClampedArray,w:number,y:number,skip:number[][]=[]):[number,number]|null {
 let best:[number,number]|null=null,s=-1;
 for(let x=0;x<=w;x++){
  const on=x<w&&a[(y*w+x)*4+3]>128&&!skip.some(b=>x+.5>=b[0]&&x+.5<=b[2]&&y+.5>=b[1]&&y+.5<=b[3]);
  if(on&&s<0)s=x;else if(!on&&s>=0){if(!best||x-s>best[1]-best[0])best=[s,x];s=-1;}
 }
 return best;
}
/** Top, middle and width of the head from a person mask, measured on the rows just under the top; null when nobody is there. */
export function headBox(a:Uint8ClampedArray,w:number,h:number,exclude:Box[]=[]):Head|null {
 const skip=exclude.map(b=>[b.x0*w,b.y0*h,b.x1*w,b.y1*h]),need=Math.max(1,Math.round(w*.03));let top=-1;
 for(let y=0;y<h&&top<0;y++){const r=run(a,w,y,skip);if(r&&r[1]-r[0]>=need)top=y;}
 if(top<0)return null;
 const y0=top+Math.max(1,Math.round(h*.04)),y1=Math.min(h,top+Math.max(3,Math.round(h*.2)));
 let width=0,centre=0,n=0;
 for(let y=y0;y<y1;y++){const r=run(a,w,y,skip);if(!r||r[1]-r[0]<need)continue;width=Math.max(width,r[1]-r[0]);centre+=(r[0]+r[1])/2;n++;}
 if(!n)return null;
 return {top:top/h,cx:centre/n/w,w:width/w};
}

/** Where the fingertips are against the head: the middle of the forehead (fingers up), or the left or right temple (fingers up, level or diagonal) (as the presenter sees themselves in a mirror). */
export function signPlace(points:MirrorPoint[],head:Head|null,aspect=1):Place|null {
 if(!head||head.w<=0)return null;
 const tip=twoFingers(points,aspect),loose=twoFingers(points,aspect,true);if(!loose)return null;
 const rel=(loose.x-(1-head.cx))/head.w,dy=(loose.y-head.top)/aspect/head.w,side=Math.abs(rel);
 if(tip&&Math.abs((tip.x-(1-head.cx))/head.w)<=FOREHEAD_HALF&&tip.y>head.top-ABOVE_HEAD&&tip.y<head.top+BELOW_HEAD)return 'forehead';
 if(side>=.5-EDGE_IN&&side<=.5+EDGE_OUT&&dy>=TEMPLE_MIN&&dy<=TEMPLE_MAX)return rel<0?'left':'right';
 return null;
}

/** The head, eased toward each new measurement; frozen while a hand is up beside it, because the hand widens the mask. */
export class HeadTrack {
 private h:Head|null=null;
 update(box:Head|null,freeze=false,rate=.3){
  if(!box)return;
  if(!this.h){this.h={...box};return;}
  if(freeze)return;
  this.h={top:this.h.top+(box.top-this.h.top)*rate,cx:this.h.cx+(box.cx-this.h.cx)*rate,w:this.h.w+(box.w-this.h.w)*rate};
 }
 get(){return this.h;}
 reset(){this.h=null;}
}

/** The eye line in head widths below the top of the head, taken from the fingertips: they point up, so the eyes sit a little lower. */
export const eyeLine=(tipY:number,head:Head,aspect=1)=>clamp((tipY-head.top)/aspect/head.w+EYE_DROP,EYE_MIN,EYE_MAX);
/** Visor centre and width as fractions of the output frame; the output is mirrored when the lightboard is on and the mask is not. */
export function visorBox(head:Head,k:number,aspect=1,mirror=false){
 return {x:mirror?1-head.cx:head.cx,y:head.top+k*head.w*aspect,w:head.w*VISOR_WIDTH};
}

export const clampPhrase=(s:unknown)=>(typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,PHRASE_MAX):'')||PHRASE_DEFAULT;

/** The optic beam t of the way through: it shoots out, holds, then fades. */
export function beamLook(t:number,reduced=false){
 if(reduced||t<0||t>=1)return {len:0,alpha:0};
 const g=clamp(t/.3);
 return {len:g*g*(3-2*g),alpha:t<.35?1:1-(t-.35)/.65};
}
/** Caption opacity t of the way through its life: quick in, slow out. */
export const captionAlpha=(t:number)=>t<0||t>=1?0:Math.min(1,t*VISOR_CAPTION_MS/150,(1-t)*VISOR_CAPTION_MS/400);

export interface Zone {x0:number;y0:number;x1:number;y1:number}
/** The two side zones where a sign counts, in mirrored frame fractions (as the presenter sees themselves). */
export function templeZones(head:Head,aspect=1):{left:Zone;right:Zone}{
 const cx=1-head.cx,y0=head.top+TEMPLE_MIN*head.w*aspect,y1=head.top+TEMPLE_MAX*head.w*aspect,a=.5-EDGE_IN,b=.5+EDGE_OUT;
 return {left:{x0:cx-b*head.w,x1:cx-a*head.w,y0,y1},right:{x0:cx+a*head.w,x1:cx+b*head.w,y0,y1}};
}
const PALM_SIDE_MIN=.3,PALM_SIDE_MAX=1.2,PALM_DY_MIN=-.2,PALM_DY_MAX=1;
/** An open hand with the fingers up, held beside the head: index, middle and ring straight, wrist below the knuckles. Gives the palm centre, or null. */
export function palmSign(points:MirrorPoint[],head:Head|null,aspect=1):{x:number;y:number;place:Place}|null {
 if(!head||head.w<=0||points?.length!==21)return null;
 const hand=points.map(p=>({x:p.x,y:p.y/aspect,z:p.z})),[index,middle,ring]=fingerStates(hand);
 if(!index.extended||!middle.extended||!ring.extended)return null;
 const up=hand[9].y<hand[0].y-.5*Math.hypot(hand[9].x-hand[0].x,hand[9].y-hand[0].y)&&hand[12].y<hand[9].y;if(!up)return null;
 const c=points[9],rel=(c.x-(1-head.cx))/head.w,dy=(c.y-head.top)/aspect/head.w,side=Math.abs(rel);
 if(side<PALM_SIDE_MIN||side>PALM_SIDE_MAX||dy<PALM_DY_MIN||dy>PALM_DY_MAX)return null;
 return {x:c.x,y:c.y,place:rel<0?'left':'right'};
}
export type VisorRead={kind:'fingers'|'palm';place:Place;x:number;y:number}|{kind:null;why:string};
/** What a hand is doing against the head, for the sign and for the debug readout. A palm only counts when it is still. */
export function visorRead(points:MirrorPoint[],head:Head|null,aspect=1,speed=0):VisorRead {
 if(!head)return {kind:null,why:'no head'};
 const loose=twoFingers(points,aspect,true),place=signPlace(points,head,aspect);
 if(loose&&(place==='left'||place==='right'))return {kind:'fingers',place,x:loose.x,y:loose.y};
 const palm=palmSign(points,head,aspect);
 if(palm)return speed>PALM_STILL?{kind:null,why:'open hand moving'}:{kind:'palm',...palm};
 if(loose)return {kind:null,why:place==='forehead'?'two fingers at forehead':'two fingers outside temple zone'};
 return {kind:null,why:'shape not seen'};
}
