import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SKIN,FACE,W,H,video} from './cloak-media.ts';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),ext=process.env.EXT||path.join(root,'dist-extension');
const shots=process.env.SHOTS||path.join(tmpdir(),'sm-ink-cloak-pick');
await mkdir(shots,{recursive:true});
const nonce='n0nce123',CSP=`script-src 'nonce-${nonce}'; require-trusted-types-for 'script'`;
const call=`<!doctype html><meta charset=utf-8><title>test call</title><video id=v muted playsinline width=480></video>
<script nonce=${nonce}>
window.__smInkTest={helloTimeoutMs:1500};
const W=${W},H=${H},FACE=${JSON.stringify(FACE)},v=document.getElementById('v'),snap={};
let raw=null,frames=0;
window.go=async()=>{const s=await navigator.mediaDevices.getUserMedia({video:true});v.srcObject=s;await v.play();raw=document.createElement('video');raw.muted=true;raw.srcObject=new MediaStream([__smInk.sources[0]]);await raw.play();const tick=()=>{frames++;v.requestVideoFrameCallback(tick);};v.requestVideoFrameCallback(tick);return true;};
window.outFrames=()=>frames;
const grab=el=>{const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(el,0,0,W,H);return x.getImageData(0,0,W,H).data;};
window.png=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(v,0,0,W,H);return c.toDataURL('image/png');};
const ORACLE={teal:(r,g,b)=>g>r+50&&b>r+50,lightBlue:(r,g,b,d)=>b>r+25&&b>g+10&&b>70&&d>35};
const px=(d,x,y)=>{const i=(y*W+x)*4;return [d[i],d[i+1],d[i+2]];};
const gap=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
// The cloth held flat (or a face) at the left of the centre box differs from the wall there; in the person phase that spot is bare wall.
window.phase=()=>{const d=grab(raw);if(snap.room&&gap(px(d,165,125),px(snap.room,165,125))>25)return 'hold';return d[(FACE.cy*W+FACE.cx)*4+2]<150?'person':'room';};
// Pixels along the box's left edge, and under the label, that the overlay changed.
window.boxEdge=()=>{const o=grab(v),r=grab(raw);let n=0;for(let y=118;y<242;y++)for(let x=165;x<172;x++)if(gap(px(o,x,y),px(r,x,y))>100)n++;return n;};
window.pillPixels=(y0,y1,x0=0,x1=W)=>{const o=grab(v),r=grab(raw);let n=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(gap(px(o,x,y),px(r,x,y))>100)n++;return n;};
window.keepRoom=()=>{snap.room=grab(raw);return true;};
// Cloth pixels from the camera by plain channel tests, pulled in by 7 px so motion between the two reads cannot reach the edge.
window.metrics=colour=>{
 const inp=grab(raw),out=grab(v),room=snap.room,is=ORACLE[colour],cloth=new Uint8Array(W*H);
 for(let i=0;i<W*H;i++)cloth[i]=is(inp[i*4],inp[i*4+1],inp[i*4+2],Math.max(Math.abs(inp[i*4]-room[i*4]),Math.abs(inp[i*4+1]-room[i*4+1]),Math.abs(inp[i*4+2]-room[i*4+2])))?1:0;
 const R=7,tmp=new Uint8Array(W*H),core=new Uint8Array(W*H);
 for(let y=0;y<H;y++)for(let x=R;x<W-R;x++){let all=1;for(let k=-R;k<=R&&all;k++)if(!cloth[y*W+x+k])all=0;tmp[y*W+x]=all;}
 for(let y=R;y<H-R;y++)for(let x=0;x<W;x++){let all=1;for(let k=-R;k<=R&&all;k++)if(!tmp[(y+k)*W+x])all=0;core[y*W+x]=all;}
 let n=0,err=0,gone=0,off=0,hn=0,herr=0,hroom=0,wn=0,werr=0;
 const mad=(a,b,i)=>(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3;
 for(let i=0;i<W*H;i++){
  const p=i*4;
  if(core[i]){n++;const e=mad(out,room,p);err+=e;if(e<25)gone++;off+=mad(out,inp,p);}
  const x=i%W,y=(i-x)/W;
  if(((x-FACE.cx)/FACE.rx)**2+((y-FACE.cy)/FACE.ry)**2<=1){hn++;herr+=mad(out,inp,p);hroom+=mad(inp,room,p);}
  if(y>H*.2){wn++;werr+=mad(out,inp,p);}
 }
 return {cloth:n,clothVsRoom:err/Math.max(1,n),clothGone:gone/Math.max(1,n),clothVsInput:off/Math.max(1,n),headVsInput:herr/Math.max(1,hn),headVsRoom:hroom/Math.max(1,hn),frameVsInput:werr/Math.max(1,wn)};
};
</script>`;
const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});res.end(call);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://localhost:${server.address().port}/`;
const results=[],ok=(name,detail='')=>{results.push(name);console.log('ok -',name,detail);};
const kill=setTimeout(()=>{console.error('FAIL timed out');process.exit(1);},Number(process.env.CLOAK_TIMEOUT||900000));
const only=process.env.ONLY?process.env.ONLY.split(','):null,wanted=n=>!only||only.includes(n);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const TEAL=[0,128,128],LIGHT_BLUE=[155,180,205];
const SKIN_TEXT='That looks like skin or a bare wall. Fill the box with the cloth.',BUSY_TEXT='Finish the room capture, then pick again.',ROOM_TEXT='Parts of your room are this colour too.',DARK_TEXT='Too dark. Add light in front of you.',FAINT_TEXT='Cloth colour looks faint. Add light or raise sensitivity.';
const perf={};

async function launch(name,videoOpts,cloth=TEAL,skin=SKIN){
 const dir=await mkdtemp(path.join(tmpdir(),'sm-ink-pick-'));
 const cam=path.join(dir,'camera.y4m');await writeFile(cam,video({cloth,skin},7,9,videoOpts));
 const context=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${cam}`,'--autoplay-policy=no-user-gesture-required','--mute-audio']});
 await context.addInitScript(()=>{
  window.__spoken=[];const s=window.speechSynthesis;if(s){s.speak=u=>{window.__spoken.push(u.text);};s.cancel=()=>{};}
  window.Notification=class{static permission='denied';static requestPermission(){return Promise.resolve('denied');}};
  window.AudioContext=window.webkitAudioContext=class{constructor(){this.state='closed';this.destination={};}resume(){return Promise.resolve();}close(){return Promise.resolve();}};
 });
 let [worker]=context.serviceWorkers();worker??=await context.waitForEvent('serviceworker');
 const id=new URL(worker.url()).host,p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.evaluate(()=>go());
 await p.waitForFunction(()=>__smInk.state().tracker==='ready',null,{timeout:30000});
 await p.evaluate(()=>__smInk.live());
 const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);
 const t={context,p,popup,id,errors,name};
 t.pop=async fn=>{await popup.bringToFront();await fn();await p.bringToFront();};
 t.state=()=>p.evaluate(()=>__smInk.state());
 t.until=(fn,arg,ms=30000)=>p.waitForFunction(fn,arg,{timeout:ms,polling:100});
 t.shot=async file=>writeFile(path.join(shots,file),Buffer.from((await p.evaluate(()=>png())).split(',')[1],'base64'));
 t.phase=()=>p.evaluate(()=>phase());
 t.sample=async(colour,n=8,gap=400,phase='person')=>{
  for(let attempt=0;attempt<4;attempt++){
   if(await t.phase()!==phase){await t.until(ph=>phase()===ph,phase);await p.waitForTimeout(1800);}
   const out=[];
   for(let i=0;i<n;i++){const m=await p.evaluate(c=>metrics(c),colour);if(m.cloth<1500)break;out.push(m);await p.waitForTimeout(gap);}
   if(out.length===n)return out;
  }
  throw new Error('the person never stayed in view long enough to sample');
 };
 // Mirror and guide off so output and input line up pixel for pixel.
 await t.pop(async()=>{await popup.uncheck('#lightboard');await popup.uncheck('#guide');});
 await t.until(()=>!__smInk.state().config.lightboard&&!__smInk.state().config.guide);
 return t;
}
/** Cloak on with the chosen preset, then the empty room captured while the person is out of view. */
async function captureRoom(t,preset){
 const {p,popup,pop,until}=t;
 await until(()=>phase()==='room');await p.evaluate(()=>keepRoom());
 await until(()=>phase()==='person');await until(()=>phase()==='room');
 await pop(async()=>{await popup.check('#cloak');await popup.selectOption('#cloak-colour',preset);});
 await until(c=>__smInk.state().config.cloak&&__smInk.state().config.cloakColour===c,preset);
 await pop(()=>popup.click('#cloak-capture'));
 await until(()=>__smInk.state().cloak.status==='ready',null,30000);
 await p.evaluate(()=>keepRoom());
}
async function pressPick(t){await t.until(()=>phase()==='hold',null,40000);await t.pop(()=>t.popup.click('#cloak-pick'));}

async function pickScenario(name,cloth,oracle,preset,{faint=false,roomWarn=false,persist=false}={}){
 const t=await launch(name,{hold:'cloth',holdSeconds:10},cloth),{p,popup,pop,until,state,shot}=t;
 try{
   assert.equal((await state()).config.cloakCustom,null,'nothing picked yet');
  await pop(async()=>{assert.equal(await popup.isHidden('#cloak-row'),true);});
  await captureRoom(t,preset);
  // With the preset, the cloth is out of range and stays on screen.
  await until(()=>phase()==='person',null,30000);await p.waitForTimeout(2000);
  const before=await t.sample(oracle,5,350),kept=Math.max(...before.map(m=>m.clothGone));
  assert.ok(kept<.3,`${preset} preset must not erase this cloth: ${(kept*100).toFixed(1)}% close to the room`);
  if(faint){
   await until(()=>__smInk.state().cloak.light==='faint',null,15000);
   await popup.waitForFunction(t=>document.getElementById('light-note').textContent===t,FAINT_TEXT,{timeout:5000});
   assert.equal(await popup.isVisible('#light-note'),true);
   await t.shot(`${name}_faint.png`);
  }else assert.equal((await state()).cloak.light,'ok','a normally lit cloth is not faint');
  await shot(`${name}_before.png`);
  // Pick: the countdown, the box and the label are on the outgoing video.
  await pressPick(t);
  await until(()=>__smInk.state().cloak.pick?.state==='countdown',null,5000);
  await p.waitForTimeout(1100);
  const edge=await p.evaluate(()=>boxEdge()),label=await p.evaluate(()=>pillPixels(Math.round(H*.12-12),Math.round(H*.12+12),60,W-60));
  assert.ok(edge>30,'the box is drawn on the outgoing video: '+edge);assert.ok(label>80,'the countdown label is drawn: '+label);
  await popup.waitForFunction(()=>/Hold your cloth in the box/.test(document.getElementById('pick-note').textContent),null,{timeout:3000});
  if(name==='teal')await shot('pick_countdown.png');
  await until(()=>__smInk.state().cloak.pick?.state==='done',null,12000);
  const done=await state();
  assert.equal(done.config.cloakColour,'custom');assert.ok(done.config.cloakCustom,'range stored');
  const range=done.config.cloakCustom;
  if(name==='teal')assert.ok(Math.abs(range.centre-180)<10,'teal centre '+range.centre);
  assert.equal(done.cloak.pick.warn?.includes(ROOM_TEXT)??false,roomWarn,'room colour warning: '+JSON.stringify(done.cloak.pick));
  assert.equal(done.cloak.pick.warn?.includes('Colour looks faint')??false,faint,'faint pick warning');
  await popup.waitForFunction(()=>document.getElementById('cloak-colour').value==="custom"&&!document.getElementById('cloak-swatch').hidden&&/Cloth colour picked/.test(document.getElementById('pick-note').textContent),null,{timeout:5000});
  const note=await popup.textContent('#pick-note');
  if(roomWarn)assert.ok(note.includes(ROOM_TEXT),note);if(faint)assert.ok(note.includes('Colour looks faint'),note);
  await popup.screenshot({path:path.join(shots,`popup_picked_${name}.png`)});
  // Switching away from the picked colour clears the note.
  await pop(()=>popup.selectOption('#cloak-colour','green'));
  await popup.waitForFunction(()=>document.getElementById('pick-note').textContent==='',null,{timeout:5000});
  await pop(()=>popup.selectOption('#cloak-colour','custom'));
  await until(()=>__smInk.state().config.cloakColour==='custom');
  // After the pick the cloth goes, and the head stays.
  await until(()=>phase()==='room',null,30000);await until(()=>phase()==='person',null,30000);await p.waitForTimeout(2000);
  const f0=await p.evaluate(()=>outFrames()),s0=Date.now();
  const on=await t.sample(oracle,8,350),fps=((await p.evaluate(()=>outFrames()))-f0)*1000/(Date.now()-s0);await shot(`${name}_after.png`);
  const m={gone:mean(on.map(x=>x.clothGone)),worstGone:Math.min(...on.map(x=>x.clothGone)),vsRoom:mean(on.map(x=>x.clothVsRoom)),head:mean(on.map(x=>x.headVsInput)),worstHead:Math.max(...on.map(x=>x.headVsInput)),headVsRoom:mean(on.map(x=>x.headVsRoom)),cloth:mean(on.map(x=>x.cloth))};
  const st=await state();
  assert.ok(m.cloth>1500,'cloth present '+JSON.stringify(m));
  assert.ok(m.gone>.9&&m.worstGone>.8,`${name} cloth erased: ${(m.gone*100).toFixed(1)}% of its core, worst frame ${(m.worstGone*100).toFixed(1)}%`);
  assert.ok(m.vsRoom<15,`cloth region matches the stored room: ${m.vsRoom.toFixed(1)}`);
  assert.ok(m.headVsRoom>20,'the head differs from the room, so the head check means something');
  assert.ok(m.head<6&&m.worstHead<9,`head not erased: ${m.head.toFixed(2)} (worst ${m.worstHead.toFixed(2)})`);
  assert.equal(st.cloak.light,'ok','after the pick the cloth is not faint');
  ok(`${name}: preset missed the cloth (${(kept*100).toFixed(1)}% erased), pick erased it`,`range ${JSON.stringify(range)}, erased ${(m.gone*100).toFixed(1)}% (worst ${(m.worstGone*100).toFixed(1)}%), cloth vs room ${m.vsRoom.toFixed(1)}, head vs input ${m.head.toFixed(2)} (worst ${m.worstHead.toFixed(2)}), cloak ${st.cloak.ms.toFixed(1)} ms/frame, output ${fps.toFixed(1)} fps`);
  perf[name]={ms:st.cloak.ms,fps,gone:m.gone,head:m.head};
  if(persist){
   // The range survives a reload of the call page, and a restart that loses the session config.
   const stored=()=>popup.evaluate(()=>chrome.storage.local.get('cloakCustom').then(s=>s.cloakCustom));
   assert.deepEqual(await stored(),range,'stored on this device');
   await p.reload();await p.evaluate(()=>go());await p.waitForFunction(()=>__smInk.state().tracker==='ready',null,{timeout:30000});
   await until(r=>__smInk.state().config.cloakColour==='custom'&&JSON.stringify(__smInk.state().config.cloakCustom)===r,JSON.stringify(range),10000);
   await popup.evaluate(()=>chrome.storage.session.remove('config'));await p.reload();await p.evaluate(()=>go());await p.waitForFunction(()=>__smInk.state().tracker==='ready',null,{timeout:30000});
   await until(r=>JSON.stringify(__smInk.state().config.cloakCustom)===r&&__smInk.state().config.cloakColour==='green',JSON.stringify(range),10000);
   await popup.reload();await popup.waitForFunction(()=>!document.getElementById('cloak-custom').disabled,null,{timeout:5000});
   ok(`${name}: the picked colour survives a page reload and a restart`,JSON.stringify(await stored()));
   // Viewports.
   for(const [w,h] of [[1280,800],[390,844]]){
    await popup.setViewportSize({width:w,height:h});await pop(()=>popup.check('#cloak'));await popup.waitForSelector('#cloak-row',{state:'visible'});
    await popup.screenshot({path:path.join(shots,`popup_${w}x${h}.png`)});
    await p.setViewportSize({width:w,height:h});await p.bringToFront();await p.waitForTimeout(600);await p.screenshot({path:path.join(shots,`call_${w}x${h}.png`)});
   }
  }
  assert.deepEqual(t.errors,[],name+' page errors');
 }finally{await t.context.close();}
}

async function skinScenario(){
 const t=await launch('skin',{hold:'face',holdSeconds:10}),{p,popup,pop,until,state}=t;
 try{
  await captureRoom(t,'green');
  await until(()=>phase()==='person',null,30000);
  await pressPick(t);
  await until(()=>__smInk.state().cloak.pick?.state==='failed',null,15000);
  const st=await state();
  assert.equal(st.cloak.pick.reason,'skin');assert.equal(st.config.cloakColour,'green','the previous colour stays');assert.equal(st.config.cloakCustom,null);
  await p.waitForTimeout(500);
  const label=await p.evaluate(()=>pillPixels(Math.round(H*.12-12),Math.round(H*.12+12),30,W-30));assert.ok(label>80,'the failure is written on the video: '+label);
  await t.shot('pick_failed.png');
  await popup.waitForFunction(x=>document.getElementById('pick-note').textContent===x,SKIN_TEXT,{timeout:5000});
  assert.equal(await popup.inputValue('#cloak-colour'),'green');assert.equal(await popup.isHidden('#cloak-swatch'),true);
  assert.equal(await popup.evaluate(()=>document.getElementById('cloak-custom').disabled),true,'custom is not selectable when nothing was picked');
  await popup.screenshot({path:path.join(shots,'popup_pick_failed.png')});
  ok('skin in the box: the pick fails with the skin text and the colour stays',JSON.stringify(st.cloak.pick));
  await popup.waitForFunction(()=>document.getElementById('pick-note').textContent==='',null,{timeout:12000});
  ok('a finished pick note clears after about 8 s');
  // Picking during a room capture says so.
  await pop(()=>popup.click('#cloak-capture'));await until(()=>__smInk.state().cloak.status==='countdown',null,5000);
  await pop(()=>popup.click('#cloak-pick'));
  await until(()=>__smInk.state().cloak.pick?.reason==='busy',null,5000);
  await popup.waitForFunction(x=>document.getElementById('pick-note').textContent===x,BUSY_TEXT,{timeout:5000});
  ok('a pick during the room capture is refused with the busy text');
  assert.deepEqual(t.errors,[],'page errors');
 }finally{await t.context.close();}
}

async function darkScenario(){
 const t=await launch('dark',{dim:.25}),{p,popup,pop,until,state}=t;
 try{
  // Cloak off: the popup still says it is dark, and the video carries no label.
  await until(()=>__smInk.state().cloak.light==='dark',null,15000);
  await popup.waitForFunction(x=>document.getElementById('light-note').textContent===x&&!document.getElementById('light-note').hidden,DARK_TEXT,{timeout:5000});
  await popup.screenshot({path:path.join(shots,'popup_dark.png')});
  const off=await p.evaluate(()=>pillPixels(H-34,H-4,0,W));assert.ok(off<20,'no pill with the cloak off: '+off);
  await pop(()=>popup.check('#cloak'));await until(()=>__smInk.state().config.cloak);await p.waitForTimeout(1200);
  const on=await p.evaluate(()=>pillPixels(H-34,H-4,0,W));assert.ok(on>60,'the pill is on the outgoing video with the cloak on: '+on);
  assert.equal((await state()).cloak.light,'dark');
  await t.shot('dark_pill.png');
  ok('dark room: popup line any mode, video pill only with the cloak on',`pill pixels ${off} off, ${on} on`);
  assert.deepEqual(t.errors,[],'page errors');
 }finally{await t.context.close();}
}

async function normalScenario(){
 const t=await launch('lit',{}),{p,popup,pop,until,state}=t;
 try{
  await p.waitForTimeout(5000);
  assert.equal((await state()).cloak.light,'ok');
  await pop(()=>popup.check('#cloak'));await until(()=>__smInk.state().config.cloak);await p.waitForTimeout(3000);
  assert.equal((await state()).cloak.light,'ok');assert.ok(await popup.isHidden('#light-note'));
  assert.ok(await p.evaluate(()=>pillPixels(H-34,H-4,0,W))<20,'no pill in a lit room');
  ok('normal light: no warning, no pill');
 }finally{await t.context.close();}
}

try{
 if(wanted('teal'))await pickScenario('teal',TEAL,'teal','green',{persist:true});
 if(wanted('lightblue'))await pickScenario('lightblue',LIGHT_BLUE,'lightBlue','blue',{faint:true,roomWarn:true});
 if(wanted('skin'))await skinScenario();
 if(wanted('dark'))await darkScenario();
 if(wanted('lit'))await normalScenario();
 console.log('perf',JSON.stringify(perf));
 console.log(`PASS ${results.length} checks; screenshots in ${shots}`);
}catch(e){console.error('FAIL',e);process.exitCode=1;}
finally{clearTimeout(kill);server.close();}
