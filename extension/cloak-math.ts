export const CLOAK_COLOURS=['green','blue','red'] as const;
export type CloakPreset=typeof CLOAK_COLOURS[number];
export type CloakColour=CloakPreset|'custom';
export const CLOAK_CHOICES:readonly CloakColour[]=[...CLOAK_COLOURS,'custom'];
export const CLOAK_LABELS:Record<CloakColour,string>={green:'Green',blue:'Blue',red:'Red',custom:'Custom (picked)'};
export type CloakStatus='off'|'needs-background'|'countdown'|'capturing'|'ready'|'no-person';
export const CLOAK_WIDTH=320,CLOAK_COUNTDOWN_MS=3000,CLOAK_FRAMES=15,CLOAK_DONE_MS=1200;
export const CLOAK_DEFAULT_SENSITIVITY=.5;

export interface Hsv {h:number;s:number;v:number}
/** Hue in degrees, saturation and value from 0 to 1. Hue and saturation barely move when a cloth is shaded or creased, which is why the match uses them and not raw RGB. */
export function rgbToHsv(r:number,g:number,b:number):Hsv{
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 let h=0;
 if(d>0){h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;h*=60;if(h<0)h+=360;}
 return {h,s:max===0?0:d/max,v:max/255};
}

/** A CSS colour from hue in degrees and saturation and value from 0 to 1. */
export const hsvCss=(h:number,s:number,v:number)=>{const l=v*(1-s/2);return `hsl(${Math.round(h)} ${Math.round((l===0||l===1?0:(v-l)/Math.min(l,1-l))*100)}% ${Math.round(l*100)}%)`;};
export interface ColourRange {centre:number;half:number;sat:number;satMin:number;val:number}
/** A hue band around the centre (full match inside the half width, fading over HUE_RAMP), a saturation floor and a darkness floor. Red sits next to skin and orange, so its band is narrow and its saturation floor high and unmovable. */
export const CLOAK_PRESETS:Record<CloakPreset,ColourRange>={
 green:{centre:125,half:35,sat:.35,satMin:.22,val:.16},
 blue:{centre:225,half:30,sat:.4,satMin:.25,val:.16},
 red:{centre:0,half:8,sat:.62,satMin:.55,val:.2},
};
const HUE_RAMP=10,SAT_RAMP=.08,VAL_RAMP=.05;
const clamp01=(x:number)=>x<0?0:x>1?1:x;
const hueGap=(a:number,b:number)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d;};

/** The range for a colour choice: a preset, the picked range for 'custom', or null when custom has nothing stored. */
export const rangeOf=(colour:CloakColour,custom?:ColourRange|null):ColourRange|null=>colour==='custom'?custom??null:CLOAK_PRESETS[colour];

/** How well one pixel matches a range, 0 to 1. Sensitivity 0 to 1 widens the hue band and lowers the saturation floor (never below the range's own minimum). */
export function rangeMatch(r:number,g:number,b:number,p:ColourRange,sensitivity=CLOAK_DEFAULT_SENSITIVITY):number{
 const {h,s,v}=rgbToHsv(r,g,b),k=clamp01(sensitivity);
 const half=p.half*(.7+.6*k),floor=Math.max(p.satMin,p.sat-(k-.5)*.16);
 const hue=clamp01(1-(hueGap(h,p.centre)-half)/HUE_RAMP);
 return hue*clamp01((s-floor)/SAT_RAMP)*clamp01((v-p.val)/VAL_RAMP);
}

export function colourMatch(r:number,g:number,b:number,colour:CloakColour,sensitivity=CLOAK_DEFAULT_SENSITIVITY,custom?:ColourRange|null):number{
 const p=rangeOf(colour,custom);return p?rangeMatch(r,g,b,p,sensitivity):0;
}

/** How far a pixel has moved from the stored empty room, as a 0 to 1 gate. The threshold is in 0 to 255 channel steps, lower at higher sensitivity. */
export const diffThreshold=(sensitivity=CLOAK_DEFAULT_SENSITIVITY)=>34-(clamp01(sensitivity)-.5)*20;
export function backgroundDiff(r:number,g:number,b:number,br:number,bg:number,bb:number,sensitivity=CLOAK_DEFAULT_SENSITIVITY):number{
 const d=Math.max(Math.abs(r-br),Math.abs(g-bg),Math.abs(b-bb));
 return clamp01((d-diffThreshold(sensitivity))/14);
}

/** Person confidence resampled to the analysis grid and cut at a threshold. `data` may be interleaved (stride 4, offset 3 for an ImageData alpha). */
export function resampleAlpha(data:ArrayLike<number>,mw:number,mh:number,w:number,h:number,stride=1,offset=0,cut=100):Uint8Array{
 const out=new Uint8Array(w*h);
 for(let y=0;y<h;y++){const sy=Math.min(mh-1,Math.floor((y+.5)*mh/h));for(let x=0;x<w;x++){const sx=Math.min(mw-1,Math.floor((x+.5)*mw/w));out[y*w+x]=data[(sy*mw+sx)*stride+offset]>=cut?1:0;}}
 return out;
}

/** Square dilation of a 0/1 mask by `r` pixels, linear time whatever the radius. */
export function dilate(src:Uint8Array,w:number,h:number,r:number):Uint8Array{
 if(r<=0)return src.slice();
 const a=new Uint8Array(w*h),out=new Uint8Array(w*h);
 for(let y=0;y<h;y++){
  let last=-1e9;for(let x=0;x<w;x++){if(src[y*w+x])last=x;if(x-last<=r)a[y*w+x]=1;}
  last=1e9;for(let x=w-1;x>=0;x--){if(src[y*w+x])last=x;if(last-x<=r)a[y*w+x]=1;}
 }
 for(let x=0;x<w;x++){
  let last=-1e9;for(let y=0;y<h;y++){if(a[y*w+x])last=y;if(y-last<=r)out[y*w+x]=1;}
  last=1e9;for(let y=h-1;y>=0;y--){if(a[y*w+x])last=y;if(last-y<=r)out[y*w+x]=1;}
 }
 return out;
}
export function erode(src:Uint8Array,w:number,h:number,r:number):Uint8Array{
 const inv=new Uint8Array(src.length);for(let i=0;i<src.length;i++)inv[i]=src[i]?0:1;
 const d=dilate(inv,w,h,r);for(let i=0;i<d.length;i++)d[i]=d[i]?0:1;
 // Pixels outside the frame count as set, so a cloth cut by the frame edge is not eaten from that side.
 return d;
}
export const open=(m:Uint8Array,w:number,h:number,r:number)=>dilate(erode(m,w,h,r),w,h,r);
export const close=(m:Uint8Array,w:number,h:number,r:number)=>erode(dilate(m,w,h,r),w,h,r);

/** Every candidate pixel connected (4 ways) to a seed pixel, searching only inside `limit`. */
export function grow(candidate:Uint8Array,seed:Uint8Array,limit:Uint8Array,w:number,h:number):Uint8Array{
 const out=new Uint8Array(w*h),stack=new Int32Array(w*h);let n=0;
 for(let i=0;i<out.length;i++)if(candidate[i]&&seed[i]&&limit[i]){out[i]=1;stack[n++]=i;}
 while(n){
  const i=stack[--n],x=i%w,y=(i-x)/w;
  if(x>0&&!out[i-1]&&candidate[i-1]&&limit[i-1]){out[i-1]=1;stack[n++]=i-1;}
  if(x<w-1&&!out[i+1]&&candidate[i+1]&&limit[i+1]){out[i+1]=1;stack[n++]=i+1;}
  if(y>0&&!out[i-w]&&candidate[i-w]&&limit[i-w]){out[i-w]=1;stack[n++]=i-w;}
  if(y<h-1&&!out[i+w]&&candidate[i+w]&&limit[i+w]){out[i+w]=1;stack[n++]=i+w;}
 }
 return out;
}

export interface CloakParams {colour:CloakColour;sensitivity:number;custom?:ColourRange|null}
/** Pixels that look like the cloth and differ from the empty room, as 0/1, looking only inside `limit` when given. */
export function candidates(px:ArrayLike<number>,bg:ArrayLike<number>,w:number,h:number,{colour,sensitivity,custom}:CloakParams,limit?:Uint8Array):Uint8Array{
 const out=new Uint8Array(w*h),need=diffThreshold(sensitivity)+7,range=rangeOf(colour,custom);
 if(!range)return out;
 for(let i=0,j=0;i<out.length;i++,j+=4){
  if(limit&&!limit[i])continue;
  const r=px[j],g=px[j+1],b=px[j+2];
  if(Math.max(Math.abs(r-bg[j]),Math.abs(g-bg[j+1]),Math.abs(b-bg[j+2]))<need)continue;
  if(rangeMatch(r,g,b,range,sensitivity)*backgroundDiff(r,g,b,bg[j],bg[j+1],bg[j+2],sensitivity)>=.5)out[i]=1;
 }
 return out;
}
export const SEED_REACH=.04,LIMIT_REACH=.18,OPEN_R=1,CLOSE_R=2,GROW_R=2;
/** The person-region rule. A cloth pixel counts when it matches the colour, differs from the empty room, and is connected through such pixels to the person's body (seed: within 4% of the frame width of the person mask). The connected cloth is followed out as far as 18% of the frame width from the body, so a cloth held out at arm's length is caught whole while a coloured thing far from the person is not. */
export interface Regions {seed:Uint8Array;limit:Uint8Array}
export function personRegions(person:Uint8Array,w:number,h:number):Regions{
 return {seed:dilate(person,w,h,Math.max(1,Math.round(w*SEED_REACH))),limit:dilate(person,w,h,Math.max(1,Math.round(w*LIMIT_REACH)))};
}
export interface CloakState {prev:Float32Array|null}
/** Clean the raw cloth mask: grow from the body, open then close, ease over time, then thicken slightly so the cloth outline is covered. Returns 0/255 at the analysis size. */
export function cleanMask(cand:Uint8Array,person:Uint8Array,w:number,h:number,state:CloakState,regions?:Regions):Uint8Array{
 const {seed,limit}=regions??personRegions(person,w,h);
 let m=close(open(grow(cand,seed,limit,w,h),w,h,OPEN_R),w,h,CLOSE_R);
 const prev=state.prev&&state.prev.length===m.length?state.prev:null,e=state.prev=prev??new Float32Array(m.length);
 for(let i=0;i<m.length;i++)e[i]=prev?prev[i]*.5+m[i]*.5:m[i];
 const bin=new Uint8Array(m.length);for(let i=0;i<m.length;i++)bin[i]=e[i]>=.5?1:0;
 const out=dilate(bin,w,h,GROW_R);for(let i=0;i<out.length;i++)out[i]=out[i]?255:0;
 return out;
}
/** The whole per-frame mask: colour, room difference, person rule, cleanup. */
export function cloakMask(px:ArrayLike<number>,bg:ArrayLike<number>,person:Uint8Array,w:number,h:number,params:CloakParams,state:CloakState,regions?:Regions):Uint8Array{
 const r=regions??personRegions(person,w,h);
 return cleanMask(candidates(px,bg,w,h,params,r.limit),person,w,h,state,r);
}

export const cloakActive=(on:boolean,hasBackground:boolean,hasPerson:boolean)=>on&&hasBackground&&hasPerson;
export function cloakStatus(on:boolean,hasBackground:boolean,hasPerson:boolean,capture:'idle'|'countdown'|'capturing'):CloakStatus{
 if(!on)return 'off';
 if(capture!=='idle')return capture;
 if(!hasBackground)return 'needs-background';
 return hasPerson?'ready':'no-person';
}
export const cloakStatusText=(s:CloakStatus|undefined):string=>({
 off:'',
 'needs-background':'Step out of view, then press Capture empty room.',
 countdown:'Step out of view.',
 capturing:'Hold still, capturing the room.',
 ready:'Cloak ready. Alt+Shift+C recaptures the room.',
 'no-person':'Waiting for person detection.',
} as Record<CloakStatus,string>)[s??'off'];

/** The words drawn on the outgoing video during a capture, or null once the capture is finished and confirmed. */
export function captureLabel(elapsedMs:number,saved:number|null):string|null{
 if(saved!==null)return elapsedMs-saved<CLOAK_DONE_MS?'Room captured':null;
 if(elapsedMs<CLOAK_COUNTDOWN_MS)return `Step out of view… ${Math.ceil((CLOAK_COUNTDOWN_MS-elapsedMs)/1000)}`;
 return 'Hold still…';
}

/** Per-channel median of equal-length RGBA frames over byte range [from,to); alpha is set opaque. */
export function medianFrames(frames:ArrayLike<number>[],out:Uint8ClampedArray,from=0,to=out.length){
 const n=frames.length,s=new Array<number>(n);
 for(let i=from;i<to;i++){
  if((i&3)===3){out[i]=255;continue;}
  for(let f=0;f<n;f++){const v=frames[f][i];let j=f;while(j>0&&s[j-1]>v){s[j]=s[j-1];j--;}s[j]=v;}
  out[i]=s[n>>1];
 }
}

/** Skin by two common rules, an RGB one and an HSV band, so tones from pale to deep and warm pink read as skin. */
export function isSkinLike(r:number,g:number,b:number):boolean{
 const max=Math.max(r,g,b),min=Math.min(r,g,b);
 if(r>95&&g>40&&b>20&&max-min>15&&Math.abs(r-g)>15&&r>g&&r>b)return true;
 const {h,s,v}=rgbToHsv(r,g,b);
 return h<=50&&s>=.1&&s<=.68&&v>.2;
}

const SKIN_REFS:[number,number,number][]=[[255,224,189],[255,205,148],[241,194,125],[234,192,134],[224,172,105],[224,172,150],[205,133,63],[198,134,66],[160,107,70],[141,85,36],[112,76,57],[90,60,40],[60,40,30],[214,130,100],[224,150,120],[235,175,150],[214,120,92]];
const eatsSkin=(range:ColourRange)=>SKIN_REFS.some(c=>[.6,1].some(k=>rangeMatch(c[0]*k,c[1]*k,c[2]*k,range,.75)>=.5));

export interface PickBox {x:number;y:number;w:number;h:number}
export const PICK_INFO_MS=8000,PICK_COUNTDOWN_MS=3000,PICK_FRAMES=5,PICK_FRAME_GAP_MS=60,PICK_DONE_MS=1200,PICK_FAIL_MS=3000;
export const PICK_SKIN_OVERLAP=.03,PICK_PLATE_OVERLAP=.03,PICK_MIN_KEPT=.35,PICK_MIN_SAT=.18,PICK_FAINT_SAT=.3;
/** The centred square-ish box the cloth is held in, as a share of the frame. */
export const pickBox=(w:number,h:number):PickBox=>{const bw=Math.round(w*.3),bh=Math.round(h*.38);return {x:Math.round((w-bw)/2),y:Math.round((h-bh)/2),w:bw,h:bh};};

export type PickReason='unclear'|'skin'|'grey'|'busy';
export interface PickStats {kept:number;sat:number;val:number;spread:number;faint:boolean}
export type PickResult={ok:true;range:ColourRange;stats:PickStats}|{ok:false;reason:PickReason};
export interface PickInfo {state:'countdown'|'sampling'|'done'|'failed';reason?:PickReason;warn?:string}
export const PICK_TEXT:Record<PickReason,string>={
 unclear:"Couldn't see one clear colour in the box. Fill the box with the cloth.",
 skin:'That looks like skin or a bare wall. Fill the box with the cloth.',
 grey:'That cloth is too grey to key. Use a strongly coloured one.',
 busy:'Finish the room capture, then pick again.',
};
export const PICK_FAINT_TEXT='Colour looks faint. Add light in front of you.';
export const PICK_ROOM_TEXT='Parts of your room are this colour too.';
export const pickText=(r:PickResult):string=>r.ok?(r.stats.faint?PICK_FAINT_TEXT:'Cloth colour picked'):PICK_TEXT[r.reason];
export function pickNote(p:PickInfo|undefined):string{
 if(!p)return '';
 if(p.state==='countdown')return 'Hold your cloth in the box.';
 if(p.state==='sampling')return 'Hold still.';
 if(p.state==='failed')return PICK_TEXT[p.reason??'unclear'];
 return ['Cloth colour picked.',p.warn].filter(Boolean).join(' ');
}
/** The words on the outgoing video while a pick runs, or null once it has been shown long enough. */
export function pickLabel(elapsedMs:number,info:PickInfo,since:number):string|null{
 if(info.state==='countdown')return `Hold your cloth in the box… ${Math.max(1,Math.ceil((PICK_COUNTDOWN_MS-elapsedMs)/1000))}`;
 if(info.state==='sampling')return 'Hold still…';
 if(info.state==='failed')return since<PICK_FAIL_MS?PICK_TEXT[info.reason??'unclear']:null;
 return since<PICK_DONE_MS?'Cloth colour picked':null;
}

const percentile=(sorted:number[],q:number)=>sorted[Math.min(sorted.length-1,Math.max(0,Math.floor(q*(sorted.length-1)+.5)))];
const wrap360=(d:number)=>((d%360)+360)%360;
const signedGap=(h:number,from:number)=>wrap360(h-from+180)-180;
/** A hue range and saturation and value floors from the pixels in `box` of an RGBA frame. Grey, very dark and skin-like pixels are ignored, hue is handled round the circle, and the result is refused when the box is mostly skin, grey or not one colour. */
export function pickCloth(rgba:ArrayLike<number>,w:number,h:number,box:PickBox):PickResult{
 const hs:number[]=[],ss:number[]=[],vs:number[]=[];let total=0,skin=0,neutral=0;
 for(let y=Math.max(0,box.y);y<Math.min(h,box.y+box.h);y++)for(let x=Math.max(0,box.x);x<Math.min(w,box.x+box.w);x++){
  const i=(y*w+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2],c=rgbToHsv(r,g,b);total++;
  if(isSkinLike(r,g,b)){skin++;continue;}
  if(c.s<.15||c.v<.12){neutral++;continue;}
  hs.push(c.h);ss.push(c.s);vs.push(c.v);
 }
 if(!total)return {ok:false,reason:'unclear'};
 const kept=hs.length/total;
 if(skin/total>.5)return {ok:false,reason:'skin'};
 if(kept<PICK_MIN_KEPT){
  if(kept<.1&&neutral/total>.6)return {ok:false,reason:'grey'};
  return {ok:false,reason:skin/total>.3&&kept<.1?'skin':'unclear'};
 }
 const sorted=(a:number[])=>a.slice().sort((p,q)=>p-q);
 const sat=sorted(ss),val=sorted(vs),medSat=percentile(sat,.5);
 if(medSat<PICK_MIN_SAT)return {ok:false,reason:'grey'};
 let sx=0,sy=0;for(const d of hs){sx+=Math.cos(d*Math.PI/180);sy+=Math.sin(d*Math.PI/180);}
 const mean=wrap360(Math.atan2(sy,sx)*180/Math.PI),off=hs.map(d=>signedGap(d,mean)),med=percentile(sorted(off),.5);
 const spread=percentile(sorted(off.map(o=>Math.abs(o-med))),.9),centre=wrap360(mean+med);
 if(spread>45)return {ok:false,reason:'unclear'};
 if((centre<=55||centre>=345)&&medSat<=.7)return {ok:false,reason:'skin'};
 const p10=percentile(sat,.1),warm=centre>=300||centre<=60,floor=warm?Math.min(.65,Math.max(.4,p10*.8)):Math.min(.45,Math.max(.1,Math.min(p10*.55,p10-.1)));
 const range:ColourRange={centre:Math.round(centre*10)/10,half:Math.min(40,Math.max(10,spread+6)),sat:floor,satMin:Math.max(warm?.15:.08,floor-.06),val:Math.min(.2,Math.max(.08,percentile(val,.05)*.6))};
 if(eatsSkin(range))return {ok:false,reason:'skin'};
 return {ok:true,range,stats:{kept,sat:medSat,val:percentile(val,.5),spread,faint:medSat<PICK_FAINT_SAT}};
}

/** The share of person pixels outside `box` (a 0/1 mask on the frame grid) that are skin-like and also match the range: what the range would eat of the face and hands. */
export function skinOverlap(range:ColourRange,rgba:ArrayLike<number>,person:Uint8Array,w:number,h:number,box:PickBox,sensitivity=CLOAK_DEFAULT_SENSITIVITY):number{
 let n=0,hit=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const k=y*w+x;if(!person[k]||x>=box.x&&x<box.x+box.w&&y>=box.y&&y<box.y+box.h)continue;
  n++;const i=k*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2];
  if(isSkinLike(r,g,b)&&rangeMatch(r,g,b,range,sensitivity)>=.5)hit++;
 }
 return n?hit/n:0;
}
/** The share of the empty-room plate that matches the range, so a room with the same colour in it can be flagged. */
export function plateOverlap(range:ColourRange,plate:ArrayLike<number>,sensitivity=CLOAK_DEFAULT_SENSITIVITY):number{
 const n=plate.length>>2;let hit=0;
 for(let i=0;i<plate.length;i+=4)if(rangeMatch(plate[i],plate[i+1],plate[i+2],range,sensitivity)>=.5)hit++;
 return n?hit/n:0;
}

export type LightState='ok'|'dark'|'faint';
export const LIGHT_WIDTH=96,LIGHT_EVERY_MS=500,LIGHT_HOLD_MS=1500,LIGHT_DARK=55,LIGHT_CLEAR=65,FAINT_SHARE=.01;
export const LIGHT_TEXT:Record<Exclude<LightState,'ok'>,string>={dark:'Too dark. Add light in front of you.',faint:'Cloth colour looks faint. Add light or raise sensitivity.'};
/** Mean luma, 0 to 255, of an RGBA frame. */
export function lightLevel(rgba:ArrayLike<number>):number{
 let sum=0;const n=rgba.length>>2;
 for(let i=0;i<rgba.length;i+=4)sum+=.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2];
 return n?sum/n:0;
}
export interface Latch {on:boolean;since:number|null}
/** Switches on once `set` has held for LIGHT_HOLD_MS and off as soon as `clear` holds; in between it keeps its state. */
export function latch(s:Latch,set:boolean,clear:boolean,now:number):Latch{
 if(clear){s.on=false;s.since=null;}
 else if(set){s.since??=now;if(now-s.since>=LIGHT_HOLD_MS)s.on=true;}
 else if(!s.on)s.since=null;
 return s;
}
export const darkSet=(level:number)=>level<LIGHT_DARK,darkClear=(level:number)=>level>LIGHT_CLEAR;
/** Pixels inside `limit` whose hue sits in the cloth band but whose saturation is under the floor (and over half of it), against the pixels that do match. Pixels that equal the empty room (when given) or look like skin do not count. */
export function faintCounts(px:ArrayLike<number>,bg:ArrayLike<number>|null,w:number,h:number,{colour,sensitivity,custom}:CloakParams,limit:Uint8Array){
 const range=rangeOf(colour,custom),out={faint:0,matched:0,frame:w*h};
 if(!range)return out;
 const k=clamp01(sensitivity),half=range.half*(.7+.6*k),floor=Math.max(range.satMin,range.sat-(k-.5)*.16),need=diffThreshold(sensitivity)+7;
 for(let i=0,j=0;i<w*h;i++,j+=4){
  if(!limit[i])continue;
  const r=px[j],g=px[j+1],b=px[j+2];
  if(bg&&Math.max(Math.abs(r-bg[j]),Math.abs(g-bg[j+1]),Math.abs(b-bg[j+2]))<need)continue;
  if(isSkinLike(r,g,b))continue;
  const c=rgbToHsv(r,g,b);
  if(c.v<range.val||hueGap(c.h,range.centre)>half)continue;
  if(c.s>=floor)out.matched++;else if(c.s>=floor/2)out.faint++;
 }
 return out;
}
export const isFaint=(c:{faint:number;matched:number;frame:number})=>c.faint>c.matched&&c.faint>c.frame*FAINT_SHARE;
