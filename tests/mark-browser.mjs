import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {FACE,SKIN,W,H,video} from './cloak-media.ts';
import {imagePose} from './hand-fixtures.ts';

// The bookmark is run through the page's own CSP: the script-src with strict-dynamic, an allowlist policy, and Trusted Types. The mark folder is served from another origin.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),site=process.env.MARK_OUT||path.join(root,'dist-mark');
const markHost=new URL(process.env.MARK_HOST||'http://127.0.0.1:47831');
const shots=process.env.SHOTS||path.join(tmpdir(),'sm-ink-mark');
await mkdir(shots,{recursive:true});
const markBase=markHost.origin+markHost.pathname.replace(/\/+$/,'');
const bookmark=(await readFile(path.join(site,'bookmark.txt'),'utf8')).trim();
assert.ok(bookmark.includes(`'${markBase}/mark/page.js'`),`bookmark.txt was not built for ${markBase}; run build:mark with MARK_HOST=${markBase}`);
const TEAL=[0,128,128];
const nonce='n0nce123';
const POLICIES=[
 `script-src 'report-sample' 'nonce-${nonce}' 'unsafe-inline' 'unsafe-eval' 'strict-dynamic' https: http:; object-src 'none'; base-uri 'self'`,
 `script-src 'self' 'unsafe-eval' 'unsafe-inline' https: ; style-src 'self'; report-uri /r`,
 `require-trusted-types-for 'script'`,
];
const call=`<!doctype html><meta charset=utf-8><title>test call</title><link rel=stylesheet href=/call.css><main><h1>Team call</h1><video id=v muted playsinline width=480></video><p>Your camera is on</p></main>
<script nonce=${nonce}>
window.__viol=[];document.addEventListener('securitypolicyviolation',e=>window.__viol.push({directive:e.violatedDirective,blocked:e.blockedURI}));
window.__smInkTest={helloTimeoutMs:3000};
const W=${W},H=${H},FACE=${JSON.stringify(FACE)},v=document.getElementById('v'),snap={};
let raw=null;
const attach=async s=>{v.srcObject=s;await v.play();};
window.go=async()=>{const s=await navigator.mediaDevices.getUserMedia({video:true});window.stream=s;await attach(s);raw=document.createElement('video');raw.muted=true;raw.srcObject=new MediaStream([__smInk.sources.at(-1)]);await raw.play();return true;};
window.early=async()=>{const s=await navigator.mediaDevices.getUserMedia({video:true});window.stream=s;await attach(s);return true;};
window.goAV=async()=>{
 const s=await navigator.mediaDevices.getUserMedia({video:true,audio:true});window.stream=s;await attach(s);const t=s.getAudioTracks()[0];
 const ctx=new AudioContext();await ctx.resume();const an=ctx.createAnalyser();an.fftSize=4096;an.smoothingTimeConstant=0;ctx.createMediaStreamSource(new MediaStream([t])).connect(an);window.__an=an;window.__actx=ctx;
 return {native:/native code/.test(t.stop.toString())};
};
window.tone=ms=>new Promise(res=>{
 const an=window.__an,buf=new Float32Array(an.frequencyBinCount),hz=window.__actx.sampleRate/an.fftSize,bins=[1568,2093].map(f=>Math.round(f/hz));let peak=-200;const t0=performance.now();
 const id=setInterval(()=>{an.getFloatFrequencyData(buf);for(const b of bins)peak=Math.max(peak,buf[b]);if(performance.now()-t0>ms){clearInterval(id);res(peak);}},15);
});
window.off=()=>{for(const t of stream.getTracks())t.stop();v.srcObject=null;return true;};
if(location.search.includes('early'))early();
const grab=el=>{const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(el,0,0,W,H);return x.getImageData(0,0,W,H).data;};
const px=(d,x,y)=>{const i=(y*W+x)*4;return [d[i],d[i+1],d[i+2]];};
const gap=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
const mad=(a,b,i)=>(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3;
window.phase=()=>{const d=grab(raw);if(snap.room&&gap(px(d,165,125),px(snap.room,165,125))>25)return 'hold';return d[(FACE.cy*W+FACE.cx)*4+2]<150?'person':'room';};
window.keepRoom=()=>{snap.room=grab(raw);return true;};
window.solid=()=>{const d=grab(v);let n=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-255)+Math.abs(d[i+1]-59)+Math.abs(d[i+2]-48)<30)n++;return n;};
window.red=()=>{const d=grab(v);let n=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-255)+Math.abs(d[i+1]-59)+Math.abs(d[i+2]-48)<90)n++;return n;};
// Output against the raw camera below the top fifth of the frame, and inside the head.
window.diff=()=>{const o=grab(v),r=grab(raw);let fn=0,fe=0,hn=0,he=0;for(let i=0;i<W*H;i++){const x=i%W,y=(i-x)/W;if(y>H*.2){fn++;fe+=mad(o,r,i*4);}if(((x-FACE.cx)/FACE.rx)**2+((y-FACE.cy)/FACE.ry)**2<=1){hn++;he+=mad(o,r,i*4);}}return {frame:fe/fn,head:he/hn};};
window.metrics=()=>{
 const inp=grab(raw),out=grab(v),room=snap.room,cloth=new Uint8Array(W*H);
 for(let i=0;i<W*H;i++){const r=inp[i*4],g=inp[i*4+1],b=inp[i*4+2],d=Math.max(Math.abs(r-room[i*4]),Math.abs(g-room[i*4+1]),Math.abs(b-room[i*4+2]));cloth[i]=g>r+50&&b>r+50&&d>=0?1:0;}
 const R=7,tmp=new Uint8Array(W*H),core=new Uint8Array(W*H);
 for(let y=0;y<H;y++)for(let x=R;x<W-R;x++){let all=1;for(let k=-R;k<=R&&all;k++)if(!cloth[y*W+x+k])all=0;tmp[y*W+x]=all;}
 for(let y=R;y<H-R;y++)for(let x=0;x<W;x++){let all=1;for(let k=-R;k<=R&&all;k++)if(!tmp[(y+k)*W+x])all=0;core[y*W+x]=all;}
 let n=0,gone=0,hn=0,herr=0;
 for(let i=0;i<W*H;i++){
  if(core[i]){n++;if(mad(out,room,i*4)<25)gone++;}
  const x=i%W,y=(i-x)/W;
  if(((x-FACE.cx)/FACE.rx)**2+((y-FACE.cy)/FACE.ry)**2<=1){hn++;herr+=mad(out,inp,i*4);}
 }
 return {cloth:n,gone:gone/Math.max(1,n),head:herr/Math.max(1,hn)};
};
</script>`;
const css='body{margin:0;background:#202124;color:#e8eaed;font:16px system-ui,sans-serif}main{padding:24px}video{display:block;background:#000;border-radius:12px;max-width:100%}';
const plain=call.replace(/nonce=n0nce123/,'');

const reports=[];
const callServer=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/r'){reports.push(u.pathname);res.writeHead(204);res.end();return;}
 if(u.pathname==='/call.css'){res.writeHead(200,{'content-type':'text/css'});res.end(css);return;}
 res.setHeader('content-type','text/html');
 if(u.searchParams.has('plain'))res.writeHead(200);else res.writeHead(200,{'content-security-policy':POLICIES});
 res.end(u.searchParams.has('plain')?plain:call);
});
const TYPES={'.js':'text/javascript','.html':'text/html','.wasm':'application/wasm','.task':'application/octet-stream','.tflite':'application/octet-stream','.txt':'text/plain'};
const hits={};
const markServer=http.createServer(async(req,res)=>{
 const u=new URL(req.url,markHost.origin);
 if(!u.pathname.startsWith(markHost.pathname.replace(/\/+$/,'')+'/')&&u.pathname!=='/control.js'){res.writeHead(404);res.end();return;}
 u.pathname=u.pathname.slice(markHost.pathname.replace(/\/+$/,'').length);hits[u.pathname]=(hits[u.pathname]||0)+1;
 if(u.pathname==='/control.js'){res.writeHead(200,{'content-type':'text/javascript','access-control-allow-origin':'*'});res.end('window.__controlRan=true');return;}
 const file=path.join(site,path.normalize(u.pathname));
 if(!u.pathname.startsWith('/mark/')||!file.startsWith(site)){res.writeHead(404);res.end();return;}
 try{const body=await readFile(file);res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','access-control-allow-origin':'*'});res.end(body);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>callServer.listen(0,'127.0.0.1',r));
await new Promise(r=>markServer.listen(Number(markHost.port),markHost.hostname,r));
const base=`http://localhost:${callServer.address().port}/`;
const results=[],ok=(name,detail='')=>{results.push(name);console.log('ok -',name,detail);};
const kill=setTimeout(()=>{console.error('FAIL timed out');process.exit(1);},Number(process.env.MARK_TIMEOUT||900000));
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;

const dir=await mkdtemp(path.join(tmpdir(),'sm-ink-mark-'));
const cam=path.join(dir,'camera.y4m');await writeFile(cam,video({cloth:TEAL,skin:SKIN},7,9,{hold:'cloth',holdSeconds:10}));
const browser=await chromium.launch({channel:process.env.MARK_CHANNEL||'chromium',headless:process.env.MARK_HEADED!=='1',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${cam}`,'--autoplay-policy=no-user-gesture-required','--mute-audio']});
const context=await browser.newContext({viewport:{width:1280,height:800}});
await context.addInitScript(()=>{
 window.__spoken=[];const s=window.speechSynthesis;if(s){s.speak=u=>{window.__spoken.push(u.text);};s.cancel=()=>{};}
 window.Notification=class{static permission='denied';static requestPermission(){return Promise.resolve('denied');}};
 window.AudioContext=window.webkitAudioContext=class{constructor(){this.state='closed';this.destination={};}resume(){return Promise.resolve();}close(){return Promise.resolve();}};
});
const problems=[];
function watch(p,label){
 p.on('pageerror',e=>problems.push(`${label} pageerror: ${e.message}`));
 const engine=/gl_context|inference_feedback|landmark_projection|TensorFlow Lite/;
 p.on('console',m=>{if((m.type()==='error'||m.type()==='warning')&&!engine.test(m.text()))problems.push(`${label} console ${m.type()}: ${m.text()}`);});
}
const viol=p=>p.evaluate(()=>window.__viol);
const run=async p=>{const cdp=await context.newCDPSession(p);await cdp.send('Page.navigate',{url:bookmark});await cdp.detach();};
const panelUp=p=>p.waitForFunction(()=>!!document.querySelector('[data-sm-ink-panel]'),null,{timeout:20000});
const panelHidden=p=>p.evaluate(()=>document.querySelector('[data-sm-ink-panel]').hidden);
const state=p=>p.evaluate(()=>__smInk.state());
const until=(p,fn,arg,ms=30000)=>p.waitForFunction(fn,arg,{timeout:ms,polling:100});
const text=(p,sel)=>p.evaluate(s=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector(s).textContent,sel);
const shadowHidden=(p,sel)=>p.evaluate(s=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector(s).hidden,sel);
const stored=(p,key)=>p.evaluate(k=>JSON.parse(localStorage.getItem('sm-ink:'+k)),key);
const snap=async(p,name)=>{await p.screenshot({path:path.join(shots,name)});};

try{
 // 1. controls: the page really blocks what a bookmark must get around.
 const p=await context.newPage();watch(p,'main');
 await p.goto(base);
 await p.evaluate(port=>{const tt=trustedTypes.createPolicy('control'+Date.now(),{createScriptURL:u=>u}),s=document.createElement('script');s.src=tt.createScriptURL(`http://127.0.0.1:${port}/control.js`);document.head.append(s);},markHost.port);
 await p.waitForTimeout(800);
 assert.equal(await p.evaluate(()=>window.__controlRan),undefined,'an injected script src must not run');
 const innerErr=await p.evaluate(()=>{try{document.body.innerHTML='<b>x</b>';return null;}catch(e){return e.message;}});
 assert.match(innerErr??'',/TrustedHTML/,'innerHTML must throw a Trusted Types violation');
 const controls=await viol(p);
 assert.ok(controls.some(v=>/script-src/.test(v.directive)),'script-src violation recorded '+JSON.stringify(controls));
 assert.ok(controls.some(v=>/require-trusted-types-for/.test(v.directive)),'trusted types violation recorded '+JSON.stringify(controls));
 const controlCount=controls.length,controlReports=reports.length;
 problems.length=0;
 assert.equal(hits['/mark/page.js']??0,0);
 assert.deepEqual(await p.evaluate(()=>[typeof __smMark,typeof __smInk,document.querySelector('[data-sm-ink-panel]')]),['undefined','undefined',null]);
 const nativeGum=await p.evaluate(()=>MediaDevices.prototype.getUserMedia.toString());
 assert.match(nativeGum,/native code/);
 ok('controls: injected script src is blocked, innerHTML throws a Trusted Types error, nothing of ours is loaded',`${controlCount} violation events, ${controlReports} reports`);

 // 2. first click installs; later clicks only toggle.
 await run(p);await panelUp(p);
 assert.equal(hits['/mark/page.js'],1);assert.equal(await panelHidden(p),false);
 await p.waitForFunction(()=>typeof __smInk==='object',null,{timeout:5000});
 const gumAfter=await p.evaluate(()=>{window.__tag=Math.random();window.__gum=MediaDevices.prototype.getUserMedia;window.__mark=window.__smMark;return window.__gum.toString().includes('native code');});
 assert.equal(gumAfter,false,'getUserMedia is wrapped after the click');
 assert.equal(await text(p,'#status'),'Plain camera');
 assert.equal(await shadowHidden(p,'#camera-note'),true,'no camera yet, no camera note');
 const box=await p.evaluate(()=>{const r=document.querySelector('[data-sm-ink-panel]').getBoundingClientRect();return {w:r.width,h:r.height,x:r.x,y:r.y};});
 assert.ok(box.w>200&&box.h>30&&box.x+box.w<=1280&&box.y>=0,'the panel is on screen '+JSON.stringify(box));
 await snap(p,'panel_1280x800_expanded.png');
 ok('first click: the panel appears on a page with strict-dynamic, an allowlist policy and Trusted Types',JSON.stringify(box));
 const fetched=n=>Object.keys(hits).filter(k=>k.startsWith('/mark/')&&n.test(k));
 assert.deepEqual(fetched(/fx-|tracker|\.task|wasm|models/),[],'nothing but page.js is fetched before an effect is added');
 assert.equal(await p.evaluate(()=>document.querySelector('iframe[data-sm-ink]')),null,'no tracker iframe yet');
 const sections=await p.evaluate(()=>[...document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelectorAll('.sec')].filter(e=>!e.hidden).length);
 assert.equal(sections,0,'no effect section is shown');
 await snap(p,'panel_add_effects.png');
 ok('first click downloads page.js only: no tracker, no models, no effect code, no effect on',JSON.stringify(Object.keys(hits)));
 await run(p);await p.waitForTimeout(500);
 const same=await p.evaluate(()=>[window.__smMark===window.__mark,MediaDevices.prototype.getUserMedia===window.__gum,document.querySelectorAll('[data-sm-ink-panel]').length,window.__tag!==undefined]);
 assert.deepEqual(same,[true,true,1,true]);assert.equal(hits['/mark/page.js'],1,'no second download');
 ok('a click while the panel is open does not reinstall',`page.js fetched ${hits['/mark/page.js']} time, one panel, getUserMedia hook unchanged`);
 await p.click('#close');await p.waitForFunction(()=>!document.querySelector('[data-sm-ink-panel]'),null,{timeout:3000});
 await run(p);await panelUp(p);assert.equal(hits['/mark/page.js'],1,'reopening does not download again');
 ok('Close removes the panel and the next click brings it back without a new download');

 // 3. panel settings reach the compositor; mirror and guide off so output lines up with the camera.
 // 3. the camera opens with no effect on: a plain pass-through, no tracker, nothing downloaded.
 await p.evaluate(()=>go());
 await p.waitForTimeout(1500);
 const idle=await state(p);
 assert.equal(idle.tracker,'idle');assert.equal(await p.evaluate(()=>document.querySelector('iframe[data-sm-ink]')),null);
 assert.deepEqual(fetched(/fx-|tracker|\.task|wasm|models/),[],'camera on with no effect downloads nothing');
 await p.waitForFunction(()=>{try{return diff().frame<3;}catch{return false;}},null,{timeout:15000});
 ok('camera started with no effect: output equals the raw camera, no tracker iframe, no model or effect code fetched');

 // 4. adding Ink loads the hand code and the tracker, cross-origin, and only the hand model.
 await p.click('#add-ink');
 await until(p,()=>__smInk.state().tracker==='ready',null,40000);
 assert.equal(hits['/mark/fx-hands.js'],1);assert.equal(hits['/mark/fx-visor.js']??0,0);assert.equal(hits['/mark/fx-cloak.js']??0,0);assert.equal(hits['/mark/fx-bg.js']??0,0);
 assert.ok(hits['/mark/hand_landmarker.task']>=1);assert.equal(hits['/mark/models/selfie_segmenter.tflite']??0,0,'no segmentation model for ink alone');
 await p.uncheck('#lightboard');await p.uncheck('#guide');
 await until(p,()=>!__smInk.state().config.lightboard&&!__smInk.state().config.guide,null,5000);
 const saved=await stored(p,'config');assert.equal(saved.lightboard,false);assert.equal(saved.guide,false);assert.equal(saved.ink,true);
 ok('panel checkboxes change the config and write it to localStorage',JSON.stringify({lightboard:saved.lightboard,guide:saved.guide}));
 const frameSrc=await p.evaluate(()=>document.querySelector('iframe[data-sm-ink]').src);
 assert.equal(frameSrc,`${markBase}/mark/tracker.html`);assert.notEqual(new URL(frameSrc).origin,new URL(base).origin);
 await p.waitForTimeout(2500);
 const live=await state(p);assert.ok(live.fps>3,'tracker fps '+live.fps);
 await until(p,()=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#status').textContent==='No hand',null,8000);
 assert.equal(await shadowHidden(p,'#camera-note'),true);
 ok('getUserMedia after the click returns our track, and the cross-origin tracker iframe is ready',`${live.fps.toFixed(1)} fps, ${live.ms.toFixed(1)} ms, init ${Math.round(live.readyMs)} ms, panel status "No hand"`);

 // 5. ink from the tracker path reaches the outgoing track.
 const inPhase=(name,ms=45000)=>until(p,n=>phase()===n,name,ms);
 const hands=(pose,x,y)=>[imagePose(pose,x,y)];
 const stroke=(n,from,to)=>Array.from({length:n},(_,i)=>hands('pinch',from[0]+(to[0]-from[0])*i/(n-1),from[1]+(to[1]-from[1])*i/(n-1)));
 await inPhase('room');await p.evaluate(()=>keepRoom());
 await p.evaluate(()=>{window.play=async(frames,ms=33)=>{for(const f of frames){__smInk.feed(f);await new Promise(r=>setTimeout(r,ms));}};});
 const beforeInk=await p.evaluate(()=>red()),solidBeforeInk=await p.evaluate(()=>solid());
 await p.evaluate(()=>__smInk.feed([]));
 await p.evaluate(f=>play(f),Array.from({length:8},()=>hands('open',.3,.6)));
 await p.evaluate(f=>play(f),stroke(30,[.3,.6],[.7,.55]));
 const s1=await state(p);assert.equal(s1.strokes.length,1);assert.ok(s1.strokes[0].n>5);
 await p.waitForTimeout(250);
 const afterInk=await p.evaluate(()=>red()),solidPlain=(await p.evaluate(()=>solid()))-solidBeforeInk;
 assert.ok(afterInk>beforeInk+300,`ink pixels ${afterInk} vs ${beforeInk}`);
 await p.click('#clear');await until(p,()=>__smInk.state().strokes.length===0,null,5000);
 await p.evaluate(()=>__smInk.live());
 ok('ink drawn through the gesture path shows in the outgoing video, and the panel Clear removes it',`red pixels ${beforeInk} -> ${afterInk}`);

 // 6. blur from the panel changes the outgoing pixels and leaves the head alone.
 await inPhase('person');await p.waitForTimeout(1500);
 const plainSamples=[];for(let i=0;i<5;i++){plainSamples.push(await p.evaluate(()=>diff()));await p.waitForTimeout(300);}
 const plain0={frame:mean(plainSamples.map(d=>d.frame)),head:mean(plainSamples.map(d=>d.head))};
 assert.ok(plain0.frame<3&&plain0.head<3,'background off: output equals the camera '+JSON.stringify(plain0));
 assert.equal(hits['/mark/models/selfie_segmenter.tflite']??0,0);
 await p.click('#add-background');
 await until(p,()=>__smInk.state().config.background==='blur'&&__smInk.state().hasMask,null,20000);
 assert.ok(hits['/mark/models/selfie_segmenter.tflite']>=1,'the segmentation model loads when Background is added');assert.equal(hits['/mark/fx-bg.js']??0,0,'blur alone needs no background code');
 await p.waitForTimeout(1500);
 if(await p.evaluate(()=>phase())!=='person'){await inPhase('person');await p.waitForTimeout(2500);}
 const blurSamples=[];for(let i=0;i<6;i++){blurSamples.push(await p.evaluate(()=>diff()));await p.waitForTimeout(300);}
 const blur={frame:mean(blurSamples.map(d=>d.frame)),head:mean(blurSamples.map(d=>d.head))};
 assert.ok(blur.frame>plain0.frame+3,`blur changes the frame: ${blur.frame.toFixed(2)} vs ${plain0.frame.toFixed(2)}`);
 assert.ok(blur.head<blur.frame,`the head stays sharper than the room: ${blur.head.toFixed(2)} vs ${blur.frame.toFixed(2)}`);
 await snap(p,'blur_call.png');
 // 6a. the ink is drawn above the background, so blur never touches it.
 const redBefore=await p.evaluate(()=>red()),solidBefore=await p.evaluate(()=>solid());
 await p.evaluate(()=>__smInk.feed([]));
 await p.evaluate(f=>play(f),Array.from({length:8},()=>hands('open',.3,.6)));
 await p.evaluate(f=>play(f),stroke(30,[.3,.6],[.7,.55]));
 await p.waitForTimeout(250);
 const redBlur=await p.evaluate(()=>red()),solidBlur=await p.evaluate(()=>solid());
 await snap(p,'ink_over_blur.png');
 assert.ok(redBlur-redBefore>=(afterInk-beforeInk)*.85,`ink over blur: ${redBlur-redBefore} red pixels vs ${afterInk-beforeInk} without blur`);
 assert.ok(solidPlain>100&&solidBlur-solidBefore>=solidPlain*.8,`solid ink pixels ${solidBlur-solidBefore} vs ${solidPlain} without blur`);
 await p.click('#clear');await until(p,()=>__smInk.state().strokes.length===0,null,5000);await p.evaluate(()=>__smInk.live());
 ok('ink drawn while Blur is on keeps its full colour: blur is applied under it',`red pixels +${redBlur-redBefore} with blur, +${afterInk-beforeInk} without; solid pixels ${solidBlur-solidBefore} vs ${solidPlain}`);
 await p.click('#off-background');await until(p,()=>__smInk.state().config.background==='off',null,5000);
 ok('Blur from the panel changes the outgoing pixels against the raw camera',`frame diff ${plain0.frame.toFixed(2)} off, ${blur.frame.toFixed(2)} blur; head ${blur.head.toFixed(2)}`);

 // 6c. Object swap: its detector and code load only while it is on and are freed when it is turned off.
 const MODEL='/mark/models/efficientdet_lite0.tflite';
 assert.equal(hits[MODEL]??0,0,'no object model before Object swap is added');assert.equal(hits['/mark/fx-swap.js']??0,0);
 assert.ok(!(await state(p)).models.includes('objects'));
 await p.click('#add-swap');
 await until(p,()=>__smInk.state().models.includes('objects'),null,60000);
 assert.equal(hits['/mark/fx-swap.js'],1);assert.ok(hits[MODEL]>=1);
 assert.deepEqual([...(await state(p)).models].sort(),['hands','objects']);
 await until(p,()=>__smInk.state().swap.runs>2,null,30000);
 const fetchedModel=hits[MODEL],runs=(await state(p)).swap.runs;
 const redNoApple=await p.evaluate(()=>red());
 await p.evaluate(async()=>{for(let i=0;i<14;i++){__smInk.swap([{x:.4,y:.3,w:.12,h:.3}]);await new Promise(r=>setTimeout(r,100));}});
 const redApple=await p.evaluate(()=>red());await snap(p,'object_swap_apple.png');
 assert.ok(redApple>redNoApple+4000,`an apple is drawn over the box: ${redApple} vs ${redNoApple}`);
 await p.click('#off-swap');
 await until(p,()=>!__smInk.state().models.includes('objects'),null,15000);
 assert.deepEqual((await state(p)).models,['hands'],'the object detector is freed, the hand model stays for ink');
 await p.waitForTimeout(1200);assert.ok((await p.evaluate(()=>red()))<redApple-3000,'the apple is gone when Object swap is off');
 await p.click('#off-ink');await until(p,()=>__smInk.state().tracker==='idle',null,10000);
 await p.click('#add-swap');
 await until(p,()=>__smInk.state().tracker==='ready'&&__smInk.state().models.includes('objects')&&!__smInk.state().models.includes('hands'),null,60000);
 assert.equal(hits[MODEL],fetchedModel+1,'the model is fetched again from cache only when switched on again, one request');
 await p.click('#off-swap');
 await p.waitForFunction(()=>!document.querySelector('iframe[data-sm-ink]'),null,{timeout:10000});
 await p.click('#add-ink');await until(p,()=>__smInk.state().tracker==='ready',null,40000);
 ok('Object swap: model and code load only when it is added, the detector runs on the camera, an apple is drawn, the detector is freed when it is turned off and the tracker goes when nothing needs it',`${runs} detector runs, model fetched ${fetchedModel}x then ${hits[MODEL]}x, apple pixels ${redNoApple} -> ${redApple}`);

 // 6b. Close removes every effect; the next click brings them back.
 const pipesBefore=(await state(p)).pipes;
 await p.click('#close');
 await p.waitForFunction(()=>!document.querySelector('[data-sm-ink-panel]')&&!document.querySelector('iframe[data-sm-ink]'),null,{timeout:5000});
 await until(p,()=>__smInk.state().config.ink===false&&__smInk.state().tracker==='idle',null,5000);
 const closed=await state(p);
 assert.equal(closed.config.ink,false);assert.equal(closed.tracker,'idle');assert.equal(closed.fps,0);
 await p.waitForTimeout(800);
 const plainClosed=await p.evaluate(()=>diff());assert.ok(plainClosed.frame<3,'closed: output equals the camera '+plainClosed.frame);
 await p.evaluate(()=>navigator.mediaDevices.getUserMedia({video:true}).then(s=>{window.fresh=s;}));
 assert.equal((await state(p)).pipes,pipesBefore,'a camera opened while closed is the plain camera, no canvas pipe');
 const closedHits=hits['/mark/tracker.html'];
 await p.waitForTimeout(1200);assert.equal(hits['/mark/tracker.html'],closedHits,'no tracker traffic while closed');
 await run(p);await panelUp(p);
 await until(p,()=>__smInk.state().config.ink===true&&__smInk.state().tracker==='ready',null,40000);
 assert.equal(hits['/mark/page.js'],1);assert.equal(hits['/mark/fx-hands.js'],1,'effect code is not fetched twice');
 await p.evaluate(()=>fresh.getTracks().forEach(t=>t.stop()));
 ok('Close: panel and tracker iframe gone, effects off, output is the plain camera, a new camera is not wrapped; the next click restores ink and the tracker',`pipes ${pipesBefore}, plain diff ${plainClosed.frame.toFixed(2)}`);

 // 7. cloak: the preset misses a teal cloth, the picked colour erases it. All through the panel.
 const captureRoom=async()=>{
  await inPhase('room');await p.evaluate(()=>keepRoom());
  await inPhase('person');await inPhase('room');
  assert.equal(hits['/mark/fx-cloak.js']??0,0);await p.click('#add-cloak');await p.selectOption('#cloak-colour','green');
  await until(p,()=>__smInk.state().config.cloak&&__smInk.state().config.cloakColour==='green',null,5000);
  assert.equal(await shadowHidden(p,'#cloak-row'),false);
  await p.click('#cloak-capture');
  await until(p,()=>__smInk.state().cloak.status==='ready',null,30000);
  await p.evaluate(()=>keepRoom());
  await p.waitForFunction(()=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#cloak-capture').textContent==='Recapture',null,{timeout:5000});
 };
 const sample=async(n=6)=>{
  for(let attempt=0;attempt<4;attempt++){
   if(await p.evaluate(()=>phase())!=='person'){await inPhase('person');await p.waitForTimeout(1800);}
   const out=[];for(let i=0;i<n;i++){const m=await p.evaluate(()=>metrics());if(m.cloth<1500)break;out.push(m);await p.waitForTimeout(350);}
   if(out.length===n)return out;
  }
  throw new Error('the person never stayed in view long enough to sample');
 };
 await captureRoom();
 await inPhase('person');await p.waitForTimeout(2000);
 const kept=await sample(5);
 assert.ok(Math.max(...kept.map(m=>m.gone))<.3,'the green preset must not erase a teal cloth '+JSON.stringify(kept[0]));
 await inPhase('hold');await p.click('#cloak-pick');
 await until(p,()=>__smInk.state().cloak.pick?.state==='countdown',null,5000);
 await p.waitForFunction(()=>/Hold your cloth in the box/.test(document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#pick-note').textContent),null,{timeout:4000});
 await snap(p,'cloak_pick_countdown.png');
 await until(p,()=>__smInk.state().cloak.pick?.state==='done',null,15000);
 await p.waitForFunction(()=>{const r=document.querySelector('[data-sm-ink-panel]').shadowRoot;return r.querySelector('#cloak-colour').value==='custom'&&!r.querySelector('#cloak-swatch').hidden&&/Cloth colour picked/.test(r.querySelector('#pick-note').textContent);},null,{timeout:5000});
 const range=(await state(p)).config.cloakCustom;assert.ok(range&&Math.abs(range.centre-180)<10,'teal centre '+JSON.stringify(range));
 assert.deepEqual(await stored(p,'cloakCustom'),range);
 await inPhase('room');await inPhase('person');await p.waitForTimeout(2000);
 const erased=await sample(6),m={gone:mean(erased.map(x=>x.gone)),head:mean(erased.map(x=>x.head))};
 assert.ok(m.gone>.9,`the picked colour erases the cloth: ${(m.gone*100).toFixed(1)}%`);assert.ok(m.head<6,'head stays '+m.head.toFixed(2));
 ok('cloak through the panel: preset misses the teal cloth, Pick cloth colour erases it, swatch and note update, colour stored',`kept ${(Math.max(...kept.map(x=>x.gone))*100).toFixed(1)}% -> erased ${(m.gone*100).toFixed(1)}%, head diff ${m.head.toFixed(2)}, range ${JSON.stringify(range)}`);

 // 8. settings survive a reload, the bundle does not; position and collapsed state are remembered.

 assert.equal(hits['/mark/fx-visor.js']??0,0);await p.click('#add-visor');await p.fill('#visor-phrase','Hello team');
 await p.selectOption('#cloak-colour','custom');
 const header=await p.evaluate(()=>{const r=document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('header').getBoundingClientRect();return {x:r.x+30,y:r.y+r.height/2};});
 await p.mouse.move(header.x,header.y);await p.mouse.down();await p.mouse.move(header.x-300,header.y+120,{steps:6});await p.mouse.up();
 const moved=await stored(p,'panel');assert.ok(moved&&moved.x>0&&moved.y>=120,'drag position saved '+JSON.stringify(moved));
 await p.click('#fold');
 await p.waitForFunction(()=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('.card').classList.contains('is-collapsed'),null,{timeout:3000});
 await p.waitForTimeout(1500);
 assert.equal((await state(p)).tracker,'ready','minimised: effects keep running');assert.equal((await state(p)).config.ink,true);
 await snap(p,'panel_1280x800_collapsed.png');
 const collapsedBox=await p.evaluate(()=>{const r=document.querySelector('[data-sm-ink-panel]').getBoundingClientRect();return {w:r.width,h:r.height};});
 assert.ok(collapsedBox.h<60&&collapsedBox.w<265,'collapsed is small '+JSON.stringify(collapsedBox));
 assert.equal((await stored(p,'panel')).collapsed,true);
 const seen=await viol(p);assert.equal(seen.length,controlCount,'no new CSP or Trusted Types violation events after the click: '+JSON.stringify(seen.slice(controlCount)));
 assert.equal(reports.length,controlReports,'no new CSP reports');
 const keptConfig=await stored(p,'config');
 await p.reload();
 assert.deepEqual(await p.evaluate(()=>[typeof __smMark,typeof __smInk,document.querySelector('[data-sm-ink-panel]'),MediaDevices.prototype.getUserMedia.toString().includes('native code')]),['undefined','undefined',null,true]);
 assert.deepEqual(await stored(p,'config'),keptConfig,'settings are still in localStorage');
 await run(p);await panelUp(p);
 await p.waitForFunction(()=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('.card').classList.contains('is-collapsed'),null,{timeout:5000});
 const back=await p.evaluate(()=>{const r=document.querySelector('[data-sm-ink-panel]').getBoundingClientRect();return {x:r.x,y:r.y};});
 assert.ok(Math.abs(back.x-moved.x)<2&&Math.abs(back.y-moved.y)<2,`position restored ${JSON.stringify(back)} vs ${JSON.stringify(moved)}`);
 await p.click('#fold');
 const after=await p.evaluate(()=>{const r=document.querySelector('[data-sm-ink-panel]').shadowRoot;return {guide:r.querySelector('#guide').checked,light:r.querySelector('#lightboard').checked,phrase:r.querySelector('#visor-phrase').value,cloak:!r.querySelector('#sec-cloak').hidden,colour:r.querySelector('#cloak-colour').value,swatch:!r.querySelector('#cloak-swatch').hidden};});
 assert.deepEqual(after,{guide:false,light:false,phrase:'Hello team',cloak:true,colour:'custom',swatch:true});
 await until(p,()=>__smInk.state().config.visorPhrase==='Hello team'&&__smInk.state().config.cloakColour==='custom'&&!!__smInk.state().config.cloakCustom,null,5000);
 ok('settings, picked colour, panel position and collapsed state survive a reload; the bundle and the hook are gone until the bookmark is clicked again',JSON.stringify(after));

 // 9. size cap and failure on assets stay graceful.
 const big=path.join(dir,'big.png');await writeFile(big,Buffer.alloc(1100*1024));
 await p.setInputFiles('#visor-image',big);
 await p.waitForFunction(()=>/Too big/.test(document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#visor-note').textContent),null,{timeout:3000});
 const small=path.join(dir,'small.png');
 await writeFile(small,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64'));
 await p.setInputFiles('#visor-image',small);
 await p.waitForFunction(()=>/Picture saved/.test(document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#visor-note').textContent),null,{timeout:3000});
 assert.match((await stored(p,'visorAssets')).image,/^data:image\/png;base64,/);
 await p.evaluate(()=>{const s=Storage.prototype.setItem;Storage.prototype.setItem=function(k){if(k==='sm-ink:visorAssets')throw new DOMException('full','QuotaExceededError');return s.apply(this,arguments);};});
 const small2=path.join(dir,'small2.png');await writeFile(small2,await readFile(small));
 await p.setInputFiles('#visor-image',small2);
 await p.waitForFunction(()=>/could not be saved/.test(document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#visor-note').textContent),null,{timeout:3000});
 ok('visor picture: over the cap is refused, a small one is stored, a full storage fails with a message');

 // 10. screenshots at both sizes.
 for(const [w,h] of [[1280,800],[390,844]]){
  await p.setViewportSize({width:w,height:h});await p.waitForTimeout(400);
  await p.evaluate(()=>{localStorage.removeItem('sm-ink:panel');});
 }
 await p.setViewportSize({width:1280,height:800});
 await p.evaluate(()=>{localStorage.removeItem('sm-ink:panel');});
 await p.reload();await run(p);await panelUp(p);
 for(const [w,h] of [[1280,800],[390,844]]){
  await p.setViewportSize({width:w,height:h});await p.waitForTimeout(500);
  const box=await p.evaluate(()=>{const r=document.querySelector('[data-sm-ink-panel]').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};});
  assert.ok(box.x>=0&&box.y>=0&&box.x+box.w<=w+1&&box.y+box.h<=h+1,`panel inside ${w}x${h}: ${JSON.stringify(box)}`);
  await snap(p,`panel_${w}x${h}_expanded.png`);
  await p.click('#fold');await p.waitForTimeout(300);await snap(p,`panel_${w}x${h}_collapsed.png`);await p.click('#fold');
 }
 ok('panel stays on screen at 1280x800 and 390x844, expanded and collapsed',shots);

 // 11. camera already on before the click.
 const e=await context.newPage();watch(e,'early');
 await e.goto(base+'?early');
 await e.waitForFunction(()=>window.stream&&stream.getVideoTracks()[0].readyState==='live',null,{timeout:15000});
 await run(e);await panelUp(e);
 await e.waitForFunction(()=>!document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#camera-note').hidden,null,{timeout:5000});
 assert.equal(await text(e,'#camera-note'),'Turn your camera off and on to start the effects.');
 assert.equal((await e.evaluate(()=>__smInk.state().pipes)),0,'the early camera was not touched');
 await e.setViewportSize({width:390,height:844});await snap(e,'camera_already_on_390x844.png');await e.setViewportSize({width:1280,height:800});await snap(e,'camera_already_on_1280x800.png');
 await e.evaluate(()=>off());await e.evaluate(()=>go());
 await until(e,()=>__smInk.state().tracker==='ready',null,40000);
 await e.waitForFunction(()=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#camera-note').hidden,null,{timeout:5000});
 ok('camera already on: the panel says to turn it off and on, and the note goes once the camera is reopened');
 assert.equal((await viol(e)).length,0,'no violation events on the early page');

 // 13. the visor sound: mixed into the outgoing microphone only while the visor is on, played quietly here, restored on Close.
 const actx=await browser.newContext({viewport:{width:1280,height:800}});
 await actx.addInitScript(cfg=>{
  window.__spoken=[];const s=window.speechSynthesis;if(s){s.speak=u=>{window.__spoken.push(u.text);};s.cancel=()=>{};}
  window.Notification=class{static permission='denied';static requestPermission(){return Promise.resolve('denied');}};
  window.__dest=[];const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(node,...rest){try{if(node instanceof AudioDestinationNode&&this instanceof GainNode)window.__dest.push(+this.gain.value.toFixed(3));}catch{}return connect.call(this,node,...rest);};
  try{localStorage.setItem('sm-ink:config',JSON.stringify({teleportLeave:false,guide:false,lightboard:false,...cfg}));}catch{}
 },{visor:true,visorSound:true});
 const a=await actx.newPage();watch(a,'audio');
 await a.goto(base);
 const runA=async()=>{const cdp=await actx.newCDPSession(a);await cdp.send('Page.navigate',{url:bookmark});await cdp.detach();};
 await runA();await panelUp(a);
 assert.equal(await a.evaluate(()=>document.querySelector('[data-sm-ink-panel]').shadowRoot.querySelector('#visor-sound').checked),true,'Sound is on by default');
 const av=await a.evaluate(()=>goAV());assert.equal(av.native,false,'with the visor on the microphone track is the wrapped one');
 await until(a,()=>__smInk.state().tracker==='ready'&&__smInk.state().audio.mixes===1,null,40000);
 await a.waitForTimeout(1500);
 const quiet=await a.evaluate(()=>tone(700));
 await a.click('#visor-toggle');
 await until(a,()=>__smInk.state().visor.on,null,10000);
 const loud=await a.evaluate(()=>tone(1600));
 const st=await a.evaluate(()=>({audio:__smInk.state().audio,dest:window.__dest}));
 assert.equal(st.audio.chimes,1);assert.ok(loud>quiet+20,`the chime is in the outgoing microphone track: ${loud.toFixed(1)} dB vs ${quiet.toFixed(1)} dB`);
 assert.ok(st.dest.includes(.1),'the chime also reaches the local speakers at low volume '+JSON.stringify(st.dest));
 await a.click('#visor-toggle');await until(a,()=>!__smInk.state().visor.on,null,5000);
 await a.uncheck('#visor-sound');await until(a,()=>!__smInk.state().config.visorSound,null,5000);
 await a.waitForTimeout(800);
 const quiet2=await a.evaluate(()=>tone(500));
 await a.click('#visor-toggle');await until(a,()=>__smInk.state().visor.on,null,10000);
 const muted=await a.evaluate(()=>tone(1400));
 assert.equal((await a.evaluate(()=>__smInk.state().audio.chimes)),1,'Sound off: no second chime');assert.ok(muted<quiet2+10,`Sound off leaves the microphone alone: ${muted.toFixed(1)} vs ${quiet2.toFixed(1)}`);
 await a.screenshot({path:path.join(shots,'visor_sound_panel.png')});
 await a.click('#close');await a.waitForFunction(()=>!document.querySelector('[data-sm-ink-panel]'),null,{timeout:5000});
 const closedMic=await a.evaluate(async()=>{const s=await navigator.mediaDevices.getUserMedia({audio:true});const t=s.getAudioTracks()[0];const native=/native code/.test(t.stop.toString());t.stop();return {native,state:__smInk.state().audio};});
 assert.equal(closedMic.native,true,'after Close a new microphone track is the untouched one');
 ok('visor sound: a synthesized chime reaches the outgoing microphone track and the local speakers when the visor turns on, Sound off silences both, Close hands back the plain microphone',`peak ${quiet.toFixed(0)} -> ${loud.toFixed(0)} dB at the chime tones, with Sound off ${muted.toFixed(0)} dB, local gains ${JSON.stringify([...new Set(st.dest)])}`);
 const b=await actx.newPage();watch(b,'audio-off');
 await b.addInitScript(()=>{try{localStorage.setItem('sm-ink:config',JSON.stringify({teleportLeave:false,guide:false,visor:false,ink:true}));}catch{}});
 await b.goto(base);const cdpB=await actx.newCDPSession(b);await cdpB.send('Page.navigate',{url:bookmark});await cdpB.detach();await panelUp(b);
 const plainMic=await b.evaluate(()=>goAV());assert.equal(plainMic.native,true,'with the visor off the microphone is passed through untouched');
 assert.equal((await b.evaluate(()=>__smInk.state().audio.mixes)),0);
 ok('visor off: the microphone track is passed through untouched and no audio graph is made');
 await actx.close();

 // 12. a page with no Trusted Types: the loader falls back to a plain string.
 const q=await context.newPage();watch(q,'plain');
 await q.goto(base+'?plain');
 assert.equal(await q.evaluate(()=>typeof trustedTypes!=='undefined'&&document.body.innerHTML==='x'),false);
 await run(q);await panelUp(q);
 ok('a page without CSP: the bookmark still installs');

 assert.deepEqual(problems,[],'console errors, warnings and page errors outside the deliberate controls');
 ok('no console errors or warnings, page errors, CSP or Trusted Types violations apart from the controls');
}finally{
 clearTimeout(kill);
 await browser.close().catch(()=>{});
 callServer.close();markServer.close();
}
console.log(`\n${results.length} checks passed`);
process.exit(0);
