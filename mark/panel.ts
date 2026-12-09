import {MODULES,MODULE_INFO,moduleOn,moduleSwitch,type ModuleName,BACKGROUNDS,BACKGROUND_LABELS,COLOURS,LAYOUTS,LAYOUT_LABELS,SLIDE_COUNT,statusText,type InkConfig} from '../extension/protocol';
import {CLOAK_CHOICES,CLOAK_LABELS,LIGHT_TEXT,cloakStatusText,hsvCss,pickNote,type CloakColour} from '../extension/cloak-math';
import {MARK_ASSET_MAX,cameraAlreadyOn,keep,recall,resume,save,saveAssets,store,suspend} from './host';

const CSS=`
:host{all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;--ink:#fff7e8;--dim:rgba(255,247,232,.72);--gold:#ffc861;--violet:#0f0929;--line:rgba(255,255,255,.2);--field:rgba(255,255,255,.1)}
:host([hidden]){display:none}
*{box-sizing:border-box}
[hidden]{display:none!important}
.card{width:min(264px,calc(100vw - 16px));border-radius:18px;background:rgba(15,9,41,.86);border:1px solid var(--line);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:var(--ink);font:13px/1.3 ui-rounded,system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.4)}
.card.is-collapsed{width:auto}
header{display:flex;align-items:center;gap:4px;padding:8px 8px 8px 12px;cursor:grab;touch-action:none;user-select:none}
header:active{cursor:grabbing}
h1{margin:0;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font:800 12px/1.2 ui-rounded,system-ui,sans-serif;white-space:nowrap}
header button{height:26px;padding:0 8px;border-radius:13px;border:1px solid var(--line);background:var(--field);color:inherit;font:700 12px/1 system-ui,sans-serif;cursor:pointer}
header #close{border-color:rgba(255,120,110,.7);color:#ff9d94}
header #close:hover{background:rgba(255,80,70,.25)}
.live{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:#6b7280}
.live.on{background:#30d158;box-shadow:0 0 0 3px rgba(48,209,88,.25)}
.sec{display:grid;gap:8px;padding:10px;border:1px solid var(--line);border-radius:12px;background:rgba(255,255,255,.04)}
.sec-h{display:flex;align-items:center;gap:8px}
.sec-h b{flex:1}
.mini{padding:2px 8px;border:1px solid var(--line);border-radius:10px;background:var(--field);color:inherit;cursor:pointer;font-size:11px}
.add{display:grid;gap:6px}
.add h2{margin:0;font:800 12px/1.2 ui-rounded,system-ui,sans-serif;color:var(--dim)}
.add button{display:grid;gap:1px;text-align:left;padding:7px 10px;border:1px dashed var(--line);border-radius:10px;background:transparent;color:inherit;cursor:pointer}
.add button:hover{background:var(--field)}
.add button small{color:var(--dim);font-size:11px}
.keep{margin:0;color:var(--dim);font-size:11px;border-top:1px solid var(--line);padding-top:8px}
.body{display:grid;gap:10px;padding:2px 14px 14px;overflow:auto}
.is-collapsed .body{display:none}
label{display:flex;gap:8px;align-items:center}
input[type=checkbox]{accent-color:var(--gold);margin:0;flex:none}
input[type=range]{accent-color:var(--gold);width:100%}
button{font:inherit}
.act{padding:6px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:inherit;cursor:pointer}
.act:hover{background:rgba(255,255,255,.18)}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.note{margin:0;color:var(--dim);font-size:11px;line-height:1.35}
.warn{color:var(--gold)}
.camera{margin:0;padding:8px 10px;border-radius:10px;background:rgba(255,200,97,.16);border:1px solid rgba(255,200,97,.5);color:var(--gold);font-weight:700}
#status{margin:0;color:var(--dim)}
#swatches,#backgrounds,#layouts{display:flex;gap:6px}
#swatches{gap:8px}
#swatches button{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}
#swatches button[aria-checked=true]{border-color:#fff}
#backgrounds button{flex:1;height:30px;border-radius:8px;border:2px solid transparent;cursor:pointer;padding:0;color:#fff;font-size:11px;text-shadow:0 1px 2px #000}
#backgrounds button[aria-checked=true]{border-color:#fff}
#layouts button{flex:1;padding:4px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:inherit;cursor:pointer;font-size:11px}
#layouts button[aria-checked=true],#presenter[aria-pressed=true]{background:var(--ink);color:var(--violet);border-color:var(--ink)}
#slides{display:flex;gap:8px;align-items:center;justify-content:space-between}
#slides button{width:32px;padding:4px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:inherit;cursor:pointer}
.sub{display:grid;gap:6px}
.field,.range{display:grid;gap:4px}
input[type=text],select{padding:5px 6px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:inherit;font:inherit}
select option{color:#111}
.file{display:grid;grid-template-columns:1fr auto;gap:4px;align-items:center}
.file span{grid-column:1/3;color:var(--dim);font-size:11px}
.file input{min-width:0;font-size:11px}
.file button{padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:inherit;cursor:pointer;font-size:11px}
.pickrow{display:flex;gap:8px;align-items:center}
.pickrow select{flex:1;min-width:0}
#cloak-swatch{width:22px;height:22px;border-radius:50%;border:2px solid #fff;flex:none}
`;

type Props=Record<string,string|number|boolean>;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,props:Props={},...kids:(Node|string)[])=>{
 const e=document.createElement(tag);
 for(const [k,v] of Object.entries(props))k==='cls'?e.className=String(v):k in e?((e as any)[k]=v):e.setAttribute(k,String(v));
 e.append(...kids);return e;
};
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
interface Saved {x?:number;y?:number;collapsed?:boolean}

/** The floating panel that replaces the popup. Returns the function that shows or hides it. */
export function mountPanel(){
 const ids:Record<string,HTMLElement>={},$=<T extends HTMLElement>(id:string)=>ids[id] as T;
 const reg=<T extends HTMLElement>(e:T)=>{if(e.id)ids[e.id]=e;return e;};
 const host=el('div',{});host.dataset.smInkPanel='1';
 const root=host.attachShadow({mode:'open'});
 try{const sheet=new CSSStyleSheet();sheet.replaceSync(CSS);root.adoptedStyleSheets=[sheet];}catch{}
 const checks:[HTMLInputElement,keyof InkConfig][]=[];
 const check=(id:string,key:keyof InkConfig,text:string)=>{const i=reg(el('input',{id,type:'checkbox'}));i.onchange=()=>save({[key]:i.checked} as Partial<InkConfig>);checks.push([i,key]);return reg(el('label',{id:id+'-row'},i,text));};
 const act=(id:string,text:string,click:()=>void,title='')=>{const b=reg(el('button',{id,type:'button',cls:'act',...(title?{title}:{})},text));b.onclick=click;return b;};
 const p=(id:string,cls='note')=>reg(el('p',{id,cls,'aria-live':'polite'}));
 const range=(id:string,text:string,min:number,max:number,on:(v:number)=>void)=>{const i=reg(el('input',{id,type:'range',min,max,step:5}));i.oninput=()=>on(Number(i.value)/100);return el('label',{cls:'range'},text,i);};
 const fileRow=(kind:'image'|'audio',text:string)=>{
  const i=reg(el('input',{id:'visor-'+kind,type:'file',accept:kind+'/*'}));i.onchange=()=>void pick(kind,i.files?.[0]);
  const c=reg(el('button',{id:`visor-${kind}-clear`,type:'button'},'Clear'));c.onclick=()=>void clearAsset(kind);
  return el('div',{cls:'file'},el('span',{},text),i,c);
 };

 const camera=reg(el('p',{id:'camera-note',cls:'camera',role:'status',hidden:true},'Turn your camera off and on to start the effects.'));
 const leave=check('teleport-leave','teleportLeave','Leave the call 1.5 s after teleporting out');
 const phrase=reg(el('input',{id:'visor-phrase',type:'text',maxLength:60,placeholder:'My team'}));phrase.oninput=()=>save({visorPhrase:phrase.value.slice(0,60)});
 const visorRow=reg(el('div',{id:'visor-row',cls:'sub'},
  el('label',{cls:'field'},'Phrase',phrase),check('visor-sound','visorSound','Sound'),fileRow('image','Scene picture'),fileRow('audio','Your line (audio)'),
  act('visor-toggle','Toggle visor now (Alt+Shift+V)',()=>save({visorToggle:Date.now()}),'Alt+Shift+V'),
  check('visor-debug','visorDebug','Show gesture debug'),
  el('p',{cls:'note'},'Keep the hand still beside your head for about a second. A ring fills round it. Two fingers together work too.'),
  p('visor-note')));
 $('visor-note').textContent=`Pictures and clips up to ${MARK_ASSET_MAX/1048576} MB stay on this device.`;
 const colour=reg(el('select',{id:'cloak-colour'}));
 for(const c of CLOAK_CHOICES){const o=el('option',{value:c,id:c==='custom'?'cloak-custom':''},CLOAK_LABELS[c]);reg(o);colour.append(o);}
 colour.onchange=()=>save({cloakColour:colour.value as CloakColour});
 const swatch=reg(el('span',{id:'cloak-swatch',hidden:true}));
 const cloakRow=reg(el('div',{id:'cloak-row',cls:'sub'},
  el('label',{cls:'field'},'Cloth colour',el('span',{cls:'pickrow'},colour,swatch)),
  range('cloak-sens','Sensitivity',0,100,v=>save({cloakSensitivity:v})),
  act('cloak-capture','Capture empty room',()=>save({cloakCapture:Date.now()}),'Alt+Shift+C'),
  act('cloak-pick','Pick cloth colour',()=>save({cloakPick:Date.now()})),
  p('cloak-note'),p('pick-note'),
  el('p',{cls:'note'},'Use a plain, strongly coloured, matte cloth. Capture the room with you out of view.')));
 const swatches=reg(el('div',{id:'swatches',role:'radiogroup','aria-label':'Colour'}));
 for(const c of COLOURS){const b=el('button',{type:'button',role:'radio','aria-label':c});b.dataset.colour=c;b.style.background=c;b.onclick=()=>save({colour:c});swatches.append(b);}
 const PREVIEW={off:'#2b2e36',slides:'linear-gradient(135deg,#0b1020,#26355f)',blur:'linear-gradient(135deg,#5b6b7a,#9db0bf)',screen:'linear-gradient(135deg,#1d3b2f,#2f6e55)'},SHORT={off:'Off',slides:'Slides',blur:'Blur',screen:'Screen'};
 const backgrounds=reg(el('div',{id:'backgrounds',role:'radiogroup','aria-label':'Background'}));
 for(const bg of BACKGROUNDS){const b=el('button',{type:'button',role:'radio',title:BACKGROUND_LABELS[bg],'aria-label':BACKGROUND_LABELS[bg]},SHORT[bg]);b.dataset.background=bg;b.style.background=PREVIEW[bg];b.onclick=()=>save({background:bg});backgrounds.append(b);}
 const layouts=reg(el('div',{id:'layouts',role:'radiogroup','aria-label':'Where you sit'}));
 for(const l of LAYOUTS){const b=el('button',{type:'button',role:'radio'},LAYOUT_LABELS[l]);b.dataset.layout=l;b.onclick=()=>save({layout:l});layouts.append(b);}
 const presenter=act('presenter','You: In',()=>save({presenter:store.config.presenter==='in'?'out':'in'}));
 const layoutRow=reg(el('div',{id:'layout-row',cls:'sub'},layouts,presenter,
  range('volume','Video volume',0,100,v=>save({videoVolume:v})),
  check('duck','duck',"Lower video when I'm in"),check('hear','hear','Hear video here'),check('palm','palm','Open palm for 1 s pops in or out'),
  el('p',{cls:'note'},'Pick a tab or video file from the bar at the top of the call tab. Alt+Shift+P pops you in or out. Use headphones if you hear the video here.')));
 const prev=el('button',{type:'button','aria-label':'Previous slide'},'<'),next=el('button',{type:'button','aria-label':'Next slide'},'>');
 const step=(d:number)=>save({slide:(store.config.slide+d+SLIDE_COUNT)%SLIDE_COUNT});prev.onclick=()=>step(-1);next.onclick=()=>step(1);
 const sections=new Map<ModuleName,HTMLElement>();
 function section(m:ModuleName,...kids:(Node|string)[]){
  const off=reg(el('button',{id:'off-'+m,type:'button',cls:'mini',title:'Turn '+MODULE_INFO[m].title+' off'},'Turn off'));off.onclick=()=>save(moduleSwitch(m,false));
  const e=reg(el('div',{id:'sec-'+m,cls:'sec'},el('div',{cls:'sec-h'},el('b',{},MODULE_INFO[m].title),off),...kids));sections.set(m,e);return e;
 }
 const body=el('div',{cls:'body'},camera,
  reg(el('p',{id:'none',cls:'note'},'No effects are on. Your camera goes out as it is.')),
  section('ink',check('keep','keep','Keep ink'),check('guide','guide','Show gesture guide'),swatches,act('clear','Clear',()=>save({clearAt:Date.now()})),el('p',{cls:'note'},"Turn off your call app's own background effects, or they hide the ink.")),
  section('teleport',leave),
  section('visor',visorRow),
  section('cloak',cloakRow),
  section('swap',el('p',{cls:'note'},'Hold a phone up to the camera and it is drawn as an apple.')),
  section('background',backgrounds,layoutRow,reg(el('div',{id:'slides'},prev,reg(el('span',{id:'slide'},'')),next))),
  reg(el('div',{id:'mirror-row'},check('lightboard','lightboard','Text reads right for others'))),
  p('light-note','note warn'),p('fx-note','note warn'),p('status',''),
  reg(el('div',{id:'add',cls:'add'},el('h2',{},'Add effects'),...MODULES.map(m=>{const b=reg(el('button',{id:'add-'+m,type:'button'},el('span',{},MODULE_INFO[m].title),el('small',{},MODULE_INFO[m].blurb)));b.onclick=()=>save(moduleSwitch(m,true));return b;}))),
  el('p',{cls:'keep'},'Minimise (-) keeps your effects running. Close turns every effect off and sends your plain camera.')
 );
 $('status').textContent='Waiting for camera';
 const fold=reg(el('button',{id:'fold',type:'button'},'-')),close=reg(el('button',{id:'close',type:'button','aria-label':'Close and turn all effects off',title:'Close and turn all effects off'},'Close'));
 const live=reg(el('span',{id:'live',cls:'live'})),headline=reg(el('span',{id:'headline'},''));
 const header=el('header',{},el('h1',{},live,'Spatial Mirror Ink ',headline),fold,close);
 const card=el('div',{cls:'card',role:'region','aria-label':'Spatial Mirror Ink'},header,body);
 root.append(card);

 const note=(text:string)=>{$('visor-note').textContent=text;};
 async function pick(kind:'image'|'audio',file:File|undefined){
  if(!file)return;
  if(!file.type.startsWith(kind+'/')){note(`That is not ${kind==='image'?'an image':'an audio file'}.`);return;}
  if(file.size>MARK_ASSET_MAX){note(`Too big: ${MARK_ASSET_MAX/1048576} MB at most.`);return;}
  const url=await new Promise<string>((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=()=>no(r.error);r.readAsDataURL(file);}).catch(()=>'');
  if(!url){note('Could not read that file.');return;}
  if(saveAssets({...store.assets,[kind]:url}))note(`${kind==='image'?'Picture':'Audio'} saved on this device.`);
  else{note(`That ${kind==='image'?'picture':'clip'} could not be saved.`);$<HTMLInputElement>('visor-'+kind).value='';}
 }
 function clearAsset(kind:'image'|'audio'){const a={...store.assets};delete a[kind];saveAssets(a);$<HTMLInputElement>('visor-'+kind).value='';note('Cleared.');}

 function render(){
  const c=store.config;
  for(const [i,k] of checks)i.checked=Boolean(c[k]);
  const onNames=MODULES.filter(m=>moduleOn(c,m));
  for(const m of MODULES){const on=moduleOn(c,m);sections.get(m)!.hidden=!on;$('add-'+m).hidden=on;}
  $('add').hidden=onNames.length===MODULES.length;$('none').hidden=onNames.length>0;$('mirror-row').hidden=onNames.length===0;
  live.classList.toggle('on',onNames.length>0);headline.textContent=onNames.length?`${onNames.length} on`:'';
  $('fx-note').textContent=store.status.fxFailed?.length?'Could not load: '+store.status.fxFailed.join(', ')+'. Reload the page and click the bookmark again.':'';$('fx-note').hidden=!$('fx-note').textContent;
  $('slide').textContent=`Slide ${c.slide+1} of ${SLIDE_COUNT}`;
  for(const b of backgrounds.children)b.setAttribute('aria-checked',String((b as HTMLElement).dataset.background===c.background));
  for(const b of layouts.children)b.setAttribute('aria-checked',String((b as HTMLElement).dataset.layout===c.layout));
  layoutRow.hidden=c.background!=='screen';
  presenter.textContent=`You: ${c.presenter==='in'?'In':'Out'}`;presenter.setAttribute('aria-pressed',String(c.presenter==='in'));
  $<HTMLInputElement>('volume').value=String(Math.round(c.videoVolume*100));
  if(root.activeElement!==phrase)phrase.value=c.visorPhrase;
  colour.value=c.cloakColour;$<HTMLOptionElement>('cloak-custom').disabled=!c.cloakCustom;
  const cu=c.cloakCustom;swatch.hidden=!cu;if(cu)swatch.style.background=hsvCss(cu.centre,Math.min(1,cu.sat+.3),.75);
  $<HTMLInputElement>('cloak-sens').value=String(Math.round(c.cloakSensitivity*100));
  for(const b of swatches.children)b.setAttribute('aria-checked',String((b as HTMLElement).dataset.colour===c.colour));
  const s=store.status,light=s.light&&s.light!=='ok'?LIGHT_TEXT[s.light]:'';
  $('status').textContent=!onNames.length?'Plain camera':c.ink||c.teleport||c.visor||s.tracker!=='ready'?statusText(s,true):'Running';
  $('cloak-note').textContent=cloakStatusText(s.cloak);$('pick-note').textContent=pickNote(s.pick);
  $('light-note').textContent=light;$('light-note').hidden=!light;
  $('cloak-capture').textContent=s.cloak==='ready'?'Recapture':'Capture empty room';
  watchCamera();
 }
 const watchCamera=()=>{camera.hidden=store.status.tracker!=='idle'||!cameraAlreadyOn();};

 const saved:Saved=recall<Saved>('panel')??{};
 let x=saved.x,y=saved.y,collapsed=saved.collapsed===true;
 function place(){
  card.classList.toggle('is-collapsed',collapsed);fold.textContent=collapsed?'+':'-';fold.setAttribute('aria-label',collapsed?'Expand panel':'Collapse panel');fold.title=collapsed?'Expand panel':'Collapse panel';fold.setAttribute('aria-expanded',String(!collapsed));
  const r=card.getBoundingClientRect();
  if(x!==undefined&&y!==undefined){x=clamp(x,0,Math.max(0,innerWidth-r.width));y=clamp(y,0,Math.max(0,innerHeight-header.offsetHeight));host.style.left=x+'px';host.style.top=y+'px';host.style.right='auto';}
  const top=y??host.getBoundingClientRect().top;body.style.maxHeight=Math.max(120,innerHeight-top-header.offsetHeight-16)+'px';
 }
 const remember=()=>keep('panel',{x,y,collapsed});
 fold.onclick=()=>{collapsed=!collapsed;place();remember();};
 close.onclick=()=>closePanel();
 let drag:{dx:number;dy:number}|null=null;
 header.onpointerdown=e=>{if((e.target as HTMLElement).closest('button'))return;const r=host.getBoundingClientRect();drag={dx:e.clientX-r.left,dy:e.clientY-r.top};header.setPointerCapture(e.pointerId);};
 header.onpointermove=e=>{if(!drag)return;x=e.clientX-drag.dx;y=e.clientY-drag.dy;place();};
 header.onpointerup=header.onpointercancel=()=>{if(drag){drag=null;remember();}};
 for(const type of ['keydown','keyup','keypress'])card.addEventListener(type,e=>e.stopPropagation());

 const mount=()=>{if(open&&!host.isConnected)(document.body??document.documentElement).appendChild(host);};
 let open=false,mountTimer=0,cameraTimer=0;
 const onResize=()=>place();
 /** Shows the panel and lets the effects run again. */
 function openPanel(){
  open=true;resume();
  if(document.body)mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
  mountTimer=window.setInterval(mount,2000);cameraTimer=window.setInterval(watchCamera,500);
  addEventListener('resize',onResize);store.listeners.add(render);render();place();
 }
 /** Takes the panel away and switches every effect off; the camera goes back to plain. Nothing saved is changed. */
 function closePanel(){
  open=false;suspend();
  clearInterval(mountTimer);clearInterval(cameraTimer);removeEventListener('resize',onResize);store.listeners.delete(render);host.remove();
 }
 openPanel();
 return ()=>{if(!open)openPanel();else if(collapsed){collapsed=false;place();remember();}};
}
