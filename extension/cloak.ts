import {CLOAK_COUNTDOWN_MS,CLOAK_FRAMES,CLOAK_WIDTH,PICK_COUNTDOWN_MS,PICK_INFO_MS,PICK_FRAMES,PICK_FRAME_GAP_MS,PICK_PLATE_OVERLAP,PICK_ROOM_TEXT,PICK_FAINT_TEXT,PICK_SKIN_OVERLAP,captureLabel,cloakMask,medianFrames,pickBox,pickCloth,pickLabel,plateOverlap,personRegions,resampleAlpha,skinOverlap,type CloakColour,type CloakState,type ColourRange,type PickInfo,type PickResult,type Regions} from './cloak-math';

export interface PersonAlpha {data:Uint8ClampedArray;mw:number;mh:number;version:number}
interface Room {w:number;h:number;full:HTMLCanvasElement;small:Uint8ClampedArray}
interface Pick {at:number;frames:Uint8ClampedArray[];last:number;info:PickInfo;end:number;range:ColourRange|null}
interface Capture {at:number;frames:Uint8ClampedArray[];last:number;median:Uint8ClampedArray|null;filled:number;saved:number|null}
const SLICE_MS=8,FRAME_GAP_MS=50,ANALYSE_EVERY=2;
const canvas=(w:number,h:number,read=false)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return {c,x:c.getContext('2d',read?{willReadFrequently:true}:undefined)!};};

/** The invisibility effect for one camera: the stored empty room, and per frame the cloth pixels swapped for that room. Works in the raw camera frame, before any mirroring or background effect. */
export class Cloak {
 private room:Room|null=null;
 private cap:Capture|null=null;
 private pk:Pick|null=null;
 private state:CloakState={prev:null};
 private grab:ReturnType<typeof canvas>|null=null;
 private small:ReturnType<typeof canvas>|null=null;
 private maskSmall:ReturnType<typeof canvas>|null=null;
 private layer:ReturnType<typeof canvas>|null=null;
 private out:ReturnType<typeof canvas>|null=null;
 private soft:ReturnType<typeof canvas>|null=null;
 private regions:{key:string;bin:Uint8Array;r:Regions}|null=null;
 private tick=0;
 private live=false;
 private analysed=false;
 ms=0;
 get hasRoom(){return this.room!==null;}
 get roomCanvas(){return this.room?.full??null;}
 phase(now:number):'idle'|'countdown'|'capturing'{return !this.cap||this.cap.saved!==null?'idle':now-this.cap.at<CLOAK_COUNTDOWN_MS?'countdown':'capturing';}
 begin(now:number){this.cap={at:now,frames:[],last:0,median:null,filled:0,saved:null};}
 abort(){this.cap=null;this.pk=null;}
 clear(){this.room=null;this.cap=null;this.pk=null;this.reset();}
 private reset(){this.state={prev:null};this.maskSmall=null;this.regions=null;this.live=false;this.analysed=false;}

 /** Advances a capture: after the countdown it keeps CLOAK_FRAMES full-size frames, then takes their median in short slices so no frame stalls. */
 step(video:HTMLVideoElement,w:number,h:number,now:number){
  const c=this.cap;if(!c||c.saved!==null)return;
  if(now-c.at<CLOAK_COUNTDOWN_MS)return;
  if(c.frames[0]&&c.frames[0].length!==w*h*4){c.frames=[];c.median=null;c.filled=0;}
  if(c.frames.length<CLOAK_FRAMES){
   if(now-c.last<FRAME_GAP_MS)return;
   this.grab=this.grab&&this.grab.c.width===w&&this.grab.c.height===h?this.grab:canvas(w,h,true);
   this.grab.x.drawImage(video,0,0,w,h);c.frames.push(this.grab.x.getImageData(0,0,w,h).data);c.last=now;
   if(c.frames.length===CLOAK_FRAMES)c.median=new Uint8ClampedArray(w*h*4);
   return;
  }
  const end=performance.now()+SLICE_MS,chunk=1<<17,total=w*h*4;
  while(c.filled<total&&performance.now()<end){const to=Math.min(total,c.filled+chunk);medianFrames(c.frames,c.median!,c.filled,to);c.filled=to;}
  if(c.filled<total)return;
  const full=canvas(w,h);full.x.putImageData(new ImageData(c.median as Uint8ClampedArray<ArrayBuffer>,w,h),0,0);
  this.room={w,h,full:full.c,small:this.downscale(full.c,w,h)};
  this.reset();c.frames=[];c.median=null;c.saved=now;
  this.roomWarn();
 }
 private downscale(src:CanvasImageSource,w:number,h:number){
  const sw=Math.min(CLOAK_WIDTH,w),sh=Math.max(1,Math.round(sw*h/w));
  this.small=this.small&&this.small.c.width===sw&&this.small.c.height===sh?this.small:canvas(sw,sh,true);
  this.small.x.drawImage(src,0,0,sw,sh);return this.small.x.getImageData(0,0,sw,sh).data.slice();
 }

 /** The camera with cloth pixels replaced by the stored room, or null when there is nothing to hide (so the caller draws the untouched camera). */
 apply(video:HTMLVideoElement,w:number,h:number,person:PersonAlpha,colour:CloakColour,sensitivity:number,custom:ColourRange|null=null):HTMLCanvasElement|null{
  const room=this.room;if(!room||this.cap&&this.cap.saved===null)return null;
  if(room.w!==w||room.h!==h){this.room=null;return null;}
  const t0=performance.now(),sw=Math.min(CLOAK_WIDTH,w),sh=Math.max(1,Math.round(sw*h/w));
  if(this.tick++%ANALYSE_EVERY===0||!this.analysed){
   this.analysed=true;
   const px=this.downscale(video,w,h),key=`${person.version}:${sw}x${sh}`;
   if(this.regions?.key!==key){const bin=resampleAlpha(person.data,person.mw,person.mh,sw,sh,4,3);this.regions={key,bin,r:personRegions(bin,sw,sh)};}
   const mask=cloakMask(px,room.small,this.regions.bin,sw,sh,{colour,sensitivity,custom},this.state,this.regions.r);
   let any=false;for(let i=0;i<mask.length;i++)if(mask[i]){any=true;break;}
   this.live=any;
   if(any){
    this.maskSmall=this.maskSmall&&this.maskSmall.c.width===sw&&this.maskSmall.c.height===sh?this.maskSmall:canvas(sw,sh);
    this.soft=this.soft&&this.soft.c.width===sw&&this.soft.c.height===sh?this.soft:canvas(sw,sh);
    const img=new ImageData(sw,sh);for(let i=0;i<mask.length;i++)img.data[i*4+3]=mask[i];this.maskSmall.x.putImageData(img,0,0);
    this.soft.x.clearRect(0,0,sw,sh);this.soft.x.filter='blur(1.2px)';this.soft.x.drawImage(this.maskSmall.c,0,0);this.soft.x.filter='none';
   }
  }
  if(!this.live||!this.soft){this.ms=this.ms*.9+(performance.now()-t0)*.1;return null;}
  this.layer=this.layer&&this.layer.c.width===w&&this.layer.c.height===h?this.layer:canvas(w,h);
  this.out=this.out&&this.out.c.width===w&&this.out.c.height===h?this.out:canvas(w,h);
  const l=this.layer.x;l.globalCompositeOperation='source-over';l.clearRect(0,0,w,h);l.drawImage(room.full,0,0);
  l.globalCompositeOperation='destination-in';l.imageSmoothingEnabled=true;l.imageSmoothingQuality='high';l.drawImage(this.soft.c,0,0,w,h);l.globalCompositeOperation='source-over';
  this.out.x.drawImage(video,0,0,w,h);this.out.x.drawImage(this.layer.c,0,0);
  this.ms=this.ms*.9+(performance.now()-t0)*.1;
  return this.out.c;
 }

 /** The countdown and the confirmation, drawn on the outgoing frame (never mirrored, so the words read right). */
 overlay(c:CanvasRenderingContext2D,w:number,h:number,now:number){
  const cap=this.cap;if(!cap)return;
  const text=captureLabel(now-cap.at,cap.saved===null?null:cap.saved-cap.at);
  if(text===null){this.cap=null;return;}
  const size=Math.max(16,Math.round(h*.07));c.save();c.font=`600 ${size}px system-ui,sans-serif`;c.textAlign='center';c.textBaseline='middle';
  const tw=c.measureText(text).width,bw=tw+size*1.2,bh=size*1.8;
  c.fillStyle='rgba(16,18,24,.82)';c.beginPath();c.roundRect(w/2-bw/2,h*.12-bh/2,bw,bh,size*.4);c.fill();
  c.fillStyle='#fff';c.fillText(text,w/2,h*.12);c.restore();
 }

 get pick():PickInfo|undefined{return this.pk?.info;}
 /** The pick state for the status line: dropped 8 s after it finishes, or once the colour is no longer the picked one. */
 pickInfo(now:number,colour:CloakColour):PickInfo|undefined{
  const k=this.pk;if(!k)return undefined;
  const fin=k.info.state==='done'||k.info.state==='failed';
  if(fin&&now-k.end>PICK_INFO_MS||k.info.state==='done'&&colour!=='custom')return undefined;
  return k.info;
 }
 pickBusy(now:number){this.pk={at:now,frames:[],last:0,info:{state:'failed',reason:'busy'},end:now,range:null};}
 pickBegin(now:number){this.pk={at:now,frames:[],last:0,info:{state:'countdown'},end:0,range:null};}
 /** Advances a pick: after the countdown it takes a few raw frames, medians them, and reads the centre box. Returns the result once, on the frame it finishes. */
 pickStep(video:HTMLVideoElement,w:number,h:number,now:number,person:PersonAlpha|null,sensitivity:number):PickResult|null{
  const k=this.pk;if(!k||k.info.state==='done'||k.info.state==='failed')return null;
  if(now-k.at<PICK_COUNTDOWN_MS)return null;
  k.info={state:'sampling'};
  if(k.frames.length<PICK_FRAMES){
   if(now-k.last<PICK_FRAME_GAP_MS)return null;
   k.frames.push(this.downscale(video,w,h));k.last=now;
   if(k.frames.length<PICK_FRAMES)return null;
  }
  const sw=Math.min(CLOAK_WIDTH,w),sh=Math.max(1,Math.round(sw*h/w)),box=pickBox(sw,sh),med=new Uint8ClampedArray(sw*sh*4);
  medianFrames(k.frames,med);k.frames=[];k.end=now;
  let r=pickCloth(med,sw,sh,box);
  if(r.ok&&person&&skinOverlap(r.range,med,resampleAlpha(person.data,person.mw,person.mh,sw,sh,4,3),sw,sh,box,sensitivity)>PICK_SKIN_OVERLAP)r={ok:false,reason:'skin'};
  if(!r.ok){k.info={state:'failed',reason:r.reason};return r;}
  k.range=r.range;k.info={state:'done',warn:r.stats.faint?PICK_FAINT_TEXT:undefined};
  this.roomWarn(sensitivity);
  return r;
 }
 /** Adds the room-colour warning to a finished pick once a stored room can be compared. */
 private roomWarn(sensitivity=.5){
  const k=this.pk;if(!k||k.info.state!=='done'||!k.range||!this.room||k.info.warn?.includes(PICK_ROOM_TEXT))return;
  if(plateOverlap(k.range,this.room.small,sensitivity)>PICK_PLATE_OVERLAP)k.info={...k.info,warn:[k.info.warn,PICK_ROOM_TEXT].filter(Boolean).join(' ')};
 }
 pickOverlay(c:CanvasRenderingContext2D,w:number,h:number,now:number){
  const k=this.pk;if(!k)return;
  const text=pickLabel(now-k.at,k.info,now-k.end);if(text===null)return;
  if(k.info.state==='countdown'||k.info.state==='sampling'){
   const b=pickBox(w,h);c.save();c.lineWidth=Math.max(2,h*.008);c.strokeStyle='#fff';c.setLineDash([h*.03,h*.02]);c.beginPath();c.roundRect(b.x,b.y,b.w,b.h,h*.015);c.stroke();c.restore();
  }
  pill(c,text,w,h,k.info.reason==='busy'?h*.24:h*.12,h*.07);
 }
}
/** A rounded label centred at `cy`, shrunk to fit the frame width. Drawn on the outgoing frame, never mirrored. */
export function pill(c:CanvasRenderingContext2D,text:string,w:number,h:number,cy:number,size:number,cx=w/2,align:'center'|'left'|'right'='center'){
 size=Math.max(10,Math.round(size));c.save();c.font=`600 ${size}px system-ui,sans-serif`;
 let tw=c.measureText(text).width;
 if(tw+size*1.2>w*.94){size=Math.max(8,Math.floor(size*w*.94/(tw+size*1.2)));c.font=`600 ${size}px system-ui,sans-serif`;tw=c.measureText(text).width;}
 const bw=tw+size*1.2,bh=size*1.8,x=align==='left'?cx:align==='right'?cx-bw:cx-bw/2;
 c.textAlign='center';c.textBaseline='middle';c.fillStyle='rgba(16,18,24,.82)';c.beginPath();c.roundRect(x,cy-bh/2,bw,bh,size*.4);c.fill();
 c.fillStyle='#fff';c.fillText(text,x+bw/2,cy);c.restore();
}
