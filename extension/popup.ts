import {ASSET_KEY,ASSET_MAX,CUSTOM_KEY,type VisorAssets,BACKGROUNDS,BACKGROUND_LABELS,LAYOUTS,LAYOUT_LABELS,COLOURS,SLIDE_COUNT,DEFAULT_CONFIG,IDLE_STATUS,statusText,type InkConfig,type InkStatus} from './protocol';
import {CLOAK_CHOICES,CLOAK_LABELS,LIGHT_TEXT,cloakStatusText,hsvCss,pickNote,type CloakColour} from './cloak-math';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
let config:InkConfig=DEFAULT_CONFIG;
const save=(patch:Partial<InkConfig>)=>{config={...config,...patch};render();return chrome.storage.session.set({config});};
function render(){
 $<HTMLInputElement>('ink').checked=config.ink;$<HTMLInputElement>('keep').checked=config.keep;$<HTMLInputElement>('lightboard').checked=config.lightboard;$<HTMLInputElement>('guide').checked=config.guide;$('slide').textContent=`Slide ${config.slide+1} of ${SLIDE_COUNT}`;
 for(const b of $('backgrounds').children)b.setAttribute('aria-checked',String((b as HTMLElement).dataset.background===config.background));
 for(const b of $('layouts').children)b.setAttribute('aria-checked',String((b as HTMLElement).dataset.layout===config.layout));
 $('layout-row').hidden=config.background!=='screen';
 $('presenter').textContent=`You: ${config.presenter==='in'?'In':'Out'}`;$('presenter').setAttribute('aria-pressed',String(config.presenter==='in'));
 $<HTMLInputElement>('volume').value=String(Math.round(config.videoVolume*100));$<HTMLInputElement>('duck').checked=config.duck;$<HTMLInputElement>('hear').checked=config.hear;$<HTMLInputElement>('palm').checked=config.palm;$<HTMLInputElement>('teleport').checked=config.teleport;$<HTMLInputElement>('teleport-leave').checked=config.teleportLeave;$('leave-row').hidden=!config.teleport;
 $<HTMLInputElement>('visor').checked=config.visor;$<HTMLInputElement>('visor-debug').checked=config.visorDebug;$<HTMLInputElement>('visor-sound').checked=config.visorSound;$('visor-row').hidden=!config.visor;
 if(document.activeElement!==$('visor-phrase'))$<HTMLInputElement>('visor-phrase').value=config.visorPhrase;
 $<HTMLInputElement>('cloak').checked=config.cloak;$('cloak-row').hidden=!config.cloak;$<HTMLSelectElement>('cloak-colour').value=config.cloakColour;$<HTMLOptionElement>('cloak-custom').disabled=!config.cloakCustom;const sw=$('cloak-swatch'),cu=config.cloakCustom;sw.hidden=!cu;if(cu)sw.style.background=hsvCss(cu.centre,Math.min(1,cu.sat+.3),.75);$<HTMLInputElement>('cloak-sens').value=String(Math.round(config.cloakSensitivity*100));
 for(const b of $('swatches').children)b.setAttribute('aria-checked',String((b as HTMLElement).dataset.colour===config.colour));
}
for(const c of CLOAK_CHOICES){const o=document.createElement('option');o.value=c;if(c==='custom')o.id='cloak-custom';o.textContent=CLOAK_LABELS[c];$('cloak-colour').appendChild(o);}
$<HTMLInputElement>('cloak').onchange=e=>save({cloak:(e.target as HTMLInputElement).checked});
$<HTMLSelectElement>('cloak-colour').onchange=e=>save({cloakColour:(e.target as HTMLSelectElement).value as CloakColour});
$<HTMLInputElement>('cloak-sens').oninput=e=>save({cloakSensitivity:Number((e.target as HTMLInputElement).value)/100});
$('cloak-capture').onclick=()=>void save({cloakCapture:Date.now()});
$('cloak-pick').onclick=()=>void save({cloakPick:Date.now()});
for(const colour of COLOURS){
 const b=document.createElement('button');b.type='button';b.dataset.colour=colour;b.style.background=colour;b.setAttribute('role','radio');b.setAttribute('aria-label',colour);
 b.onclick=()=>save({colour});$('swatches').appendChild(b);
}
const PREVIEW={off:'#2b2e36',slides:'linear-gradient(135deg,#0b1020,#26355f)',blur:'linear-gradient(135deg,#5b6b7a,#9db0bf)',screen:'linear-gradient(135deg,#1d3b2f,#2f6e55)'};
const SHORT={off:'Off',slides:'Slides',blur:'Blur',screen:'Screen'};
for(const bg of BACKGROUNDS){
 const b=document.createElement('button');b.type='button';b.dataset.background=bg;b.style.background=PREVIEW[bg];b.title=BACKGROUND_LABELS[bg];b.textContent=SHORT[bg];
 b.setAttribute('role','radio');b.setAttribute('aria-label',BACKGROUND_LABELS[bg]);b.onclick=()=>save({background:bg});$('backgrounds').appendChild(b);
}
for(const layout of LAYOUTS){
 const b=document.createElement('button');b.type='button';b.dataset.layout=layout;b.textContent=LAYOUT_LABELS[layout];b.setAttribute('role','radio');
 b.onclick=()=>save({layout});$('layouts').appendChild(b);
}
$<HTMLInputElement>('ink').onchange=e=>save({ink:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('keep').onchange=e=>save({keep:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('lightboard').onchange=e=>save({lightboard:(e.target as HTMLInputElement).checked});
$('presenter').onclick=()=>save({presenter:config.presenter==='in'?'out':'in'});
$<HTMLInputElement>('volume').oninput=e=>save({videoVolume:Number((e.target as HTMLInputElement).value)/100});
$<HTMLInputElement>('duck').onchange=e=>save({duck:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('hear').onchange=e=>save({hear:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('palm').onchange=e=>save({palm:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('teleport').onchange=e=>save({teleport:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('teleport-leave').onchange=e=>save({teleportLeave:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('visor').onchange=e=>save({visor:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('visor-sound').onchange=e=>save({visorSound:(e.target as HTMLInputElement).checked});
$<HTMLInputElement>('visor-debug').onchange=e=>save({visorDebug:(e.target as HTMLInputElement).checked});
$('visor-toggle').onclick=()=>void save({visorToggle:Date.now()});
$<HTMLInputElement>('visor-phrase').oninput=e=>save({visorPhrase:(e.target as HTMLInputElement).value.slice(0,60)});
const readAssets=async():Promise<VisorAssets>=>({...(await chrome.storage.local.get(ASSET_KEY))[ASSET_KEY]});
const note=(text:string)=>{$('visor-note').textContent=text;};
async function pick(kind:'image'|'audio',file:File|undefined){
 if(!file)return;
 if(!file.type.startsWith(kind+'/')){note(`That is not ${kind==='image'?'an image':'an audio file'}.`);return;}
 if(file.size>ASSET_MAX){note('Too big: 3 MB at most.');return;}
 const url=await new Promise<string>((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=()=>no(r.error);r.readAsDataURL(file);}).catch(()=>'');
 if(!url){note('Could not read that file.');return;}
 try{await chrome.storage.local.set({[ASSET_KEY]:{...await readAssets(),[kind]:url}});note(`${kind==='image'?'Picture':'Audio'} saved on this device.`);}
 catch{note(`That ${kind==='image'?'picture':'clip'} could not be saved.`);$<HTMLInputElement>('visor-'+kind).value='';}
}
async function clearAsset(kind:'image'|'audio'){const a=await readAssets();delete a[kind];await chrome.storage.local.set({[ASSET_KEY]:a});$<HTMLInputElement>('visor-'+kind).value='';note('Cleared.');}
$<HTMLInputElement>('visor-image').onchange=e=>void pick('image',(e.target as HTMLInputElement).files?.[0]);
$<HTMLInputElement>('visor-audio').onchange=e=>void pick('audio',(e.target as HTMLInputElement).files?.[0]);
$('visor-image-clear').onclick=()=>void clearAsset('image');$('visor-audio-clear').onclick=()=>void clearAsset('audio');
$<HTMLInputElement>('guide').onchange=e=>save({guide:(e.target as HTMLInputElement).checked});
const step=(d:number)=>save({slide:(config.slide+d+SLIDE_COUNT)%SLIDE_COUNT});
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('clear').onclick=()=>save({clearAt:Date.now()});
async function poll(){
 let text='Open a call tab',cloak:InkStatus['cloak'],pick:InkStatus['pick'],light:InkStatus['light'];
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const reply:{status:InkStatus;ink:boolean}|undefined=tab?.id===undefined?undefined:await chrome.tabs.sendMessage(tab.id,{type:'status'});
  if(reply){text=statusText(reply.status??IDLE_STATUS,config.ink);cloak=reply.status?.cloak;pick=reply.status?.pick;light=reply.status?.light;}
 }catch{}
 $('status').textContent=text;
 $('cloak-note').textContent=cloakStatusText(cloak);$('pick-note').textContent=pickNote(pick);
 const lt=light&&light!=='ok'?LIGHT_TEXT[light]:'';$('light-note').textContent=lt;$('light-note').hidden=!lt;$('cloak-capture').textContent=cloak==='ready'?'Recapture':'Capture empty room';
}
const withSaved=async(c:InkConfig):Promise<InkConfig>=>{try{const saved=(await chrome.storage.local.get(CUSTOM_KEY))[CUSTOM_KEY];return saved&&!c.cloakCustom?{...c,cloakCustom:saved}:c;}catch{return c;}};
chrome.storage.session.get('config').then(async s=>{config=await withSaved({...DEFAULT_CONFIG,...s.config});render();});
chrome.storage.onChanged.addListener(async(c,area)=>{if(area==='session'&&c.config){config=await withSaved({...DEFAULT_CONFIG,...c.config.newValue});render();}});
poll();setInterval(poll,500);
