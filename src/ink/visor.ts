import {twoFingers} from './teleport';
import type {MirrorPoint} from '../mirror/contracts';

/** The head in raw camera orientation, as fractions of the frame: top row, horizontal centre and width. */
export interface Head {top:number;cx:number;w:number}
export type Place='forehead'|'left'|'right';
export const VISOR_BEAM_MS=800,VISOR_CAPTION_MS=3000,PHRASE_MAX=60,PHRASE_DEFAULT='My team',VISOR_WIDTH=1.05;
const FOREHEAD_HALF=.25,EDGE_IN=.25,EDGE_OUT=.15,TEMPLE_MIN=.08,TEMPLE_MAX=.45,ABOVE_HEAD=.08,BELOW_HEAD=.3,EYE_DROP=.3,EYE_MIN=.35,EYE_MAX=.85;
const clamp=(x:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));

/** Longest run of person pixels in one mask row, as [start,end). */
function run(a:Uint8ClampedArray,w:number,y:number):[number,number]|null {
 let best:[number,number]|null=null,s=-1;
 for(let x=0;x<=w;x++){
  const on=x<w&&a[(y*w+x)*4+3]>128;
  if(on&&s<0)s=x;else if(!on&&s>=0){if(!best||x-s>best[1]-best[0])best=[s,x];s=-1;}
 }
 return best;
}
/** Top, middle and width of the head from a person mask, measured on the rows just under the top; null when nobody is there. */
export function headBox(a:Uint8ClampedArray,w:number,h:number):Head|null {
 const need=Math.max(1,Math.round(w*.03));let top=-1;
 for(let y=0;y<h&&top<0;y++){const r=run(a,w,y);if(r&&r[1]-r[0]>=need)top=y;}
 if(top<0)return null;
 const y0=top+Math.max(1,Math.round(h*.05)),y1=Math.min(h,y0+Math.max(2,Math.round(h*.1)));
 let width=0,centre=0,n=0;
 for(let y=y0;y<y1;y++){const r=run(a,w,y);if(!r||r[1]-r[0]<need)continue;width=Math.max(width,r[1]-r[0]);centre+=(r[0]+r[1])/2;n++;}
 if(!n)return null;
 return {top:top/h,cx:centre/n/w,w:width/w};
}

/** Where the fingertips are against the head: the middle of the forehead, or the left or right temple (as the presenter sees themselves in a mirror). */
export function signPlace(points:MirrorPoint[],head:Head|null,aspect=1):Place|null {
 if(!head||head.w<=0)return null;
 const tip=twoFingers(points,aspect);if(!tip)return null;
 const rel=(tip.x-(1-head.cx))/head.w,dy=(tip.y-head.top)/aspect/head.w,side=Math.abs(rel);
 if(side<=FOREHEAD_HALF&&tip.y>head.top-ABOVE_HEAD&&tip.y<head.top+BELOW_HEAD)return 'forehead';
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
