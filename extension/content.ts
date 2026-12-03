import {ASSET_KEY,CUSTOM_KEY,DEFAULT_CONFIG,IDLE_STATUS,NS,type InkConfig,type InkStatus,type VisorAssets} from './protocol';

let config:InkConfig=DEFAULT_CONFIG,status:InkStatus=IDLE_STATUS;
let assets:VisorAssets={};
const push=()=>window.postMessage({ns:NS,t:'config',config},location.origin);
const pushAssets=()=>window.postMessage({ns:NS,t:'assets',image:assets.image,audio:assets.audio},location.origin);
function ensureTracker(){
 if(!document.querySelector('iframe[data-sm-ink]')){
  const frame=document.createElement('iframe');frame.dataset.smInk='1';frame.src=chrome.runtime.getURL('tracker.html');frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
  Object.assign(frame.style,{position:'fixed',width:'1px',height:'1px',left:'0',top:'0',border:'0',opacity:'0',pointerEvents:'none'});
  (document.body??document.documentElement).appendChild(frame);
 }
 window.postMessage({ns:NS,t:'tracker-added'},location.origin);
}
window.addEventListener('message',e=>{
 if(e.source!==window||e.data?.ns!==NS)return;
 if(e.data.t==='need-config'){push();if(assets.image||assets.audio)pushAssets();}else if(e.data.t==='need-tracker')ensureTracker();else if(e.data.t==='status')status=e.data.status;
 else if(e.data.t==='patch'){config={...config,...e.data.patch};chrome.storage.session.set({config}).catch(()=>{});}
 else if(e.data.t==='cloak-picked'){
  config={...config,cloakColour:'custom',cloakCustom:e.data.range};
  chrome.storage.local.set({[CUSTOM_KEY]:e.data.range}).catch(()=>{});chrome.storage.session.set({config}).catch(()=>{});
 }
});
chrome.runtime.onMessage.addListener((m,_s,reply)=>{if(m?.type==='status')reply({status,ink:config.ink});});
(async()=>{
 try{await chrome.runtime.sendMessage({type:'access'});}catch{}
 try{config={...DEFAULT_CONFIG,...(await chrome.storage.session.get('config')).config};}catch{}
 try{const saved=(await chrome.storage.local.get(CUSTOM_KEY))[CUSTOM_KEY];if(saved&&!config.cloakCustom)config={...config,cloakCustom:saved};}catch{}
 try{assets={...(await chrome.storage.local.get(ASSET_KEY))[ASSET_KEY]};}catch{}
 push();pushAssets();
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='session'&&changes.config){config={...DEFAULT_CONFIG,...changes.config.newValue};push();}
  if(area==='local'&&changes[ASSET_KEY]){assets={...changes[ASSET_KEY].newValue};pushAssets();}
 });
})();
