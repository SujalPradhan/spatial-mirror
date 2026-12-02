export const CLOAK_COLOURS=['green','blue','red'] as const;
export type CloakColour=typeof CLOAK_COLOURS[number];
export const CLOAK_LABELS:Record<CloakColour,string>={green:'Green',blue:'Blue',red:'Red'};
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

interface Preset {centre:number;half:number;sat:number;satMin:number;val:number}
/** A hue band around the centre (full match inside the half width, fading over HUE_RAMP), a saturation floor and a darkness floor. Red sits next to skin and orange, so its band is narrow and its saturation floor high and unmovable. */
export const CLOAK_PRESETS:Record<CloakColour,Preset>={
 green:{centre:125,half:35,sat:.35,satMin:.22,val:.16},
 blue:{centre:225,half:30,sat:.4,satMin:.25,val:.16},
 red:{centre:0,half:8,sat:.62,satMin:.55,val:.2},
};
const HUE_RAMP=10,SAT_RAMP=.08,VAL_RAMP=.05;
const clamp01=(x:number)=>x<0?0:x>1?1:x;
const hueGap=(a:number,b:number)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d;};

/** How well one pixel matches the cloth colour, 0 to 1. Sensitivity 0 to 1 widens the hue band and lowers the saturation floor (never below the preset's own minimum). */
export function colourMatch(r:number,g:number,b:number,colour:CloakColour,sensitivity=CLOAK_DEFAULT_SENSITIVITY):number{
 const p=CLOAK_PRESETS[colour],{h,s,v}=rgbToHsv(r,g,b),k=clamp01(sensitivity);
 const half=p.half*(.7+.6*k),floor=Math.max(p.satMin,p.sat-(k-.5)*.16);
 const hue=clamp01(1-(hueGap(h,p.centre)-half)/HUE_RAMP);
 return hue*clamp01((s-floor)/SAT_RAMP)*clamp01((v-p.val)/VAL_RAMP);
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

export interface CloakParams {colour:CloakColour;sensitivity:number}
/** Pixels that look like the cloth and differ from the empty room, as 0/1, looking only inside `limit` when given. */
export function candidates(px:ArrayLike<number>,bg:ArrayLike<number>,w:number,h:number,{colour,sensitivity}:CloakParams,limit?:Uint8Array):Uint8Array{
 const out=new Uint8Array(w*h),need=diffThreshold(sensitivity)+7;
 for(let i=0,j=0;i<out.length;i++,j+=4){
  if(limit&&!limit[i])continue;
  const r=px[j],g=px[j+1],b=px[j+2];
  if(Math.max(Math.abs(r-bg[j]),Math.abs(g-bg[j+1]),Math.abs(b-bg[j+2]))<need)continue;
  if(colourMatch(r,g,b,colour,sensitivity)*backgroundDiff(r,g,b,bg[j],bg[j+1],bg[j+2],sensitivity)>=.5)out[i]=1;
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
