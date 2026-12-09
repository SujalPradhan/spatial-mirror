import {SlideView} from '../src/ink/zoom';
import type {GestureTracker} from '../src/mirror/gestures';
import type {InkBoard,InkController,InkFrame} from '../src/ink/ink';
import type {StyleGestures} from '../src/ink/style';
import type {SwipeDetector} from '../src/ink/swipe';
import type {TeleportLook,TeleportTrigger} from '../src/ink/teleport';
import type {Box,Head,HeadTrack,Place,VisorRead} from '../src/ink/visor';
import type {DebugInfo} from './visor-debug';
import type {Cloak} from './cloak';
import type {LightWatch} from './light';
import type {Pill,Share} from './share';
import {cloakStatus} from './cloak-math';
import {mixer} from './mix';
import {fx,type FxName} from './fx';
import {ASSET_MAX,BACKGROUNDS,BACKGROUND_LABELS,COLOURS,DEFAULT_CONFIG,NS,PRESENTER_MS,SLIDE_COUNT,type Background,type Presenter,type InkConfig,type Layout,type InkStatus,type SegState,type TrackerState} from './protocol';

declare const __MARK__:boolean,__markHost:string;
const FRAME_W=320,SEND_MS=50,STALL_MS=3000;
const testing=location.hostname==='localhost';
const view=new SlideView();
let board!:InkBoard,ctl!:InkController,gestures!:GestureTracker,style!:StyleGestures,swipe!:SwipeDetector,trigger!:TeleportTrigger,vtrigger!:TeleportTrigger,track!:HeadTrack,light!:LightWatch,share!:Share,pill!:Pill;
let H:NonNullable<typeof fx.hands>|null=null,suspended=false,rawConfig:InkConfig|null=null;
const tms=()=>fx.hands?.TELEPORT_MS??0,hm=()=>fx.hands!,vm=()=>fx.visor!;
let config:InkConfig=DEFAULT_CONFIG,clearSeen:number|null=null,synthetic=false,noComposite=false;
interface Pipe {view:CanvasImageSource;cloak?:Cloak;tmp?:HTMLCanvasElement;plate?:HTMLCanvasElement;fill?:HTMLCanvasElement[];plateTmp?:HTMLCanvasElement;frames:number;video:HTMLVideoElement;canvas:HTMLCanvasElement;ctx:CanvasRenderingContext2D;src:MediaStreamTrack;out:MediaStreamTrack;timer:number;dead:boolean}
const pipes=new Set<Pipe>();
const toContent=(msg:object)=>window.postMessage({ns:NS,...msg},location.origin);

// Tracker link: the iframe is found by element, its origin comes from its own src, and every frame is checked for source window, origin and a token only this script and the iframe know.
const link={state:'idle' as TrackerState,token:'',origin:'',frame:null as HTMLIFrameElement|null,inflight:0,lastSend:0,lastResult:0,sent:0,fps:0,ms:0,models:[] as string[],window:performance.now(),started:0,readyMs:0};
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function setState(state:TrackerState){if(link.state!==state){link.state=state;if(state==='failed')ctl?.reset(performance.now());publish();}}
let trackerRun=0;
function startTracker(){
 if(link.state!=='idle')return;
 const mine=++trackerRun;
 setState('loading');link.started=performance.now();toContent({t:'need-tracker'});
 const wait=(testing&&(window as any).__smInkTest?.helloTimeoutMs)||20000;
 setTimeout(()=>{if(mine===trackerRun&&link.state==='loading'&&!link.token)setState('failed');},wait);
 setTimeout(()=>{if(mine===trackerRun&&link.state==='loading')setState('failed');},wait+25000);
}
/** Bookmark mode: the tracker iframe exists only while an effect needs a model, and is removed when none does. */
function stopTracker(){
 if(link.state==='idle')return;
 trackerRun++;toContent({t:'drop-tracker'});
 Object.assign(link,{state:'idle',token:'',origin:'',frame:null,inflight:0,sent:0,fps:0,ms:0,models:[]});
 seg.state='idle';clearMask();publish();
}
const handsNeeded=()=>config.ink||config.teleport||config.visor;
const objectsNeeded=()=>config.swap&&!objs.failed;
const trackerNeeded=()=>pipes.size>0&&(handsNeeded()||needMask()||objectsNeeded());
function syncTracker(){
 if(!__MARK__){startTracker();return;}
 if(trackerNeeded())startTracker();else stopTracker();
}
function findFrame(){
 const frame=document.querySelector<HTMLIFrameElement>('iframe[data-sm-ink]');
 if(!frame||!frame.contentWindow)return null;
 try{const url=new URL(frame.src);if(__MARK__?url.origin!==new URL(__markHost).origin:url.protocol!=='chrome-extension:')return null;link.origin=url.origin;}catch{return null;}
 return frame;
}
window.addEventListener('message',e=>{
 const d=e.data;if(!d||d.ns!==NS)return;
 if(e.source===window){
  if(e.origin!==location.origin)return;
  if(d.t==='config')applyConfig(d.config);
  else if(d.t==='assets')void applyAssets(d.image,d.audio);
  else if(d.t==='module'){if(d.failed)failedMods.add(d.name);adopt();if(rawConfig)applyConfig(rawConfig);}
  else if(d.t==='suspend'||d.t==='resume'){suspended=d.t==='suspend';suspended?stopTimers():startTimers();if(rawConfig)applyConfig(rawConfig);}
  return;
 }
 if(!link.frame)link.frame=findFrame();
 const frame=link.frame;
 if(!frame||e.source!==frame.contentWindow||e.origin!==link.origin)return;
 if(d.t==='hello'){if(!link.token){link.token=randomToken();frame.contentWindow!.postMessage({ns:NS,t:'init',token:link.token,hands:handsNeeded()},link.origin);}return;}
 if(!link.token||d.token!==link.token)return;
 if(d.t==='ready'){link.lastResult=performance.now();link.readyMs=link.lastResult-link.started;setState('ready');}
 else if(d.t==='error'){if(link.state!=='ready')setState('failed');link.inflight=0;}
 else if(d.t==='result'&&link.state==='ready'){
  link.inflight=0;const now=performance.now();link.lastResult=now;link.ms=link.ms*.8+d.ms*.2;
  if(now-link.window>=1000){link.fps=link.sent*1000/(now-link.window);link.sent=0;link.window=now;publish();}
  if(typeof d.segMs==='number'&&d.segMs>0)seg.ms=seg.ms*.8+d.segMs*.2;
  if(d.mask&&!synthetic&&needMask()){seg.state='ok';setMask(new Uint8Array(d.mask),d.mw,d.mh);}
  link.models=d.models??[];
  if(d.boxes)objs.runs++;
  if(objectsNeeded()&&objs.tracker)objs.tracker.update(d.boxes??null,d.landmarks??[],now,typeof d.at==='number'?d.at:now,aspect);
  if(!synthetic)handle(d.landmarks??[],d.worldLandmarks??[],d.handedness??[]);
 }
 else if(d.t==='seg-error'){segFailed();}
 else if(d.t==='objects-error'){objs.failed=true;failedMods.add('object model');publish();}
});
window.addEventListener('message',e=>{if(e.source===window&&e.data?.ns===NS&&e.data.t==='tracker-added'&&link.state==='loading'){link.frame=findFrame();if(testing&&(window as any).__smInkTest?.dropTracker)link.frame?.remove();}});

const objs={tracker:null as InstanceType<NonNullable<typeof fx.swap>['ObjectTracker']>|null,failed:false,runs:0};
/** Apples over the smoothed boxes, in output coordinates (mirrored with the camera when the lightboard is on). */
function objectFx(c:CanvasRenderingContext2D,w:number,h:number,now:number){
 if(!config.swap||!objs.tracker||!fx.swap)return;
 for(const t of objs.tracker.get(now))fx.swap.drawApple(c,{x:(mirrored()?1-t.x-t.w:t.x)*w,y:t.y*h,w:t.w*w,h:t.h*h},t.alpha);
}
let prevBackground:Background='off';
/** What is drawn: screen mode shows the previous background until a share is actually playing. */
const effective=():Background=>{const b=config.background==='screen'&&!share?.live?prevBackground:config.background;return (b==='slides'||b==='screen')&&!fx.bg?'off':b;};
let aspect=4/3,capSeen:number|null=null,pickSeen:number|null=null;
/** The camera with the cloak applied when it is on and has a stored room and a person mask; otherwise the untouched video. */
function cloakView(p:Pipe,w:number,h:number,now:number):CanvasImageSource{
 const c=p.cloak;
 if(!c||!config.cloak)return p.video;
 c.step(p.video,w,h,now);
 const person=maskImage&&maskCanvas?{data:maskImage.data,mw:maskImage.width,mh:maskImage.height,version:seg.count}:null;
 const was=c.pick?.state,picked=c.pickStep(p.video,w,h,now,person,config.cloakSensitivity);
 if(c.pick?.state!==was&&p===feeder)publish();
 if(picked?.ok&&p===feeder){config={...config,cloakColour:'custom',cloakCustom:picked.range};toContent({t:'cloak-picked',range:picked.range});}
 if(!person)return p.video;
 return c.apply(p.video,w,h,person,config.cloakColour,config.cloakSensitivity,config.cloakCustom)??p.video;
}
function startPick(){if(!fx.cloak)return;const now=performance.now();for(const p of pipes){p.cloak??=new fx.cloak.Cloak();if(p.cloak.phase(now)==='idle')p.cloak.pickBegin(now);else p.cloak.pickBusy(now);}publish();}
/** The light check runs on the camera the tracker reads, whatever the cloak is doing. */
function watchLight(p:Pipe,w:number,h:number,now:number){
 if(p!==feeder||!light||(__MARK__&&!config.cloak))return;
 const c=p.cloak,on=config.cloak&&!!c?.hasRoom&&!!maskImage&&!!maskCanvas;
 if(light.update({video:p.video,w,h,now,person:on?{data:maskImage!.data,mw:maskImage!.width,mh:maskImage!.height}:null,room:c?.roomCanvas??null,cloak:on?{colour:config.cloakColour,sensitivity:config.cloakSensitivity,custom:config.cloakCustom}:null}))publish();
}
function startCapture(){if(!fx.cloak)return;const now=performance.now();for(const p of pipes){p.cloak??=new fx.cloak.Cloak();p.cloak.begin(now);}publish();}
function cloakState(){
 const p=feeder,c=p?.cloak;
 return cloakStatus(config.cloak,!!c?.hasRoom,!!maskCanvas&&seg.state!=='failed',c?.phase(performance.now())??'idle');
}
const pres={from:1,to:1,at:0};
const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
/** How far the presenter is in, 0 to 1, easing over a quarter second unless motion is reduced. */
function presenterAmount(now:number){
 const t=reducedMotion()?1:Math.min(1,(now-pres.at)/PRESENTER_MS),e=1-(1-t)*(1-t);
 return pres.from+(pres.to-pres.from)*e;
}
function setPresenter(next:Presenter,instant=false){
 const target=next==='in'?1:0;if(pres.to===target&&!instant)return;
 const now=performance.now();pres.from=instant?target:presenterAmount(now);pres.to=target;pres.at=now;
}
function togglePresenter(instant=false){
 const presenter:Presenter=pres.to===1?'out':'in';
 config={...config,presenter};setPresenter(presenter,instant);mixer.configure(config.videoVolume,config.duck,presenter==='in',config.hear);patchConfig({presenter});syncShare();
}
let openSince:number|null=null,openFired=false;
function palm(frame:InkFrame,now:number){
 if(!config.palm||config.background!=='screen'||!frame.hands.some(h=>h.pose==='open')){openSince=null;openFired=false;return;}
 openSince??=now;
 if(!openFired&&now-openSince>=1000){openFired=true;togglePresenter();}
}
function step(frame:InkFrame){
 const bg=effective(),slides=bg==='slides',zoomable=slides||bg==='screen',now=performance.now();
 palm(frame,now);
 ctl.options.twoHand=zoomable;ctl.update(frame);view.update(frame,zoomable,ctl.options.flipX);
 const dir=slides?swipe.update(frame):null;
 if(dir){
  const slide=(config.slide+(dir==='next'?1:SLIDE_COUNT-1))%SLIDE_COUNT;config={...config,slide};view.reset(now);
  chip={at:now,pos:ctl.cursor??{x:.5,y:.3},text:`Slide ${slide+1} of ${SLIDE_COUNT}`};patchConfig({slide});
 }
 for(const e of style.update(frame,board.drawing)){
  const pos=ctl.cursor??{x:.5,y:.3};
  if(e==='colour'){const colour=hm().nextIn(COLOURS,config.colour);config={...config,colour};ctl.options.colour=colour;chip={at:now,pos,colour};patchConfig({colour});}
  else{let background=hm().nextIn(share?.live?BACKGROUNDS:BACKGROUNDS.filter(b=>b!=='screen'),config.background);if(seg.state==='failed'&&background!=='screen')background='off';setBackground(background);chip={at:now,pos,text:BACKGROUND_LABELS[background]};patchConfig({background});}
 }
}
/** Two fingers held to the forehead: the presenter vanishes from the frame, or comes back. Over a shared screen it pops the presenter out or in. */
const tele={gone:false,at:-Infinity,screen:false,leave:0};
const failedMods=new Set<string>();
const needMask=()=>effective()!=='off'||config.teleport||config.visor||config.cloak;
const teleporting=(now:number)=>!tele.screen&&(tele.gone||now-tele.at<tms());
function teleport(now:number){
 tele.at=now;clearTimeout(tele.leave);
 if(config.background==='screen'&&share?.live){tele.screen=true;togglePresenter(true);tele.gone=false;if(config.presenter==='out')scheduleLeave();return;}
 tele.screen=false;tele.gone=!tele.gone;if(tele.gone)scheduleLeave();
}
function scheduleLeave(){
 if(!config.teleportLeave)return;
 tele.leave=window.setTimeout(()=>{
  const button=[...document.querySelectorAll<HTMLElement>('button,[role="button"]')].find(b=>/^leave call$/i.test(b.getAttribute('aria-label')?.trim()??''));
  button?.click();
 },hm().TELEPORT_LEAVE_MS);
}
function resetTeleport(){tele.gone=false;tele.at=-Infinity;tele.screen=false;clearTimeout(tele.leave);trigger?.reset();}
/** Two fingers to the side of the head: the visor look toggles, drawn over the eyes with a hero scene behind. Over a shared screen only the visor and caption apply. */
const vis={on:false,at:-Infinity,k:.55,place:null as Place|null,shaped:-Infinity,latest:null as Head|null,seen:-1,hands:[] as Box[],handsAt:-Infinity,voice:'',bmp:null as ImageBitmap|null,audio:null as ArrayBuffer|null,clip:null as AudioBuffer|null,loads:0};
const FALLBACK_HEAD:Head={top:.2,cx:.5,w:.3};
let manual=false,toggleSeen:number|null=null,vinfo:DebugInfo={hands:[],head:null,headSource:'',progress:0,hold:0,on:false,tracker:'idle',fps:0},vhold:{x:number;y:number;p:number}|null=null;
/** The measured head; the fixed fallback when the person mask failed or the look was switched on by hand with no mask. */
const headNow=():Head|null=>track?.get()??(seg.state==='failed'||manual?FALLBACK_HEAD:null);
const sceneOn=()=>vis.on&&effective()!=='screen';
const phrase=()=>fx.visor?fx.visor.clampPhrase(config.visorPhrase):config.visorPhrase;
const visorOn=()=>config.visor&&!!fx.visor&&!!H&&!!track;
function resetVisor(){manual=false;vhold=null;vis.on=false;vis.at=-Infinity;vis.place=null;vis.latest=null;vis.seen=-1;vis.hands=[];vtrigger?.reset();track?.reset();}
function toggleVisor(now:number,points:any[]){
 if(vis.on){vis.on=false;return;}
 const head=headNow();if(!head)return;
 const tip=hm().twoFingers(points,aspect,true);
 vis.k=tip?vm().eyeLine(tip.y,head,aspect):.55;vis.on=true;vis.at=now;speak();if(config.visorSound)try{mixer.chime();}catch{}
}
/** The look by hand, from the popup button or Alt+Shift+V: no sign or mask needed. */
function toggleVisorByHand(now:number){
 if(!visorOn())return;
 if(vis.on){vis.on=false;return;}
 manual=!track.get();toggleVisor(now,[]);
}
function speak(){
 const text=phrase(),say=()=>{try{speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(text));vis.voice='speech';}catch{vis.voice='';}};
 if(!vis.audio){say();return;}
 (async()=>{vis.clip??=await mixer.decode(vis.audio!.slice(0));mixer.play(vis.clip);vis.voice='clip';})().catch(say);
}
const dataBytes=(url:string,kind:string)=>{
 const m=/^data:([^;,]+)[^,]*;base64,(.*)$/s.exec(url);if(!m||!m[1].startsWith(kind+'/')||m[2].length>ASSET_MAX*1.4)return null;
 const bin=atob(m[2]),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
 return {type:m[1],bytes};
};
async function applyAssets(image?:string,audio?:string){
 const id=++vis.loads,img=image?dataBytes(image,'image'):null,snd=audio?dataBytes(audio,'audio'):null;
 vis.audio=snd?snd.bytes.buffer as ArrayBuffer:null;vis.clip=null;
 let bmp:ImageBitmap|null=null;
 if(img)try{bmp=await createImageBitmap(new Blob([img.bytes],{type:img.type}));}catch{}
 if(id!==vis.loads){bmp?.close();return;}
 vis.bmp?.close();vis.bmp=bmp;
}
/** Head box from the latest mask, eased every frame; held still while a two-finger hand is up because the hand widens the mask. */
function syncHead(now:number){
 if(!visorOn()||!maskImage||!maskCanvas)return;
 vis.latest=vm().headBox(maskImage.data,maskCanvas.width,maskCanvas.height,now-vis.handsAt<300?vis.hands:[]);
 track.update(vis.latest,now-vis.shaped<300);
}
function visorFx(c:CanvasRenderingContext2D,w:number,h:number,now:number,r={x:0,y:0,w,h}){
 if(!vis.on||!fx.visor)return;
 const head=headNow();if(!head)return;
 const b=vm().visorBox(head,vis.k,w/h,config.lightboard),px=r.x+b.x*r.w,py=r.y+b.y*r.h,pw=b.w*r.w,age=now-vis.at;
 vm().drawVisor(c,px,py,pw,now);
 if(!reducedMotion()&&age<vm().VISOR_BEAM_MS)vm().drawBeam(c,px,py,pw,w,vm().beamLook(age/vm().VISOR_BEAM_MS));
 if(age<vm().VISOR_CAPTION_MS)vm().drawCaption(c,phrase(),w,h,{x:(r.x+(config.lightboard?1-head.cx:head.cx)*r.w)/w,top:(r.y+head.top*r.h)/h,w:head.w*r.w/w,eye:py/h},vm().captionAlpha(age/vm().VISOR_CAPTION_MS));
}
/** The hold ring while a sign is held, and the debug readout when it is switched on. Both sit in output coordinates. */
function visorHud(c:CanvasRenderingContext2D,w:number,h:number){
 if(!visorOn())return;
 const flipX=(x:number)=>config.lightboard?x:1-x;
 if(vhold)vm().drawHold(c,w,h,flipX(vhold.x),vhold.y,vhold.p);
 if(config.visorDebug)vm().drawDebug(c,w,h,{...vinfo,on:vis.on,head:headNow()},flipX);
}
function headTop(){return maskImage&&maskCanvas?hm().maskTop(maskImage.data,maskCanvas.width,maskCanvas.height):null;}
let dbg:{at:number;aspect:number;hands:any[]}={at:0,aspect:1,hands:[]};
function handle(landmarks:any[],world:any[],handedness:(string|null)[]){
 if(!H||(!config.ink&&!config.teleport&&!config.visor))return;
 const now=performance.now();let frame:InkFrame=gestures.update(landmarks,now,world,handedness,aspect);
 const head=visorOn()?headNow():null;
 if(visorOn()){
  vis.hands=frame.hands.map(h=>vm().handBox(h.landmarks,.02)).filter((b):b is Box=>!!b);vis.handsAt=now;
  if(frame.hands.some(h=>hm().twoFingers(h.landmarks,aspect,true)||vm().handNearHead(vm().handBox(h.landmarks),head,aspect)))vis.shaped=now;
 }
 if(config.teleport){
  const top=headTop(),signing=frame.hands.filter(h=>head?vm().signPlace(h.landmarks,head,aspect)==='forehead':hm().teleportPose(h.landmarks,top,aspect));
  if(trigger.update(signing.length>0,now))teleport(now);
  // The sign looks like the colour-change pose, so a signing hand takes no part in ink.
  if(signing.length)frame={...frame,hands:frame.hands.filter(h=>!signing.includes(h))};
 }
 if(visorOn()){
  const reads=frame.hands.map(h=>vm().visorRead(h.landmarks,head,aspect,Math.hypot(h.velocity.x,h.velocity.y)));
  const sides=frame.hands.filter((_,i)=>reads[i].kind!==null),fingers=reads.some(r=>r.kind==='fingers'),hold=fingers?vm().VISOR_FINGERS_MS:vm().VISOR_PALM_MS;
  vis.place=frame.hands.map(h=>vm().signPlace(h.landmarks,head,aspect)).find(p=>p)??null;
  if(vtrigger.update(sides.length>0,now,hold))toggleVisor(now,frame.hands.find((_,k)=>reads[k].kind==='fingers')?.landmarks??[]);
  const first=reads.find((r):r is Extract<VisorRead,{kind:'fingers'|'palm'}>=>r.kind!==null),progress=vtrigger.progress(now,hold);
  vhold=first&&progress>0&&!vis.on?{x:first.x,y:first.y,p:progress}:null;
  vinfo={hands:frame.hands.map((h,i)=>({points:h.landmarks,read:reads[i]})),head,headSource:track.get()?'from mask':'fallback box',progress,hold,on:vis.on,tracker:link.state,fps:Math.round(link.fps)};
  if(sides.length)frame={...frame,hands:frame.hands.filter(h=>!sides.includes(h))};
 }
 if(testing)dbg={at:now,aspect,hands:frame.hands.map(h=>h.landmarks)};
 if(config.ink)step(frame);
 publish();
}
const patchConfig=(patch:Partial<InkConfig>)=>toContent({t:'patch',patch});
let chip:{at:number;pos:{x:number;y:number};colour?:string;text?:string}|null=null;
const seg={state:'idle' as SegState,ms:0,count:0};
let maskCanvas:HTMLCanvasElement|null=null,maskPrev:Float32Array|null=null,maskImage:ImageData|null=null;
function setBackground(background:Background){remember(background);config={...config,background};if(!needMask())clearMask();syncShare();}
function remember(next:Background){if(next==='screen'&&config.background!=='screen')prevBackground=config.background;if(next!==config.background)view.reset(performance.now());}
function clearMask(){maskCanvas=null;maskPrev=null;maskImage=null;}
function segFailed(){seg.state='failed';clearMask();if(config.background==='screen'){prevBackground='off';syncShare();}else if(config.background!=='off'){setBackground('off');patchConfig({background:'off'});}publish();}
/** Person confidence bytes become a small alpha canvas, eased over time and sharpened so the edge does not shimmer. */
function setMask(bytes:Uint8Array,mw:number,mh:number){
 if(!maskCanvas||maskCanvas.width!==mw||maskCanvas.height!==mh||!maskPrev||!maskImage){maskCanvas=document.createElement('canvas');maskCanvas.width=mw;maskCanvas.height=mh;maskPrev=null;maskImage=new ImageData(mw,mh);}
 const first=!maskPrev;maskPrev??=new Float32Array(mw*mh);const d=maskImage.data;
 for(let i=0;i<bytes.length&&i<maskPrev.length;i++){
  const v=bytes[i]/255,s=maskPrev[i]=first?v:maskPrev[i]*.5+v*.5,a=Math.max(0,Math.min(1,(s-.3)/.4));
  d[i*4+3]=a*255;
 }
 maskCanvas.getContext('2d')!.putImageData(maskImage,0,0);seg.count++;
}
const mirrored=()=>config.lightboard&&(!__MARK__||effects());
const effects=()=>config.ink||config.teleport||config.visor||config.cloak||config.swap||config.background!=='off';
const wanted=():FxName[]=>{
 const w:FxName[]=[];
 if(handsNeeded())w.push('hands');
 if(config.visor)w.push('visor');
 if(config.cloak)w.push('cloak');
 if(config.background==='slides'||config.background==='screen')w.push('bg');
 if(config.swap)w.push('swap');
 return w;
};
const asked=new Set<FxName>();
/** Effect code arrives after the first click on its effect; each piece is requested once. */
function ensure(){
 for(const name of wanted())if(!fx[name]&&!asked.has(name)){asked.add(name);toContent({t:'need-module',name});}
 adopt();
}
/** Builds the state each loaded piece needs, once. */
function adopt(){
 if(fx.hands&&!H){
  H=fx.hands;board=new H.InkBoard();ctl=new H.InkController(board,H.INK_REFINED);gestures=new H.GestureTracker();style=new H.StyleGestures();swipe=new H.SwipeDetector();trigger=new H.TeleportTrigger();
  ctl.options.flipX=!mirrored();ctl.options.colour=config.colour;board.setKeep(config.keep,performance.now());
 }
 if(fx.visor&&H&&!track){track=new fx.visor.HeadTrack();vtrigger=new H.TeleportTrigger(fx.visor.VISOR_GRACE_MS);}
 if(fx.cloak&&!light)light=new fx.cloak.LightWatch();
 if(fx.swap&&!objs.tracker)objs.tracker=new fx.swap.ObjectTracker();
 if(fx.bg&&!share){share=new fx.bg.Share(mixer);pill=new fx.bg.Pill();wireShare();}
}
let lastPublished='',configSeen=false;
function publish(){
 const status:InkStatus={tracker:link.state,hand:!!H&&ctl.cursor!==null,fps:Math.round(link.fps),ms:Math.round(link.ms),seg:seg.state,segMs:Math.round(seg.ms),share:!!share?.live,cloak:cloakState(),pick:config.cloak?feeder?.cloak?.pickInfo(performance.now(),config.cloakColour):undefined,light:light?.state,fxFailed:[...failedMods]};
 const json=JSON.stringify(status);if(json===lastPublished)return;lastPublished=json;toContent({t:'status',status});
}
function applyConfig(next:InkConfig){
 rawConfig=next;
 applyNow(suspended?{...next,ink:false,teleport:false,visor:false,cloak:false,swap:false,background:'off'}:next);
}
function applyNow(next:InkConfig){
 const now=performance.now(),was=mirrored(),slide=config.slide,merged={...DEFAULT_CONFIG,...next};remember(merged.background);config=merged;
 if(config.slide!==slide)view.reset(now);
 if(H)ctl.options.flipX=!mirrored();
 setPresenter(config.presenter,!configSeen);configSeen=true;
 mixer.configure(config.videoVolume,config.duck,config.presenter==='in',config.hear);
 if(!config.teleport)resetTeleport();
 if(!config.visor)resetVisor();
 if(!config.swap){objs.tracker?.reset();objs.failed=false;failedMods.delete('object model');}
 if(!config.cloak)for(const p of pipes)p.cloak?.abort();
 if(toggleSeen===null)toggleSeen=config.visorToggle;else if(config.visorToggle!==toggleSeen){toggleSeen=config.visorToggle;toggleVisorByHand(performance.now());}
 if(capSeen===null)capSeen=config.cloakCapture;else if(config.cloakCapture!==capSeen){capSeen=config.cloakCapture;if(config.cloak)startCapture();}
 if(pickSeen===null)pickSeen=config.cloakPick;else if(config.cloakPick!==pickSeen){pickSeen=config.cloakPick;if(config.cloak)startPick();}
 if(!needMask())clearMask();else if(seg.state==='failed'&&config.background!=='screen'){config.background='off';patchConfig({background:'off'});}
 if(config.background!=='screen'&&share?.track)share.stop(false);
 syncShare();
 if(H&&was!==mirrored()){ctl.reset(now);gestures.reset();board.clear();}
 scanViews();
 if(H){ctl.options.colour=config.colour;board.setKeep(config.keep,now);}
 if(clearSeen===null)clearSeen=config.clearAt;else if(config.clearAt!==clearSeen){clearSeen=config.clearAt;board?.clear();}
 if(!config.ink&&H){ctl.reset(now);gestures.reset();board.clear();}
 ensure();syncTracker();
 publish();
}

function drawFrame(p:Pipe){
 const {video,canvas,ctx}=p;
 if(video.readyState<2||!video.videoWidth)return;
 if(canvas.width!==video.videoWidth||canvas.height!==video.videoHeight){canvas.width=video.videoWidth;canvas.height=video.videoHeight;}
 const w=canvas.width,h=canvas.height,now=performance.now();
 const bg=effective();
 syncHead(now);
 p.view=cloakView(p,w,h,now);
 watchLight(p,w,h,now);
 if(maskCanvas&&!noComposite&&config.teleport&&p.frames++%3===0)updatePlate(p,w,h);
 if(bg==='screen')screenFrame(p,w,h);
 else if(maskCanvas&&!noComposite&&(bg!=='off'||teleporting(now)||sceneOn()))composite(p,w,h);
 else{camera(ctx,p.view,w,h);if(sceneOn()&&!maskCanvas)visorFx(ctx,w,h,now);}
 if(config.cloak){p.cloak?.overlay(ctx,w,h,now);p.cloak?.pickOverlay(ctx,w,h,now);light?.overlay(ctx,w,h);}
 objectFx(ctx,w,h,now);
 visorHud(ctx,w,h);
 if(!config.ink||!H)return;
 board.prune(now);
 hm().renderInk(ctx,w,h,board,now,link.state==='ready'||synthetic?ctl.cursor:null,config.colour);
 if(chip)hm().renderChip(ctx,w,h,chip.pos,now-chip.at,chip);
 if(config.guide)bg==='screen'?hm().renderGuide(ctx,w,h,hm().SCREEN_GUIDE_LINES,config.layout==='side'):hm().renderGuide(ctx,w,h);
}
/** The camera, mirrored when the lightboard is on; the mask and the person layer use the same transform so they always agree. */
function camera(c:CanvasRenderingContext2D,source:CanvasImageSource,w:number,h:number,inset=0){
 c.save();if(mirrored()){c.translate(w,0);c.scale(-1,1);}
 c.drawImage(source,-w*inset,-h*inset,w*(1+2*inset),h*(1+2*inset));c.restore();
}
function backdrop(p:Pipe,w:number,h:number,now:number){
 const c=p.ctx,bg=effective(),empty=teleporting(now);
 if(sceneOn()){vm().drawScene(c,w,h,now,phrase(),vis.bmp,vis.bmp?{w:vis.bmp.width,h:vis.bmp.height}:undefined);return;}
 if(bg==='off'||(bg==='blur'&&empty)){emptyRoom(p,w,h,bg==='blur');return;}
 if(bg==='blur'){c.filter='blur(14px)';camera(c,p.view,w,h,.04);c.filter='none';return;}
 const v=view.current(now);c.save();c.translate(w/2+v.x*w,h/2+v.y*h);c.scale(v.zoom,v.zoom);c.translate(-w/2,-h/2);
 fx.bg!.drawSlide(c,w,h,config.slide);c.restore();
}
/** The presenter cut out of the camera on a transparent canvas the size of the frame. */
function person(p:Pipe,w:number,h:number){
 if(!p.tmp||p.tmp.width!==w||p.tmp.height!==h){p.tmp=document.createElement('canvas');p.tmp.width=w;p.tmp.height=h;}
 const t=p.tmp.getContext('2d')!;
 t.globalCompositeOperation='source-over';t.clearRect(0,0,w,h);camera(t,p.view,w,h);
 t.globalCompositeOperation='destination-in';t.filter='blur(3px)';camera(t,maskCanvas!,w,h);t.filter='none';t.globalCompositeOperation='source-over';
 return p.tmp;
}
function composite(p:Pipe,w:number,h:number){
 const now=performance.now();backdrop(p,w,h,now);
 if(!teleporting(now)){p.ctx.drawImage(person(p,w,h),0,0);visorFx(p.ctx,w,h,now);return;}
 drawLook(p.ctx,person(p,w,h),{x:0,y:0,w,h},look(now));
}
const canvasFor=(c:HTMLCanvasElement|undefined,w:number,h:number)=>{if(c&&c.width===w&&c.height===h)return c;const n=document.createElement('canvas');n.width=w;n.height=h;return n;};
/** The room behind the presenter, built up from every frame where they are not standing. */
function updatePlate(p:Pipe,w:number,h:number){
 const fresh=!p.plate||p.plate.width!==w||p.plate.height!==h;p.plate=canvasFor(p.plate,w,h);p.plateTmp=canvasFor(p.plateTmp,w,h);
 if(fresh)p.plate.getContext('2d')!.clearRect(0,0,w,h);
 const t=p.plateTmp.getContext('2d')!;
 t.globalCompositeOperation='source-over';t.clearRect(0,0,w,h);camera(t,p.view,w,h);
 // The person mask is stretched past the frame edges and stamped at small offsets all round, so the cut-out grows past the outline and no halo lands in the room.
 const d=Math.round(w*.02);t.globalCompositeOperation='destination-out';t.filter='blur(4px)';
 for(const dx of [-d,0,d])for(const dy of [-d,0,d]){t.save();t.translate(dx,dy);camera(t,maskCanvas!,w,h,.04);t.restore();}
 t.filter='none';t.globalCompositeOperation='source-over';
 p.plate.getContext('2d')!.drawImage(p.plateTmp,0,0);
 buildFill(p);
}
/** The room halved again and again; each halving averages only the pixels seen so far, and the smallest is made solid, so stretching the levels back up fills every gap with nearby room colour. */
function buildFill(p:Pipe){
 const levels=p.fill??=[];let src:HTMLCanvasElement=p.plate!,i=0;
 while(src.width>8){
  const w=Math.max(1,src.width>>1),h=Math.max(1,src.height>>1),c=levels[i]=canvasFor(levels[i],w,h),t=c.getContext('2d',{willReadFrequently:true})!;
  t.clearRect(0,0,w,h);t.imageSmoothingEnabled=true;t.drawImage(src,0,0,w,h);src=c;i++;
 }
 levels.length=i;if(!i)return;
 const last=levels[i-1],t=last.getContext('2d',{willReadFrequently:true})!,img=t.getImageData(0,0,last.width,last.height),d=img.data;
 let r=0,g=0,b=0,n=0;for(let k=0;k<d.length;k+=4)if(d[k+3]>0){r+=d[k];g+=d[k+1];b+=d[k+2];n++;}
 for(let k=0;k<d.length;k+=4){if(d[k+3]>0)d[k+3]=255;else if(n){d[k]=r/n;d[k+1]=g/n;d[k+2]=b/n;d[k+3]=255;}}
 t.putImageData(img,0,0);
}
function emptyRoom(p:Pipe,w:number,h:number,blurred:boolean){
 const c=p.ctx;c.fillStyle='#1b1e24';c.fillRect(0,0,w,h);
 if(!p.plate){c.filter='blur(24px) brightness(.6)';camera(c,p.view,w,h,.04);c.filter='none';return;}
 c.imageSmoothingEnabled=true;
 for(const level of [...(p.fill??[])].reverse())c.drawImage(level,0,0,w,h);
 c.filter='blur(24px)';c.drawImage(p.plate,0,0);c.filter=blurred?'blur(14px)':'none';c.drawImage(p.plate,0,0);c.filter='none';
}
function look(now:number):TeleportLook{return hm().teleportLook((now-tele.at)/tms(),tele.screen?config.presenter==='out':tele.gone,reducedMotion());}
/** The person squeezed toward their own middle, with a bright streak while they go. */
function drawLook(c:CanvasRenderingContext2D,img:CanvasImageSource,r:{x:number;y:number;w:number;h:number},l:TeleportLook){
 const m=maskImage&&maskCanvas?hm().maskCentre(maskImage.data,maskCanvas.width,maskCanvas.height):.5,cx=r.x+r.w*(config.lightboard?1-m:m),by=r.y+r.h;
 if(l.alpha>0){c.save();c.globalAlpha=l.alpha;c.translate(cx,by);c.scale(l.scaleX,l.scaleY);c.translate(-cx,-by);c.drawImage(img,r.x,r.y,r.w,r.h);c.restore();}
 if(l.flash>0){
  const lw=Math.max(2,r.w*.01),g=c.createLinearGradient(cx-lw*4,0,cx+lw*4,0);
  g.addColorStop(0,'rgba(120,200,255,0)');g.addColorStop(.5,'rgba(235,248,255,1)');g.addColorStop(1,'rgba(120,200,255,0)');
  c.save();c.globalAlpha=l.flash;c.globalCompositeOperation='lighter';c.fillStyle=g;c.fillRect(cx-lw*4,r.y,lw*8,r.h);c.restore();
 }
}
const LAYOUT_SCALE:Record<Layout,number>={corner:.42,side:.62,full:1};
/** Where the presenter sits over the shared screen, anchored to the bottom edge. */
function placement(layout:Layout,w:number,h:number){
 const s=LAYOUT_SCALE[layout],dw=w*s,dh=h*s;
 return {x:layout==='corner'?w-dw-w*.02:layout==='side'?-w*.06:0,y:h-dh,w:dw,h:dh};
}
function fit(c:CanvasRenderingContext2D,v:HTMLVideoElement,w:number,h:number){
 const k=Math.min(w/v.videoWidth,h/v.videoHeight),dw=v.videoWidth*k,dh=v.videoHeight*k;
 c.drawImage(v,(w-dw)/2,(h-dh)/2,dw,dh);
}
function screenFrame(p:Pipe,w:number,h:number){
 const {ctx}=p,now=performance.now(),v=view.current(now);
 ctx.fillStyle='#0d1017';ctx.fillRect(0,0,w,h);
 ctx.save();ctx.translate(w/2+v.x*w,h/2+v.y*h);ctx.scale(v.zoom,v.zoom);ctx.translate(-w/2,-h/2);fit(ctx,share.video!,w,h);ctx.restore();
 if(tele.screen&&now-tele.at<tms()&&maskCanvas&&!noComposite){drawLook(ctx,person(p,w,h),placement(config.layout,w,h),look(now));return;}
 const amount=presenterAmount(now);
 if(amount<.005)return;
 const k=.85+.15*amount;
 ctx.save();ctx.globalAlpha=amount;
 if(maskCanvas&&!noComposite){const r=placement(config.layout,w,h),cx=r.x+r.w/2,cy=r.y+r.h;ctx.translate(cx,cy);ctx.scale(k,k);ctx.translate(-cx,-cy);ctx.drawImage(person(p,w,h),r.x,r.y,r.w,r.h);ctx.restore();visorFx(ctx,w,h,now,r);return;}
 // Without a person mask the camera sits in a framed box in the corner.
 const s=.3,bw=w*s,bh=h*s,bx=w-bw-w*.025,by=h-bh-h*.04,rad=Math.min(bw,bh)*.08,cx=bx+bw/2,cy=by+bh;
 ctx.translate(cx,cy);ctx.scale(k,k);ctx.translate(-cx,-cy);
 ctx.save();ctx.beginPath();ctx.roundRect(bx,by,bw,bh,rad);ctx.clip();ctx.translate(bx,by);ctx.scale(s,s);camera(ctx,p.view,w,h);ctx.restore();
 ctx.save();ctx.beginPath();ctx.roundRect(bx,by,bw,bh,rad);ctx.lineWidth=Math.max(2,w*.003);ctx.strokeStyle='rgba(255,255,255,.85)';ctx.stroke();ctx.restore();
 ctx.restore();
}
/** Screen content asks the encoder to keep detail over motion; the pill shows only while a camera is in use. */
function syncShare(){
 const sharing=!!share?.live&&config.background==='screen';
 for(const p of pipes)try{p.out.contentHint=sharing?'detail':'';}catch{}
 pill?.render({visible:config.background==='screen'&&pipes.size>0,sharing:!!share?.live,file:!!share?.isFile,playing:!!share?.playing,label:share?.label??'',layout:config.layout,presenter:config.presenter});
 publish();
}
function wireShare(){
share.onChange=()=>{if(!share.live)view.reset(performance.now());syncShare();};
pill.onShare=()=>{mixer.resume();share.start().catch(()=>{});};
pill.onFile=file=>share.playFile(file);
pill.onToggle=()=>share.toggle();
pill.onSeek=s=>share.seek(s);
pill.onPresenter=()=>{tele.screen=false;togglePresenter();};
pill.onStop=()=>share.stop();
pill.onLayout=layout=>{config={...config,layout};patchConfig({layout});syncShare();};
pill.onClose=()=>{share.stop(false);const background=prevBackground;setBackground(background);patchConfig({background});};
}
const typing=(e:KeyboardEvent)=>{const t=e.composedPath()[0];return t instanceof HTMLElement&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));};
window.addEventListener('keydown',e=>{
 if(suspended||e.code!=='KeyP'||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.repeat||config.background!=='screen'||!pipes.size||typing(e))return;
 e.preventDefault();e.stopPropagation();tele.screen=false;togglePresenter();
},true);
window.addEventListener('keydown',e=>{
 if(suspended||e.code!=='KeyC'||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.repeat||!config.cloak||!pipes.size||typing(e))return;
 e.preventDefault();e.stopPropagation();startCapture();
},true);
window.addEventListener('keydown',e=>{
 if(suspended||e.code!=='KeyV'||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.repeat||!config.visor||!pipes.size||typing(e))return;
 e.preventDefault();e.stopPropagation();toggleVisorByHand(performance.now());
},true);
let feeder:Pipe|null=null;
function feed(p:Pipe){
 const now=performance.now();
 if((!handsNeeded()&&!needMask()&&!objectsNeeded())||link.state!=='ready'||synthetic||p!==feeder||!link.frame?.contentWindow||p.video.readyState<2)return;
 if(link.inflight&&now-link.inflight<STALL_MS)return;
 if(link.inflight&&now-link.lastResult>STALL_MS){setState('failed');return;}
 if(now-link.lastSend<SEND_MS)return;
 link.lastSend=now;link.inflight=now;link.sent++;
 const segment=needMask()&&seg.state!=='failed'?(testing&&(window as any).__smInkTest?.failSegmenter?'fail':link.sent%(ctl?.cursor?.drawing?4:2)===0):false;aspect=p.video.videoWidth/p.video.videoHeight;
 createImageBitmap(p.video,{resizeWidth:FRAME_W,resizeHeight:Math.max(1,Math.round(FRAME_W/aspect)),resizeQuality:'low'}).then(
  bitmap=>{try{link.frame!.contentWindow!.postMessage({ns:NS,t:'frame',token:link.token,bitmap,segment,hands:handsNeeded(),want:needMask(),objects:objectsNeeded(),at:now},link.origin,[bitmap]);}catch{bitmap.close();link.inflight=0;}},
  ()=>{link.inflight=0;});
}
// The call page mirrors its preview of our track, which would undo the lightboard flip, so those elements get a counter flip composed on top of whatever transform they already have.
const ours=new Set<MediaStreamTrack>(),flipped=new Map<HTMLVideoElement,{inline:string;applied:string}>();
const isOurs=(v:HTMLVideoElement)=>v.srcObject instanceof MediaStream&&v.srcObject.getVideoTracks().some(t=>ours.has(t)&&t.readyState==='live');
function unflip(v:HTMLVideoElement){const f=flipped.get(v);if(!f)return;flipped.delete(v);v.style.transform=f.inline;v.removeAttribute('data-sm-ink-flip');}
function flip(v:HTMLVideoElement){
 let f=flipped.get(v);
 if(f&&v.style.transform===f.applied)return;
 if(f)f.inline=v.style.transform;else f={inline:v.style.transform,applied:''};
 const base=getComputedStyle(v).transform;f.applied=(base==='none'?'':base+' ')+'scaleX(-1)';
 flipped.set(v,f);v.style.transform=f.applied;v.setAttribute('data-sm-ink-flip','1');
}
function scanViews(){
 for(const v of [...flipped.keys()])if(!mirrored()||!v.isConnected||!isOurs(v))unflip(v);
 if(!mirrored()||!ours.size)return;
 for(const v of document.querySelectorAll('video'))if(isOurs(v))flip(v);
}
let scanQueued=false,scanTimer=0,publishTimer=0;
const observer=new MutationObserver(()=>{if(scanQueued)return;scanQueued=true;requestAnimationFrame(()=>{scanQueued=false;scanViews();});});
function startTimers(){
 stopTimers();
 scanTimer=window.setInterval(scanViews,500);publishTimer=window.setInterval(()=>{if(pipes.size)publish();},1000);
 observer.observe(document,{childList:true,subtree:true});
}
function stopTimers(){clearInterval(scanTimer);clearInterval(publishTimer);observer.disconnect();}
function teardown(p:Pipe){
 if(p.dead)return;p.dead=true;clearTimeout(p.timer);pipes.delete(p);p.video.srcObject=null;
 if(feeder===p)feeder=[...pipes].pop()??null;
 if(!pipes.size){ctl?.reset(performance.now());gestures?.reset();}
 syncShare();syncTracker();
}

async function build(stream:MediaStream){
 const src=stream.getVideoTracks()[0];if(!src)return stream;
 const video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=new MediaStream([src]);
 await Promise.race([new Promise<void>(r=>{video.onloadedmetadata=()=>r();}),new Promise<never>((_,j)=>setTimeout(()=>j(new Error('metadata')),4000))]);
 await video.play();
 const canvas=document.createElement('canvas');canvas.width=video.videoWidth||640;canvas.height=video.videoHeight||480;
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('canvas');
 ctx.drawImage(video,0,0,canvas.width,canvas.height);
 const out=canvas.captureStream(30).getVideoTracks()[0];if(!out)throw new Error('capture');
 const p:Pipe={video,view:video,canvas,ctx,src,out,timer:0,dead:false,frames:0};
 const stopOut=out.stop.bind(out),getSettings=out.getSettings.bind(out);
 out.stop=()=>{stopOut();src.stop();teardown(p);};
 out.getSettings=()=>({...getSettings(),...src.getSettings()});out.getConstraints=()=>src.getConstraints();
 out.getCapabilities=()=>src.getCapabilities();
 out.applyConstraints=async c=>{try{await src.applyConstraints(c);}catch{}};
 Object.defineProperty(out,'label',{get:()=>src.label});
 ours.add(out);const clone=out.clone.bind(out);out.clone=()=>{const c=clone();ours.add(c);return c;};
 src.addEventListener('ended',()=>{if(!p.dead){stopOut();teardown(p);out.dispatchEvent(new Event('ended'));}});
 const loop=()=>{if(p.dead)return;try{drawFrame(p);feed(p);}catch{}p.timer=window.setTimeout(loop,1000/30);};
 if(testing)((window as any).__smInk.sources??=[]).push(src);
 pipes.add(p);feeder=p;loop();ensure();syncTracker();syncShare();
 return new MediaStream([out,...stream.getAudioTracks()]);
}

/** The microphone and the background's sound as one track; disabling or stopping it silences or ends both. */
function withMix(stream:MediaStream){
 const mic=stream.getAudioTracks()[0];if(!mic)return stream;
 return new MediaStream([...stream.getVideoTracks(),mixer.mix(mic)]);
}
/** In bookmark mode the microphone is rewrapped only for what needs it: the visor sound and a screen background's audio. */
const micMixed=()=>!__MARK__||(config.visor&&config.visorSound)||config.background!=='off';
const proto=MediaDevices.prototype,original=proto.getUserMedia;
const wrapped={async getUserMedia(this:MediaDevices,constraints?:MediaStreamConstraints){
 const stream:MediaStream=await original.call(this,constraints);
 if(!constraints||suspended)return stream;
 let result=stream;
 if(constraints.video)try{result=await build(stream);}catch{result=stream;}
 if(constraints.audio&&micMixed())try{result=withMix(result);}catch{}
 return result;
}}.getUserMedia;
Object.defineProperty(proto,'getUserMedia',{value:wrapped,writable:true,configurable:true,enumerable:true});
startTimers();
adopt();
toContent({t:'need-config'});

if(testing)(window as any).__smInk={
 feed:(hands:any[],handedness:(string|null)[]=[])=>{synthetic=true;handle(hands,[],handedness);},
 mask:(bytes:number[]|null,mw=16,mh=12)=>{synthetic=true;if(bytes){maskPrev=null;setMask(Uint8Array.from(bytes),mw,mh);}else clearMask();},
 noComposite:(on:boolean)=>{noComposite=on;},
 assets:(image?:string,audio?:string)=>applyAssets(image,audio),
 share:(stream:MediaStream|null)=>{if(stream)share?.use(stream);else share?.stop();},
 pill:()=>document.querySelector('[data-sm-ink-pill]')!==null,
 live:()=>{synthetic=false;},
 swap:(boxes:{x:number;y:number;w:number;h:number}[])=>{const now=performance.now();objs.tracker?.update(boxes,[],now,now,aspect);},
 debug:()=>({at:dbg.at,aspect:dbg.aspect,hands:dbg.hands,box:vis.latest,track:track?.get(),mask:maskImage&&maskCanvas?{w:maskCanvas.width,h:maskCanvas.height,a:Array.from({length:maskCanvas.width*maskCanvas.height},(_,i)=>maskImage!.data[i*4+3])}:null,seg:seg.state,tracker:link.state}),
 state:()=>({view:{...view.current(performance.now())},strokes:board?.strokes.map(s=>({n:s.points.length,first:s.points[0],last:s.points[s.points.length-1],colour:s.colour,finishedAt:s.finishedAt})),cursor:ctl?.cursor,chip,seg:{...seg},hasMask:!!maskCanvas,flipped:flipped.size,share:{live:share?.live,label:share?.label,file:share?.isFile,playing:share?.playing,time:share?.video?.currentTime??0,duration:share?.video?.duration??0,hint:[...pipes].map(p=>p.out.contentHint)},prevBackground,effective:effective(),tracker:link.state,models:link.models,swap:{runs:objs.runs,failed:objs.failed,drawn:objs.tracker?.get(performance.now()).length??0},readyMs:link.readyMs,fps:link.fps,ms:link.ms,config,audio:mixer.state(),presenter:presenterAmount(performance.now()),visor:{manual,progress:vinfo.progress,reads:vinfo.hands.map(x=>x.read.kind??x.read.why),on:vis.on,place:vis.place,box:track?.get(),k:vis.k,scene:vis.bmp?'custom':'builtin',active:sceneOn(),since:performance.now()-vis.at,voice:vis.voice,audio:!!vis.audio},teleport:{gone:tele.gone,screen:tele.screen,since:performance.now()-tele.at,plate:[...pipes].some(p=>!!p.plate)},pipes:pipes.size,sent:link.sent,cloak:{status:cloakState(),pick:feeder?.cloak?.pickInfo(performance.now(),config.cloakColour),light:light?.state,ms:feeder?.cloak?.ms??0,room:!!feeder?.cloak?.hasRoom}}),
};
