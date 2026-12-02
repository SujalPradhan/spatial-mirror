import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import {mkdir,mkdtemp,open,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {imagePose} from './hand-fixtures.ts';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),ext=process.env.EXT_DIR||path.join(root,'dist-extension');
const shots=process.env.SHOTS||path.join(tmpdir(),'sm-ink-visor');
await mkdir(shots,{recursive:true});
const nonce='n0nce123',CSP=`script-src 'nonce-${nonce}'; require-trusted-types-for 'script'`;
const call=`<!doctype html><meta charset=utf-8><title>test call</title><video id=v muted playsinline width=320></video>
<script nonce=${nonce}>
window.__smInkTest={helloTimeoutMs:1500};
const v=document.getElementById('v');
window.go=async()=>{const s=await navigator.mediaDevices.getUserMedia({video:true,audio:true});window.stream=s;v.srcObject=s;await v.play();};
window.probe=(fx,fy)=>{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const x=c.getContext('2d');x.drawImage(v,0,0);const d=x.getImageData(Math.round(fx*c.width)-2,Math.round(fy*c.height)-2,5,5).data;let r=0,g=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}const n=d.length/4;return [r/n,g/n,b/n];};
window.scan=(x0,y0,x1,y1,kind)=>{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const x=c.getContext('2d');x.drawImage(v,0,0);const W=c.width,H=c.height,X0=Math.round(x0*W),Y0=Math.round(y0*H),X1=Math.round(x1*W),Y1=Math.round(y1*H);const d=x.getImageData(X0,Y0,X1-X0,Y1-Y0).data;let n=0,sx=0,sy=0;for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2];const hit=kind==='red'?r>150&&g<r*.55&&b<r*.55:r>225&&g>225&&b>225;if(hit){const k=i/4;n++;sx+=X0+k%(X1-X0);sy+=Y0+Math.floor(k/(X1-X0));}}return {n,x:n?sx/n/W:null,y:n?sy/n/H:null};};
window.png=()=>{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);return c.toDataURL('image/png');};
window.solid=()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');const s=c.captureStream(15);setInterval(()=>{x.fillStyle='#00a0a0';x.fillRect(0,0,640,360);},60);return s;};
window.meter=null;
window.level=async(hz,ms=900)=>{
 if(!meter){const a=new AudioContext(),an=a.createAnalyser();an.fftSize=8192;an.smoothingTimeConstant=0;a.createMediaStreamSource(new MediaStream([stream.getAudioTracks()[0]])).connect(an);meter={a,an,f:new Float32Array(an.frequencyBinCount)};}
 await meter.a.resume();
 const bin=Math.round(hz*meter.an.fftSize/meter.a.sampleRate);let tone=0;const end=performance.now()+ms;
 while(performance.now()<end){await new Promise(r=>setTimeout(r,40));meter.an.getFloatFrequencyData(meter.f);let m=0;for(let k=bin-2;k<=bin+2;k++)m=Math.max(m,Math.pow(10,meter.f[k]/20));tone=Math.max(tone,m);}
 return tone;
};
</script>`;
const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});res.end(call);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://localhost:${server.address().port}/`;
const dir=await mkdtemp(path.join(tmpdir(),'sm-ink-visor-'));

// Camera: a yellow room with a green person box, so scene, camera and visor tell apart.
const ROOM=[230,200,0];
const cam=path.join(dir,'camera.y4m');{
 const w=640,h=480,y=Buffer.alloc(w*h),u=Buffer.alloc(w*h/4),v=Buffer.alloc(w*h/4);
 const rgb=(x,r)=>x>=w*.05&&x<w*.95&&r>=h*.04?[0,170,0]:ROOM;
 const yuv=([r,g,b])=>[.299*r+.587*g+.114*b,128-.168736*r-.331264*g+.5*b,128+.5*r-.418688*g-.081312*b].map(n=>Math.max(0,Math.min(255,Math.round(n))));
 for(let r=0;r<h;r++)for(let x=0;x<w;x++)y[r*w+x]=yuv(rgb(x,r))[0];
 for(let r=0;r<h/2;r++)for(let x=0;x<w/2;x++){const c=yuv(rgb(x*2,r*2));u[r*w/2+x]=c[1];v[r*w/2+x]=c[2];}
 const f=await open(cam,'w');await f.write('YUV4MPEG2 W640 H480 F30:1 Ip A1:1 C420jpeg\n');for(let i=0;i<2;i++){await f.write('FRAME\n');await f.write(y);await f.write(u);await f.write(v);}await f.close();
}
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc=b=>{let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
const chunk=(type,data)=>{const t=Buffer.from(type),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([len,t,data,sum]);};
const png=(rgbv,pad=0)=>{
 const w=64,h=48,raw=Buffer.alloc((w*3+1)*h);for(let r=0;r<h;r++)for(let x=0;x<w;x++){const o=r*(w*3+1);raw[o]=0;raw[o+1+x*3]=rgbv[0];raw[o+2+x*3]=rgbv[1];raw[o+3+x*3]=rgbv[2];}
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 const parts=[Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr)];
 if(pad)parts.push(chunk('tEXt',Buffer.concat([Buffer.from('pad\0'),Buffer.alloc(pad,65)])));
 parts.push(chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0)));
 return Buffer.concat(parts);
};
const wav=(hz,sec,rate=44100)=>{
 const n=Math.round(rate*sec),b=Buffer.alloc(44+n*2);
 b.write('RIFF',0);b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*16000),44+i*2);
 return b;
};

const context=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${cam}`,'--autoplay-policy=no-user-gesture-required','--mute-audio']});
await context.addInitScript(()=>{window.__spoken=[];const s=window.speechSynthesis;if(s){s.speak=u=>{window.__spoken.push(u.text);};s.cancel=()=>{};}});
const results=[],ok=(name,detail='')=>{results.push(name);console.log('ok -',name,detail);};
const kill=setTimeout(()=>{console.error('FAIL timed out');process.exit(1);},280000);
try{
 let [worker]=context.serviceWorkers();worker??=await context.waitForEvent('serviceworker');
 const id=new URL(worker.url()).host;
 const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.evaluate(()=>go());
 await p.waitForFunction(()=>__smInk.state().tracker==='ready',null,{timeout:30000});
 const state=()=>p.evaluate(()=>__smInk.state());
 const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);
 const popErrors=[];popup.on('pageerror',e=>popErrors.push(e.message));
 const pop=async fn=>{await popup.bringToFront();await fn();await p.bringToFront();};
 const shot=async name=>writeFile(path.join(shots,name+'.png'),Buffer.from((await p.evaluate(()=>window.png())).split(',')[1],'base64'));

 // Mask 32x24, raw camera orientation: head rows 4..11 (8 cols wide), shoulders rows 12..23.
 const headMask=(shift=0)=>{const m=Array(32*24).fill(0);for(let r=4;r<24;r++){const [a,b]=r<12?[12,20]:[4,28];for(let c=a;c<b;c++){const k=c+shift;if(k>=0&&k<32)m[r*32+k]=255;}}return m;};
 const setMask=async shift=>p.evaluate(m=>{window.__mask=m;},headMask(shift));
 const AS=640/480,HEAD={top:4/24,w:.25},TIP_Y=HEAD.top+.2*AS*HEAD.w;
 const shifted=(h,tx,ty)=>{const t={x:(h[8].x+h[12].x)/2,y:Math.min(h[8].y,h[12].y)};return h.map(q=>({...q,x:q.x+tx-t.x,y:q.y+ty-t.y}));};
 const together=(tx,ty)=>{const h=imagePose('victory',.5,.6);for(const [m,i] of [[11,7],[12,8],[10,6]])h[m]={...h[m],x:h[i].x+.012};return [shifted(h,tx,ty)];};
 const peace=(tx,ty)=>{const h=imagePose('victory',.5,.6);h[8]={...h[8],x:h[8].x-.06};h[7]={...h[7],x:h[7].x-.03};h[12]={...h[12],x:h[12].x+.06};h[11]={...h[11],x:h[11].x+.03};return [shifted(h,tx,ty)];};
 const L=together(.625,TIP_Y),R=together(.375,TIP_Y),FORE=together(.5,TIP_Y+.02),CHEST=together(.375,.6),CHEST_MID=together(.5,.6),PEACE=peace(.375,TIP_Y);
 const feedFor=async(frames,ms)=>{const end=Date.now()+ms;while(Date.now()<end){await p.evaluate(f=>{__smInk.mask(window.__mask,32,24);__smInk.feed(f);},frames);await p.waitForTimeout(33);}};
 const isOn=async()=>(await state()).visor.on;
 const feedUntil=async(frames,pred,ms=3000)=>{const end=Date.now()+ms;while(Date.now()<end){await p.evaluate(f=>{__smInk.mask(window.__mask,32,24);__smInk.feed(f);},frames);if(await pred())return true;await p.waitForTimeout(33);}return false;};
 const sign=async(hands,hold=650)=>{await feedFor(hands,hold);await feedFor([],900);};
 const dist=(c,r)=>Math.hypot(c[0]-r[0],c[1]-r[1],c[2]-r[2]);
 const roomAt=async()=>p.evaluate(()=>probe(.03,.55));
 const scan=(a,b,c,d,k)=>p.evaluate(([a,b,c,d,k])=>window.scan(a,b,c,d,k),[a,b,c,d,k]);
 const VISOR=()=>scan(.05,.27,.95,.42,'red'),BEAM=()=>scan(.06,.27,.34,.4,'red'),CAP=()=>scan(.02,.38,.4,.58,'white');
 const green=c=>c[1]>120&&c[0]<80&&c[2]<80;

 await setMask(0);
 await feedFor([],700);
 const base0=await roomAt();assert.ok(dist(base0,ROOM)<60,'camera room colour at the probe '+JSON.stringify(base0));

 // 1
 assert.equal((await state()).config.visor,false);
 const colour0=(await state()).config.colour;
 await feedFor(L,1500);
 assert.equal(await isOn(),false);assert.ok(dist(await roomAt(),ROOM)<60);
 const colour1=(await state()).config.colour;
 assert.notEqual(colour1,colour0,'with the look off the temple sign is a plain victory pose and changes ink colour (validator for check 6)');
 await feedFor([],700);
 ok('look is off by default and the temple sign does nothing to it');

 // 2
 await pop(()=>popup.check('#visor'));await p.waitForFunction(()=>__smInk.state().config.visor);
 assert.equal(await popup.isVisible('#visor-row'),true);
 await feedFor([],600);
 const box=(await state()).visor.box;assert.ok(box&&Math.abs(box.top-HEAD.top)<.03&&Math.abs(box.w-HEAD.w)<.03&&Math.abs(box.cx-.5)<.03,'head tracked '+JSON.stringify(box));
 assert.ok((await VISOR()).n<30,'no visor before the sign');
 const t0=Date.now();
 assert.ok(await feedUntil(L,isOn,3000),'look came on');
 const held=Date.now()-t0;assert.ok(held>=300&&held<1500,'toggled after the hold, not at once: '+held);
 let s=await state();assert.equal(s.visor.place,'left','place left '+JSON.stringify(s.visor));
 assert.equal(s.visor.active,true);
 await feedFor(L,100);
 const early=await state(),beamEarly=await BEAM();
 await shot('on-early');
 assert.ok(early.visor.since<500,'early sample '+early.visor.since);
 assert.ok(beamEarly.n>150,'beam pixels early '+JSON.stringify(beamEarly));
 await feedFor([],300);
 const capMid=await CAP();assert.ok(capMid.n>200,'caption bubble pixels '+JSON.stringify(capMid));
 await feedFor([],700);
 s=await state();assert.ok(s.visor.since>1100);
 const beamLate=await BEAM(),visorLate=await VISOR();await shot('on-late');
 assert.ok(beamLate.n<20,'beam gone after 1 s '+JSON.stringify(beamLate));
 const eyeY=box.top+s.visor.k*box.w*AS;
 assert.ok(visorLate.n>400,'visor red pixels '+JSON.stringify(visorLate));
 assert.ok(Math.abs(visorLate.y-eyeY)<.04&&Math.abs(visorLate.x-.5)<.04,`visor at the eye line ${JSON.stringify(visorLate)} vs y ${eyeY}`);
 assert.ok(eyeY>HEAD.top&&eyeY<HEAD.top+HEAD.w*AS,'eye line is inside the head box');
 const scene=await roomAt();assert.ok(dist(scene,ROOM)>150,'scene replaces the room '+JSON.stringify(scene));
 const personAt=await p.evaluate(()=>probe(.5,.85));assert.ok(green(personAt),'person stays in front '+JSON.stringify(personAt));
 assert.ok(await feedUntil([],async()=>(await state()).visor.since>3500,4000));
 const capGone=await CAP();assert.ok(capGone.n<30,'caption gone by 3.5 s '+JSON.stringify(capGone));
 assert.equal(await isOn(),true,'look stays on after the caption');
 ok('left temple sign turns the look on: scene, visor on the eye line, beam early and gone by 1 s, caption fades by 3.5 s',`beam ${beamEarly.n}->${beamLate.n}, visor ${visorLate.n}px, caption ${capMid.n}->${capGone.n}`);

 // 3
 await sign(L,650);
 assert.equal(await isOn(),false,'same sign turns it off');
 await feedFor([],500);
 assert.ok(dist(await roomAt(),ROOM)<60,'room returns');assert.ok((await VISOR()).n<30);await shot('off-again');
 assert.ok(await feedUntil(R,isOn,3000));await feedFor(R,100);
 s=await state();assert.equal(s.visor.on,true);assert.equal(s.visor.place,'right','place right');await feedFor([],900);
 await feedFor([],1500);
 assert.ok((await VISOR()).n>400);
 await sign(R,650);assert.equal(await isOn(),false);
 ok('the same sign again turns it off and the room returns; the right temple works too');

 // 4
 await feedUntil(L,isOn,3000);
 const at0=(await state()).visor.since;
 await feedFor(L,2600);
 s=await state();assert.equal(s.visor.on,true,'one long hold does not toggle back off');
 assert.ok(s.visor.since>at0+2000,'the look was not restarted '+JSON.stringify([at0,s.visor.since]));
 await feedFor([],900);await sign(L,650);assert.equal(await isOn(),false);
 ok('a single long hold toggles only once');

 // 5
 await pop(()=>popup.check('#teleport'));await p.waitForFunction(()=>__smInk.state().config.teleport);
 await feedFor([],1500);
 const gone=async v=>p.waitForFunction(v=>__smInk.state().teleport.gone===v,v,{timeout:3000}).catch(async()=>{throw new Error(`expected gone ${v}: ${JSON.stringify((await state()).teleport)}`);});
 await feedFor(FORE,900);await gone(true);
 s=await state();assert.equal(s.visor.on,false,'forehead does not toggle the look');
 await feedFor([],900);await feedFor(FORE,900);await gone(false);assert.equal(await isOn(),false);await feedFor([],900);
 await feedFor(L,900);
 s=await state();assert.equal(s.visor.on,true,'temple toggles the look with teleport on');assert.equal(s.teleport.gone,false,'temple does not teleport');
 await feedFor([],900);await sign(L,650);assert.equal(await isOn(),false);assert.equal((await state()).teleport.gone,false);
 await pop(()=>popup.uncheck('#teleport'));await p.waitForFunction(()=>!__smInk.state().config.teleport);
 await feedFor([],700);await feedFor(FORE,1300);
 s=await state();assert.equal(s.visor.on,false,'forehead with teleport off does nothing');assert.equal(s.visor.place,'forehead','the hand is read as a forehead sign');assert.equal(s.teleport.gone,false);
 ok('forehead teleports and never toggles the look; temple toggles and never teleports; with Teleport off the forehead does nothing');

 // 6
 await feedFor([],900);
 await feedFor(CHEST,1500);assert.equal(await isOn(),false);
 await feedFor(CHEST_MID,1500);assert.equal(await isOn(),false);
 await feedFor(PEACE,1500);assert.equal(await isOn(),false,'spread peace does not toggle');
 await feedFor([],700);
 const cA=(await state()).config.colour;
 await feedFor(PEACE,1500);assert.notEqual((await state()).config.colour,cA,'peace still changes ink colour');
 await feedFor([],700);
 const cB=(await state()).config.colour;
 await feedFor(L,2000);assert.equal(await isOn(),true);
 assert.equal((await state()).config.colour,cB,'the temple sign does not change ink colour');
 await feedFor([],900);await sign(R,650);assert.equal(await isOn(),false);
 assert.equal((await state()).config.colour,cB,'the sign taking the look off does not change ink colour either');
 await feedFor([],700);
 ok('chest-height sign and spread peace never toggle the look; peace still changes ink colour; the temple sign does not');

 // 7
 await feedUntil(L,isOn,3000);await feedFor([],1500);
 const x0=await VISOR();assert.ok(x0.n>400);
 await setMask(4);await feedFor([],900);
 const x1=await VISOR();await shot('moved-a');
 assert.ok(x1.n>300,'visor present after move '+JSON.stringify(x1));
 assert.ok(Math.abs((x1.x-x0.x)+.125)<.03,`lightboard on: head moved right in the raw frame, visor must move left in the mirrored output by .125, got ${x1.x-x0.x}`);
 assert.ok(green(await p.evaluate(x=>probe(x,.45),x1.x)),'a head is under the visor');
 await setMask(-4);await feedFor([],900);
 const x2=await VISOR();
 assert.ok(Math.abs((x2.x-x0.x)-.125)<.03,`other direction ${x2.x-x0.x}`);
 assert.ok(green(await p.evaluate(x=>probe(x,.45),x2.x)),'a head is under the visor');
 await pop(()=>popup.uncheck('#lightboard'));await p.waitForFunction(()=>!__smInk.state().config.lightboard);
 await setMask(0);await feedFor([],900);
 const y0=await VISOR();assert.ok(Math.abs(y0.x-.5)<.04);
 await setMask(4);await feedFor([],900);
 const y1=await VISOR();await shot('moved-b');
 assert.ok(Math.abs((y1.x-y0.x)-.125)<.03,`lightboard off: visor moves with the raw head by .125, got ${y1.x-y0.x}`);
 assert.ok(green(await p.evaluate(x=>probe(x,.45),y1.x)),'a head is under the visor');
 await setMask(0);await feedFor([],900);
 await pop(()=>popup.check('#lightboard'));await p.waitForFunction(()=>__smInk.state().config.lightboard);
 await feedFor([],300);
 ok('the visor follows the head, mirrored with the lightboard and not mirrored without it',`on: ${(x1.x-x0.x).toFixed(3)} / ${(x2.x-x0.x).toFixed(3)}, off: ${(y1.x-y0.x).toFixed(3)}`);
 await sign(L,650);
 assert.equal(await isOn(),false);

 // 8
 await pop(()=>popup.fill('#visor-phrase','Hello there'));await p.waitForFunction(()=>__smInk.state().config.visorPhrase==='Hello there');
 await p.evaluate(()=>{window.__spoken.length=0;});
 await sign(L,650);
 s=await state();assert.equal(s.visor.on,true);assert.deepEqual(await p.evaluate(()=>window.__spoken),['Hello there'],'spoken text '+JSON.stringify(s.visor));
 assert.equal(s.visor.voice,'speech');await feedFor([],500);await shot('phrase');
 await sign(L,650);
 const long='abcdefghij '.repeat(10);
 await pop(()=>popup.fill('#visor-phrase',long));
 const stored=(await state()).config.visorPhrase;assert.ok(stored.length<=60,'popup caps the phrase '+stored.length);
 await popup.evaluate(()=>chrome.storage.session.get('config').then(c=>chrome.storage.session.set({config:{...c.config,visorPhrase:'z'.repeat(100)}})));
 await p.waitForFunction(()=>__smInk.state().config.visorPhrase.length===100);
 await p.evaluate(()=>{window.__spoken.length=0;});await sign(L,650);
 assert.deepEqual(await p.evaluate(()=>window.__spoken),['z'.repeat(60)],'page clamps an over-long phrase to 60');
 await sign(L,650);
 for(const empty of ['','     ']){
  await popup.evaluate(e=>chrome.storage.session.get('config').then(c=>chrome.storage.session.set({config:{...c.config,visorPhrase:e}})),empty);
  await p.waitForFunction(e=>__smInk.state().config.visorPhrase===e,empty);
  await p.evaluate(()=>{window.__spoken.length=0;});await sign(L,650);
  assert.deepEqual(await p.evaluate(()=>window.__spoken),['My team'],'empty phrase falls back: '+JSON.stringify(empty));
  await sign(L,650);
 }
 await pop(()=>popup.fill('#visor-phrase','My team'));
 ok('the phrase is stored, clamped to 60 characters, falls back to My team when empty, and is what is spoken');

 // 9
 const magenta=c=>c[0]>150&&c[2]>150&&c[1]<90;
 await popup.bringToFront();
 await popup.setInputFiles('#visor-image',{name:'bg.png',mimeType:'image/png',buffer:png([255,0,255])});
 await popup.waitForFunction(()=>chrome.storage.local.get('visorAssets').then(a=>!!a.visorAssets?.image));
 assert.ok((await popup.evaluate(()=>chrome.storage.local.get('visorAssets'))).visorAssets.image.startsWith('data:image/png;base64,'));
 await p.bringToFront();await p.waitForFunction(()=>__smInk.state().visor.scene==='custom',null,{timeout:5000});
 await sign(L,650);await feedFor([],700);
 const custom=await p.evaluate(()=>probe(.03,.55));await shot('custom-picture');
 assert.ok(magenta(custom),'custom picture is the backdrop '+JSON.stringify(custom));
 await sign(L,650);
 await pop(()=>popup.click('#visor-image-clear'));
 assert.equal((await popup.evaluate(()=>chrome.storage.local.get('visorAssets'))).visorAssets.image,undefined);
 await p.waitForFunction(()=>__smInk.state().visor.scene==='builtin',null,{timeout:5000});
 await sign(L,650);await feedFor([],500);
 const builtin=await p.evaluate(()=>probe(.03,.55));assert.ok(!magenta(builtin)&&dist(builtin,ROOM)>150,'built-in scene again '+JSON.stringify(builtin));
 await sign(L,650);
 await popup.bringToFront();
 const before=JSON.stringify(await popup.evaluate(()=>chrome.storage.local.get('visorAssets')));
 await popup.setInputFiles('#visor-image',{name:'huge.png',mimeType:'image/png',buffer:Buffer.alloc(3*1024*1024+1000,1)});
 await popup.waitForFunction(()=>/Too big/.test(document.getElementById('visor-note').textContent));
 assert.equal(JSON.stringify(await popup.evaluate(()=>chrome.storage.local.get('visorAssets'))),before,'oversize image was not stored');
 await popup.setInputFiles('#visor-audio',{name:'huge.wav',mimeType:'audio/wav',buffer:Buffer.alloc(3*1024*1024+1000,1)});
 await popup.waitForTimeout(300);
 assert.equal(JSON.stringify(await popup.evaluate(()=>chrome.storage.local.get('visorAssets'))),before,'oversize audio was not stored');
 await popup.setInputFiles('#visor-image',{name:'x.txt',mimeType:'text/plain',buffer:Buffer.from('hi')});
 await popup.waitForFunction(()=>/not an image/.test(document.getElementById('visor-note').textContent));
 await p.bringToFront();
 ok('a custom picture is stored and becomes the backdrop, Clear restores the built-in scene, oversize and non-image files are rejected');

 // 10
 await popup.bringToFront();
 await popup.setInputFiles('#visor-audio',{name:'tone.wav',mimeType:'audio/wav',buffer:wav(1000,1.5)});
 await popup.waitForFunction(()=>chrome.storage.local.get('visorAssets').then(a=>!!a.visorAssets?.audio));
 await p.bringToFront();await p.waitForFunction(()=>__smInk.state().visor.audio,null,{timeout:5000});
 await p.evaluate(()=>level(1000,300));
 const floor=await p.evaluate(()=>level(1000,900));
 assert.equal((await state()).config.duck,true);assert.equal((await state()).config.presenter,'in');
 await p.evaluate(()=>{window.__spoken.length=0;});
 await feedUntil(L,isOn,3000);
 const withDuck=await p.evaluate(()=>level(1000,1300));
 s=await state();assert.equal(s.visor.voice,'clip');assert.deepEqual(await p.evaluate(()=>window.__spoken),[],'no speech when a clip is loaded');
 await feedFor([],1200);await sign(L,650);
 await pop(()=>popup.evaluate(()=>chrome.storage.session.get('config').then(c=>chrome.storage.session.set({config:{...c.config,duck:false}}))));await p.waitForFunction(()=>!__smInk.state().config.duck);
 await feedFor([],300);
 await feedUntil(L,isOn,3000);
 const noDuck=await p.evaluate(()=>level(1000,1300));
 await feedFor([],1200);await sign(L,650);
 assert.ok(withDuck>floor*10&&withDuck>.005,`clip reaches the outgoing track ${JSON.stringify({floor,withDuck})}`);
 assert.ok(withDuck>noDuck*.8,`ducking does not lower the clip ${JSON.stringify({withDuck,noDuck})}`);
 await pop(()=>popup.evaluate(()=>chrome.storage.session.get('config').then(c=>chrome.storage.session.set({config:{...c.config,duck:true}}))));await p.waitForFunction(()=>__smInk.state().config.duck);
 await pop(()=>popup.click('#visor-audio-clear'));
 await p.waitForFunction(()=>!__smInk.state().visor.audio,null,{timeout:5000});
 await p.evaluate(()=>{window.__spoken.length=0;});await sign(L,650);
 s=await state();assert.equal(s.visor.voice,'speech');assert.deepEqual(await p.evaluate(()=>window.__spoken),['My team']);
 await sign(L,650);
 ok('an uploaded 1 kHz clip is heard in the outgoing track at full level past ducking; without a clip speech is used',`silence ${floor.toExponential(2)}, ducked ${withDuck.toExponential(2)}, unducked ${noDuck.toExponential(2)}`);

 // 11
 await pop(()=>popup.click('#backgrounds button[data-background=screen]'));
 await p.evaluate(()=>__smInk.share(solid()));await p.waitForFunction(()=>__smInk.state().share.live);
 await feedFor([],900);
 const teal=c=>c[1]>120&&c[2]>120&&c[0]<60;
 assert.ok(teal(await p.evaluate(()=>probe(.1,.4))),'shared screen is the backdrop');
 await feedFor(L,900);
 s=await state();assert.equal(s.visor.on,true);assert.equal(s.visor.active,false,'no scene over a shared screen');
 await feedFor([],1500);await shot('screen-mode');
 const sc=await p.evaluate(()=>probe(.1,.4));assert.ok(teal(sc),'shared screen still the backdrop '+JSON.stringify(sc));
 const sv=await scan(.55,.55,.99,.9,'red');
 assert.ok(sv.n>40,'visor on the placed presenter '+JSON.stringify(sv));
 assert.ok(sv.x>.65&&sv.y>.6,'visor sits on the presenter in the corner '+JSON.stringify(sv));
 assert.ok((await scan(.02,.12,.5,.5,'red')).n<20,'nothing red elsewhere');
 await feedFor([],900);await sign(L,650);assert.equal(await isOn(),false);
 await feedFor([],500);assert.ok((await scan(.55,.55,.99,.9,'red')).n<20,'visor gone');
 await pop(()=>popup.click('#backgrounds button[data-background=off]'));await p.waitForFunction(()=>__smInk.state().config.background==='off');
 await p.evaluate(()=>__smInk.share(null));
 ok('over a shared screen the screen stays as the backdrop and the visor draws on the placed presenter',`visor ${sv.n}px at ${sv.x.toFixed(2)},${sv.y.toFixed(2)}`);

 // 12
 await p.emulateMedia({reducedMotion:'reduce'});
 await feedFor([],500);
 await feedUntil(L,isOn,3000);
 await feedFor(L,100);
 const rb=await BEAM(),rs=await state();
 assert.ok(dist(await roomAt(),ROOM)>150,'scene instantly '+rs.visor.since);
 assert.ok(rb.n<20,'no beam with reduced motion '+JSON.stringify(rb));
 assert.ok((await VISOR()).n>300,'visor still drawn');
 await shot('reduced');
 await feedFor([],900);await sign(L,650);assert.equal(await isOn(),false);
 await p.emulateMedia({reducedMotion:'no-preference'});
 ok('with reduced motion there is no beam and the look switches at once',`beam ${rb.n}px`);

 // 13
 await feedUntil(L,isOn,3000);await feedFor([],700);
 assert.ok((await VISOR()).n>300);
 await pop(()=>popup.uncheck('#visor'));await p.waitForFunction(()=>!__smInk.state().config.visor);
 await feedFor([],700);
 s=await state();assert.equal(s.visor.on,false);assert.equal(s.visor.box,null);
 assert.ok(dist(await roomAt(),ROOM)<60,'room back');assert.ok((await VISOR()).n<30);
 await feedFor(L,1300);assert.equal(await isOn(),false,'sign inert when the setting is off');
 await pop(()=>popup.check('#visor'));await p.waitForFunction(()=>__smInk.state().config.visor);
 await feedFor([],700);await feedUntil(L,isOn,3000);assert.equal(await isOn(),true,'works again when re-enabled');
 await pop(()=>popup.uncheck('#visor'));
 ok('turning the checkbox off while on removes the look at once and the sign is inert');

 // 14
 await popup.bringToFront();
 const img=png([10,200,10],2900*1024),aud=wav(440,33);
 assert.ok(img.length<3*1024*1024&&aud.length<3*1024*1024,'both under the 3 MB limit '+[img.length,aud.length]);
 await popup.evaluate(()=>chrome.storage.local.remove('visorAssets'));
 await popup.setInputFiles('#visor-image',{name:'big.png',mimeType:'image/png',buffer:img});
 await popup.waitForFunction(()=>chrome.storage.local.get('visorAssets').then(a=>!!a.visorAssets?.image));
 const note0=await popup.textContent('#visor-note');
 await popup.setInputFiles('#visor-audio',{name:'big.wav',mimeType:'audio/wav',buffer:aud});
 await popup.waitForTimeout(1500);
 const both=await popup.evaluate(()=>chrome.storage.local.get('visorAssets'));
 const note1=await popup.textContent('#visor-note');
 assert.ok(both.visorAssets?.image&&both.visorAssets?.audio,`a picture and a clip, each just under 3 MB, can both be kept; stored keys ${Object.keys(both.visorAssets||{})} note "${note1}" (was "${note0}")`);
 ok('a picture and a clip each just under 3 MB are both stored');
 const keep=JSON.stringify(both);
 await popup.evaluate(()=>{chrome.storage.local.set=()=>Promise.reject(new Error('QUOTA_BYTES quota exceeded'));});
 await popup.setInputFiles('#visor-image',{name:'small.png',mimeType:'image/png',buffer:png([200,10,10])});
 await popup.waitForFunction(()=>/could not be saved/.test(document.getElementById('visor-note').textContent));
 assert.equal(JSON.stringify(await popup.evaluate(()=>chrome.storage.local.get('visorAssets'))),keep,'a failed save leaves what was stored untouched');
 ok('a storage failure shows a could not be saved note and stores nothing');

 // 15: a realistic head with the hand and forearm merged into the mask at the temple
 {
  await p.bringToFront();
  const mw=64,mh=48,hw=.22,top=.12,cx=.5,headH=1.3*hw*AS;
  const scene=(side,angle,dy,withHand)=>{
   const base=imagePose('victory',.5,.6);for(const [m,i] of [[11,7],[12,8],[10,6]])base[m]={...base[m],x:base[i].x+.012};
   const wr=base[0],t=(side==='left'?1:-1)*angle*Math.PI/180;
   const rot=base.map(q=>{const x=q.x-wr.x,y=(q.y-wr.y)/AS;return {x:wr.x+x*Math.cos(t)-y*Math.sin(t),y:wr.y+(x*Math.sin(t)+y*Math.cos(t))*AS,z:q.z};});
   const tip={x:(rot[8].x+rot[12].x)/2,y:Math.min(rot[8].y,rot[12].y)},tx=(1-cx)+(side==='left'?-.5:.5)*hw,ty=top+dy*hw*AS;
   const hand=rot.map(q=>({x:q.x+tx-tip.x,y:q.y+ty-tip.y,z:q.z})),raw=hand.map(q=>({...q,x:1-q.x}));
   const xs=raw.map(q=>q.x),ys=raw.map(q=>q.y),b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
   const m=[];for(let r=0;r<mh;r++)for(let c=0;c<mw;c++){
    const fx=(c+.5)/mw,fy=(r+.5)/mh,dx=(fx-cx)/(hw/2),dyy=(fy-top-headH/2)/(headH/2);
    const on=dx*dx+dyy*dyy<=1||(fy>top+headH*1.05&&Math.abs(fx-cx)<hw*1.4)||(withHand&&((fx>=b[0]&&fx<=b[2]&&fy>=b[1]&&fy<=b[3])||(Math.abs(fx-raw[0].x)<.03&&fy>=raw[0].y)));
    m.push(on?255:0);
   }
   return {mask:m,hand:[raw]};
  };
  const run=async(f,pred,ms)=>{const end=Date.now()+ms;while(Date.now()<end){await p.evaluate(a=>{__smInk.mask(a.m,64,48);__smInk.feed(a.h);},{m:f.mask,h:f.hand});if(pred&&await pred())return true;await p.waitForTimeout(33);}return false;};
  const off=async()=>!(await isOn());
  await pop(()=>popup.check('#visor'));await p.waitForFunction(()=>__smInk.state().config.visor);
  for(const [side,angle,dy] of [['left',0,.35],['right',0,.55],['left',90,.55],['right',45,.5]]){
   const clean=scene(side,angle,dy,false),merged=scene(side,angle,dy,true);
   await run({mask:clean.mask,hand:[]},null,700);
   assert.equal(await isOn(),false,'off before the sign');
   assert.ok(await run(merged,isOn,3000),`the look turns on with the hand merged into the mask: ${side} ${angle} ${JSON.stringify((await state()).visor)}`);
   const v=(await state()).visor;
   assert.equal(v.place,side);assert.ok(v.box&&Math.abs(v.box.w-hw)<.04&&Math.abs(v.box.cx-cx)<.03,'head box stays on the real head '+JSON.stringify(v.box));
   await run({mask:clean.mask,hand:[]},null,900);
   assert.ok(await run(merged,off,3000),`the same sign turns it off: ${side} ${angle}`);
   await run({mask:clean.mask,hand:[]},null,900);
  }
  ok('a hand merged into the head mask at the temple, pointing up, diagonal or sideways, on either side, still toggles the look');
  await pop(()=>popup.uncheck('#visor'));
 }

 // 16: an open hand beside the head, the hold ring, the manual toggle and the debug readout
 {
  await pop(()=>popup.check('#visor'));await p.waitForFunction(()=>__smInk.state().config.visor);
  await setMask(0);await feedFor([],700);
  const palmAt=(x,y)=>[imagePose('open',x,y)];
  const PL=palmAt(.625,TIP_Y+.16),PR=palmAt(.375,TIP_Y+.16),PCHEST=palmAt(.625,.8);
  await feedFor(PL,450);
  let s=await state();
  assert.equal(s.visor.on,false,'not at once');assert.ok(s.visor.progress>.2&&s.visor.progress<1,'hold progress shows '+s.visor.progress);
  assert.deepEqual(s.visor.reads,['palm']);
  await shot('palm-holding');
  assert.ok(await feedUntil(PL,isOn,3000),'open hand turns the look on');
  await feedFor([],900);await feedFor(PL,1400);assert.equal(await isOn(),false,'same sign turns it off, once per hold');await feedFor([],900);
  assert.ok(await feedUntil(PR,isOn,3000),'right side too');await feedFor([],900);await feedFor(PR,1400);await feedFor([],900);assert.equal(await isOn(),false);
  await feedFor(PCHEST,1500);assert.equal(await isOn(),false,'open hand at chest height does nothing');
  const colour=(await state()).config.colour;
  await feedFor(PL,300);assert.equal((await state()).config.colour,colour,'open palm does not change ink colour');
  await feedFor([],700);
  ok('an open hand held still beside the head toggles the look on either side, shows hold progress, and does nothing at chest height');

  await pop(()=>popup.click('#visor-toggle'));await p.waitForFunction(()=>__smInk.state().visor.on);await feedFor([],500);
  assert.ok((await VISOR()).n>300,'visor drawn after the manual toggle');await shot('manual-on');
  await pop(()=>popup.click('#visor-toggle'));await p.waitForFunction(()=>!__smInk.state().visor.on);
  await p.bringToFront();await p.keyboard.press('Alt+Shift+V');await p.waitForFunction(()=>__smInk.state().visor.on,null,{timeout:3000});
  await p.keyboard.press('Alt+Shift+V');await p.waitForFunction(()=>!__smInk.state().visor.on,null,{timeout:3000});
  ok('the popup button and Alt+Shift+V toggle the look by hand');

  const dark=()=>p.evaluate(()=>{const c=probe(.455,.15);return c[0]<60&&c[1]<90&&c[2]<60;});
  await feedFor([],300);assert.equal(await dark(),false,'no readout by default');
  await pop(()=>popup.check('#visor-debug'));await p.waitForFunction(()=>__smInk.state().config.visorDebug);
  await feedFor(PL,450);await shot('debug');assert.equal(await dark(),true,'debug readout drawn');
  await pop(()=>popup.uncheck('#visor-debug'));await p.waitForFunction(()=>!__smInk.state().config.visorDebug);
  await feedFor([],900);assert.equal(await dark(),false,'readout gone');
  ok('the gesture debug readout draws only when switched on');
  await pop(()=>popup.uncheck('#visor'));
 }

 assert.deepEqual(errors,[]);assert.deepEqual(popErrors,[]);ok('no page errors');
 console.log('PASS',results.length,'checks; screenshots in',shots);
}finally{clearTimeout(kill);await context.close();server.close();}
