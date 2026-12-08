import type {ColourRange} from '../extension/cloak-math';
import {fx,type FxName} from '../extension/fx';
import {ASSET_KEY,CUSTOM_KEY,DEFAULT_CONFIG,IDLE_STATUS,NS,type InkConfig,type InkStatus,type VisorAssets} from '../extension/protocol';

declare const __markHost:string;
const P='sm-ink:';
export const MARK_ASSET_MAX=1024*1024;
const load=<T>(key:string):T|undefined=>{try{const v=localStorage.getItem(P+key);return v?JSON.parse(v):undefined;}catch{return undefined;}};
export const keep=(key:string,value:unknown)=>{try{localStorage.setItem(P+key,JSON.stringify(value));return true;}catch{return false;}};
export const recall=load;

const saved=load<ColourRange>(CUSTOM_KEY);
const first={...DEFAULT_CONFIG,ink:false,...load<Partial<InkConfig>>('config'),teleportLeave:false};
export const store={
 config:(saved&&!first.cloakCustom?{...first,cloakCustom:saved}:first) as InkConfig,
 status:IDLE_STATUS as InkStatus,
 assets:{...load<VisorAssets>(ASSET_KEY)} as VisorAssets,
 listeners:new Set<()=>void>(),
};
const emit=()=>{for(const f of store.listeners)f();};
const push=()=>window.postMessage({ns:NS,t:'config',config:store.config},location.origin);
const pushAssets=()=>window.postMessage({ns:NS,t:'assets',image:store.assets.image,audio:store.assets.audio},location.origin);
const setConfig=(patch:Partial<InkConfig>)=>{store.config={...store.config,...patch};keep('config',store.config);push();emit();};
export const save=setConfig;
export function saveAssets(next:VisorAssets){
 const ok=keep(ASSET_KEY,next);
 if(ok){store.assets=next;pushAssets();emit();}
 return ok;
}
/** A live camera track in a page video that this script did not make: the camera was started before the bookmark ran. */
export const cameraAlreadyOn=()=>[...document.querySelectorAll('video')].some(v=>v.srcObject instanceof MediaStream&&v.srcObject.getVideoTracks().some(t=>t.readyState==='live'));

function ensureTracker(){
 if(!document.querySelector('iframe[data-sm-ink]')){
  const frame=document.createElement('iframe');frame.dataset.smInk='1';frame.src=`${__markHost}/mark/tracker.html`;frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
  Object.assign(frame.style,{position:'fixed',width:'1px',height:'1px',left:'0',top:'0',border:'0',opacity:'0',pointerEvents:'none'});
  (document.body??document.documentElement).appendChild(frame);
 }
 window.postMessage({ns:NS,t:'tracker-added'},location.origin);
}
function dropTracker(){document.querySelector('iframe[data-sm-ink]')?.remove();}
let policy:{createScript:(s:string)=>string}|null|undefined;
const modules=new Map<string,Promise<void>>();
/** One effect's code, fetched and run the way the bookmark runs the page script. */
function loadModule(name:FxName){
 let job=modules.get(name);
 if(!job){
  job=(async()=>{
   const text=await(await fetch(`${__markHost}/mark/fx-${name}.js`,{cache:'no-cache'})).text();
   if(policy===undefined){const tt=(window as any).trustedTypes;policy=tt?tt.createPolicy('smfx'+Date.now().toString(36)+Math.random().toString(36).slice(2),{createScript:(x:string)=>x}):null;}
   const run=(0,eval)((policy?policy.createScript(text):text) as string) as (register:(m:any)=>void)=>void;
   run(m=>{(fx as Record<string,unknown>)[name]=m;});
  })();
  modules.set(name,job);
 }
 return job;
}
export const suspend=()=>{dropTracker();window.postMessage({ns:NS,t:'suspend'},location.origin);};
export const resume=()=>window.postMessage({ns:NS,t:'resume'},location.origin);
window.addEventListener('message',e=>{
 if(e.source!==window||e.data?.ns!==NS)return;
 if(e.data.t==='need-module'){const name=e.data.name as FxName;loadModule(name).then(()=>window.postMessage({ns:NS,t:'module',name},location.origin),error=>{modules.delete(name);console.error('Spatial Mirror Ink',name,error);window.postMessage({ns:NS,t:'module',name,failed:true},location.origin);});}
 else if(e.data.t==='drop-tracker')dropTracker();
 else if(e.data.t==='need-config'){push();if(store.assets.image||store.assets.audio)pushAssets();}
 else if(e.data.t==='need-tracker')ensureTracker();
 else if(e.data.t==='status'){store.status=e.data.status;emit();}
 else if(e.data.t==='patch')setConfig(e.data.patch);
 else if(e.data.t==='cloak-picked'){keep(CUSTOM_KEY,e.data.range);setConfig({cloakColour:'custom',cloakCustom:e.data.range});}
});
