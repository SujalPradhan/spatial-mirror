import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CLOTHS,SKIN,WARM_SKIN,FACE,W,H,video} from './cloak-media.ts';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),ext=process.env.EXT||path.join(root,'dist-extension');
const shots=process.env.SHOTS||path.join(tmpdir(),'sm-ink-cloak');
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
const ORACLE={green:(r,g,b)=>g>r+45&&g>b+35,blue:(r,g,b)=>b>r+60&&b>g+30,red:(r,g,b)=>r>g+110&&r>b+100};
window.phase=()=>{const d=grab(raw),i=(FACE.cy*W+FACE.cx)*4;return d[i+2]<150?'person':'room';};
window.overlay=()=>{const o=grab(v),r=grab(raw),i=(Math.round(H*.12)*W+Math.round(W*.5+80))*4;return (r[i]+r[i+1]+r[i+2]-o[i]-o[i+1]-o[i+2])/3;};
window.keepRoom=()=>{snap.room=grab(raw);return true;};
// Cloth pixels from the camera by plain channel tests, pulled in by 7 px so motion between the two reads cannot reach the edge.
window.metrics=colour=>{
 const inp=grab(raw),out=grab(v),room=snap.room,is=ORACLE[colour],cloth=new Uint8Array(W*H);
 for(let i=0;i<W*H;i++)cloth[i]=is(inp[i*4],inp[i*4+1],inp[i*4+2])?1:0;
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
const allErrors=[];

async function scenario(name,colour,skin,{identity=false,combos=false}={}){
 const dir=await mkdtemp(path.join(tmpdir(),'sm-ink-cloak-'));
 const cam=path.join(dir,'camera.y4m');await writeFile(cam,video({cloth:CLOTHS[colour],skin}));
 const context=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${cam}`,'--autoplay-policy=no-user-gesture-required','--mute-audio']});
 await context.addInitScript(()=>{
  window.__spoken=[];const s=window.speechSynthesis;if(s){s.speak=u=>{window.__spoken.push(u.text);};s.cancel=()=>{};}
  window.Notification=class{static permission='denied';static requestPermission(){return Promise.resolve('denied');}};
  window.AudioContext=window.webkitAudioContext=class{constructor(){this.state='closed';this.destination={};}resume(){return Promise.resolve();}close(){return Promise.resolve();}};
 });
 try{
  let [worker]=context.serviceWorkers();worker??=await context.waitForEvent('serviceworker');
  const id=new URL(worker.url()).host;
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base);await p.evaluate(()=>go());
  await p.waitForFunction(()=>__smInk.state().tracker==='ready',null,{timeout:30000});
  await p.evaluate(()=>__smInk.live());
  const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);
  const pop=async fn=>{await popup.bringToFront();await fn();await p.bringToFront();};
  const state=()=>p.evaluate(()=>__smInk.state());
  const shot=async(page,file)=>writeFile(path.join(shots,file),Buffer.from((await page.evaluate(()=>png())).split(',')[1],'base64'));
  const until=(fn,arg,ms=30000)=>p.waitForFunction(fn,arg,{timeout:ms,polling:100});
  const phase=()=>p.evaluate(()=>phase());
  const waitPerson=()=>until(()=>phase()==='person');
  const waitRoomStart=async()=>{await waitPerson();await until(()=>phase()==='room');};
  // Samples only count while the person is in view; if the loop wraps mid-way, wait for the next person phase and start again.
  const sample=async(n=8,gap=400)=>{
   for(let attempt=0;attempt<4;attempt++){
    if(await phase()==='room'){await waitPerson();await p.waitForTimeout(1800);}
    const out=[];
    for(let i=0;i<n;i++){const m=await p.evaluate(c=>metrics(c),colour);if(m.cloth<1500)break;out.push(m);await p.waitForTimeout(gap);}
    if(out.length===n)return out;
   }
   throw new Error('the person never stayed in view long enough to sample');
  };

  // The mirror flip and the gesture guide are switched off so output and input line up pixel for pixel.
  await pop(async()=>{await popup.uncheck('#lightboard');await popup.uncheck('#guide');});await until(()=>!__smInk.state().config.lightboard&&!__smInk.state().config.guide);
  assert.equal((await state()).config.cloak,false,'cloak starts off');
  await pop(async()=>{assert.equal(await popup.isChecked('#cloak'),false);assert.equal(await popup.isHidden('#cloak-row'),true);});

  // Cloak off: the output is the input, and the cloth is still there.
  await until(()=>phase()==='room');await p.evaluate(()=>keepRoom());
  await waitPerson();await p.waitForTimeout(1200);
  const f0=await p.evaluate(()=>outFrames()),s0=Date.now();
  const off=await sample(6,330);const fpsOff=((await p.evaluate(()=>outFrames()))-f0)*1000/(Date.now()-s0);await shot(p,`${name}_before.png`);
  const offM={frame:mean(off.map(m=>m.frameVsInput)),cloth:mean(off.map(m=>m.cloth)),cloth_vs_input:mean(off.map(m=>m.clothVsInput))};
  assert.ok(offM.cloth>1500,'the oracle finds the cloth in the input '+JSON.stringify(offM));
  assert.ok(offM.frame<3,'cloak off: output equals input '+JSON.stringify(offM));
  assert.ok(offM.cloth_vs_input<3,'cloak off: cloth untouched '+JSON.stringify(offM));
  assert.ok(mean(off.map(m=>m.clothVsRoom))>50,'with the cloak off the cloth region is far from the room, so the erase check can fail '+JSON.stringify(off[0]));
  assert.equal((await state()).cloak.status,'off');
  if(identity)ok('cloak off: output equals input and the cloth is untouched',JSON.stringify(offM));

  // Turn it on with the person out of frame, and the popup says what to do.
  await waitRoomStart();
  await pop(async()=>{
   await popup.check('#cloak');await popup.selectOption('#cloak-colour',colour);
   assert.equal(await popup.isVisible('#cloak-row'),true);
  });
  await until(c=>__smInk.state().config.cloak&&__smInk.state().config.cloakColour===c,colour);
  assert.equal((await state()).cloak.status,'needs-background');
  await popup.waitForFunction(()=>/Capture empty room/.test(document.getElementById('cloak-note').textContent),null,{timeout:5000});
  if(name==='green')await popup.screenshot({path:path.join(shots,'popup_cloak.png')});

  await pop(()=>popup.click('#cloak-capture'));
  await until(()=>__smInk.state().cloak.status==='countdown',null,5000);
  await p.waitForTimeout(1100);
  const pill=await p.evaluate(()=>overlay());
  assert.ok(pill>100,'the countdown pill darkens the outgoing video behind the words, by '+pill.toFixed(0));
  if(name==='green')await shot(p,'countdown.png');
  await until(()=>['capturing','ready'].includes(__smInk.state().cloak.status),null,8000);
  await until(()=>__smInk.state().cloak.status==='ready',null,15000);
  await p.evaluate(()=>keepRoom());
  assert.equal((await state()).cloak.room,true);
  if(name==='green'){
   await popup.waitForFunction(()=>document.getElementById('cloak-capture').textContent==='Recapture',null,{timeout:5000});
   await popup.screenshot({path:path.join(shots,'popup_cloak_ready.png')});
  }

  // The person comes back with the cloth held out and swaying.
  await waitPerson();await p.waitForTimeout(1800);
  const t0=await p.evaluate(()=>outFrames()),started=Date.now();
  const on=await sample(8,350);const fps=((await p.evaluate(()=>outFrames()))-t0)*1000/(Date.now()-started);await shot(p,`${name}_after.png`);
  const m={clothVsRoom:mean(on.map(x=>x.clothVsRoom)),clothGone:mean(on.map(x=>x.clothGone)),worstGone:Math.min(...on.map(x=>x.clothGone)),headVsInput:mean(on.map(x=>x.headVsInput)),worstHead:Math.max(...on.map(x=>x.headVsInput)),headVsRoom:mean(on.map(x=>x.headVsRoom)),cloth:mean(on.map(x=>x.cloth))};
  const st=await state();
  assert.ok(m.cloth>1500,'cloth present '+JSON.stringify(m));
  assert.ok(m.clothVsRoom<15,`${colour} cloth region matches the stored room: mean error ${m.clothVsRoom.toFixed(1)} `+JSON.stringify(m));
  assert.ok(m.clothGone>.9&&m.worstGone>.8,`${colour} cloth erased: ${(m.clothGone*100).toFixed(1)}% of its core, worst frame ${(m.worstGone*100).toFixed(1)}%`);
  assert.ok(m.headVsRoom>20,'the head differs from the room, so the head check means something '+JSON.stringify(m));
  assert.ok(m.headVsInput<6&&m.worstHead<9,`head not erased: error vs input ${m.headVsInput.toFixed(2)} (worst ${m.worstHead.toFixed(2)})`);
  ok(`${name}: cloth region matches the room, head matches the input`,`cloth vs room ${m.clothVsRoom.toFixed(1)}, erased ${(m.clothGone*100).toFixed(1)}%, head vs input ${m.headVsInput.toFixed(2)}, cloak ${st.cloak.ms.toFixed(1)} ms/frame, output ${fps.toFixed(1)} fps with the cloak, ${fpsOff.toFixed(1)} fps without`);
  {
   // The other presets leave this cloth alone.
   const other=colour==='green'?'red':'green';
   await pop(()=>popup.selectOption('#cloak-colour',other));await until(c=>__smInk.state().config.cloakColour===c,other);await p.waitForTimeout(1500);
   const wrong=await sample(4,350),kept=Math.max(...wrong.map(x=>x.clothGone));
   const left=mean(wrong.map(x=>x.clothVsRoom));
   assert.ok(kept<.3&&left>50,`${other} preset must not erase ${colour} cloth: ${(kept*100).toFixed(1)}% close to the room, mean error ${left.toFixed(1)}`);
   await pop(()=>popup.selectOption('#cloak-colour',colour));await until(c=>__smInk.state().config.cloakColour===c,colour);await p.waitForTimeout(1200);
  }
  if(combos){
   // The cloak runs on the camera layer first, so the other effects see a frame with the cloth already gone.
   await pop(()=>popup.click('#backgrounds button[data-background=blur]'));await until(()=>__smInk.state().config.background==='blur');await p.waitForTimeout(1200);
   const blur=await sample(4,350);await shot(p,`${name}_blur.png`);
   const bm=mean(blur.map(x=>x.clothVsRoom));
   assert.ok(bm<30,`cloth gone behind the blur layer too: error vs room ${bm.toFixed(1)}`);
   await pop(()=>popup.check('#teleport'));await until(()=>__smInk.state().config.teleport);await p.waitForTimeout(1500);
   const tele=await sample(4,350);const tm=mean(tele.map(x=>x.clothVsRoom));
   assert.ok(tm<30,`cloak and teleport together: cloth error vs room ${tm.toFixed(1)}`);
   assert.ok((await state()).cloak.status==='ready'&&(await state()).teleport.plate,'both effects active');
   await pop(()=>popup.uncheck('#teleport'));await pop(()=>popup.click('#backgrounds button[data-background=off]'));await until(()=>__smInk.state().config.background==='off'&&!__smInk.state().config.teleport);
   await p.waitForTimeout(800);
   const back=await sample(3,350);assert.ok(mean(back.map(x=>x.clothVsRoom))<15,'back to plain camera: cloth still gone');
   ok(`${name}: cloak composes with blur and with teleport`,`blur error ${bm.toFixed(1)}, teleport error ${tm.toFixed(1)}`);
  }
  allErrors.push(...errors);
  assert.deepEqual(errors,[],name+' page errors');
  return {ms:st.cloak.ms,fps,fpsOff};
 }finally{await context.close();}
}

try{
 const perf={};
 if(wanted('green'))perf.green=await scenario('green','green',SKIN,{identity:true,combos:true});
 if(wanted('blue'))perf.blue=await scenario('blue','blue',SKIN);
 if(wanted('red'))perf.red=await scenario('red','red',SKIN);
 if(wanted('warm')){perf.warm=await scenario('red_warm_skin','red',WARM_SKIN);ok('warm skin next to a red cloth: the face is not erased and the cloth is');}
 ok('no page errors',JSON.stringify(allErrors));
 console.log('perf',JSON.stringify(perf));
 console.log(`PASS ${results.length} checks; screenshots in ${shots}`);
}catch(e){console.error('FAIL',e);process.exitCode=1;}
finally{clearTimeout(kill);server.close();}
