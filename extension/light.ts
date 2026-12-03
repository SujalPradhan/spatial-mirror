import {LIGHT_EVERY_MS,LIGHT_TEXT,LIGHT_WIDTH,darkClear,darkSet,faintCounts,isFaint,latch,lightLevel,personRegions,resampleAlpha,type CloakParams,type Latch,type LightState} from './cloak-math';
import {pill} from './cloak';

export interface LightInput {video:HTMLVideoElement;w:number;h:number;now:number;person:{data:Uint8ClampedArray;mw:number;mh:number}|null;room:HTMLCanvasElement|null;cloak:CloakParams|null}
const grid=(w:number,h:number)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return {c,x:c.getContext('2d',{willReadFrequently:true})!};};

/** Watches the camera a couple of times a second for a dark room and, with the cloak on, a cloth whose colour is too faint to key. Each state needs to hold for 1.5 s before it shows. */
export class LightWatch {
 state:LightState='ok';
 private at=-1e9;
 private dark:Latch={on:false,since:null};
 private faint:Latch={on:false,since:null};
 private cv:ReturnType<typeof grid>|null=null;
 private bg:{src:HTMLCanvasElement;px:Uint8ClampedArray}|null=null;
 /** Returns true when the state changed. */
 update({video,w,h,now,person,room,cloak}:LightInput):boolean{
  if(now-this.at<LIGHT_EVERY_MS)return false;
  this.at=now;
  const sw=Math.min(LIGHT_WIDTH,w),sh=Math.max(1,Math.round(sw*h/w));
  this.cv=this.cv&&this.cv.c.width===sw&&this.cv.c.height===sh?this.cv:grid(sw,sh);
  this.cv.x.drawImage(video,0,0,sw,sh);const px=this.cv.x.getImageData(0,0,sw,sh).data,level=lightLevel(px);
  latch(this.dark,darkSet(level),darkClear(level),now);
  let isF=false;
  if(cloak&&person){
   const bin=resampleAlpha(person.data,person.mw,person.mh,sw,sh,4,3),{limit}=personRegions(bin,sw,sh);
   if(room&&(this.bg?.src!==room||this.bg.px.length!==px.length)){const g=grid(sw,sh);g.x.drawImage(room,0,0,sw,sh);this.bg={src:room,px:g.x.getImageData(0,0,sw,sh).data};}
   isF=!!room&&isFaint(faintCounts(px,this.bg!.px,sw,sh,cloak,limit));
  }
  latch(this.faint,isF,!isF,now);
  const next:LightState=this.dark.on?'dark':this.faint.on?'faint':'ok',changed=next!==this.state;this.state=next;return changed;
 }
 overlay(c:CanvasRenderingContext2D,w:number,h:number){
  if(this.state==='ok')return;
  const size=h*.04;pill(c,LIGHT_TEXT[this.state],w,h,h-size*1.6,size,size*.8,'left');
 }
}
