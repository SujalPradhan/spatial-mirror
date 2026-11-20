import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdir,mkdtemp,open,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {imagePose} from './hand-fixtures.ts';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),ext=path.join(root,'dist-extension');
const shots=process.env.SHOTS||path.join(tmpdir(),'sm-ink-teleport');
await mkdir(shots,{recursive:true});
const nonce='n0nce123',CSP=`script-src 'nonce-${nonce}'; require-trusted-types-for 'script'`;
const call=`<!doctype html><meta charset=utf-8><title>test call</title><video id=v muted playsinline width=320></video><button aria-label="Leave call" id=leave>x</button>
<script nonce=${nonce}>
window.__smInkTest={helloTimeoutMs:1500};
const v=document.getElementById('v');window.left=0;document.getElementById('leave').addEventListener('click',()=>{window.left=performance.now();});
window.go=async()=>{const s=await navigator.mediaDevices.getUserMedia({video:true});window.stream=s;v.srcObject=s;await v.play();};
window.probe=(fx,fy)=>{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const x=c.getContext('2d');x.drawImage(v,0,0);const d=x.getImageData(Math.round(fx*c.width)-2,Math.round(fy*c.height)-2,5,5).data;let r=0,g=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}const n=d.length/4;return [r/n,g/n,b/n];};
window.png=()=>{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);return c.toDataURL('image/png');};
window.tone=()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');const s=c.captureStream(15);setInterval(()=>{x.fillStyle='#ff00ff';x.fillRect(0,0,640,360);},60);return s;};
</script>`;
const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});res.end(call);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://localhost:${server.address().port}/`;
const dir=await mkdtemp(path.join(tmpdir(),'sm-ink-teleport-'));
// The camera: a blue room on the left of the raw frame and a red person standing on the right.
const cam=path.join(dir,'camera.y4m');{
 const w=640,h=480,y=Buffer.alloc(w*h),u=Buffer.alloc(w*h/4),v=Buffer.alloc(w*h/4);
 for(let r=0;r<h;r++)for(let x=0;x<w;x++)y[r*w+x]=x>=w/2?81:41;
 for(let r=0;r<h/2;r++)for(let x=0;x<w/2;x++){const red=x>=w/4;u[r*w/2+x]=red?90:240;v[r*w/2+x]=red?240:110;}
 const f=await open(cam,'w');await f.write('YUV4MPEG2 W640 H480 F30:1 Ip A1:1 C420jpeg\n');for(let i=0;i<2;i++){await f.write('FRAME\n');await f.write(y);await f.write(u);await f.write(v);}await f.close();
}
const context=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${cam}`,'--autoplay-policy=no-user-gesture-required']});
const results=[],ok=(name,detail='')=>{results.push(name);console.log('ok -',name,detail);};
const kill=setTimeout(()=>{console.error('FAIL timed out');process.exit(1);},150000);
try{
 let [worker]=context.serviceWorkers();worker??=await context.waitForEvent('serviceworker');
 const id=new URL(worker.url()).host;
 const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.evaluate(()=>go());
 await p.waitForFunction(()=>__smInk.state().tracker==='ready',null,{timeout:30000});
 const state=()=>p.evaluate(()=>__smInk.state());
 const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);
 const pop=async fn=>{await popup.bringToFront();await fn();await p.bringToFront();};
 const shot=async name=>writeFile(path.join(shots,name+'.png'),Buffer.from((await p.evaluate(()=>png())).split(',')[1],'base64'));
 // The person fills the right half of the frame; the left half is the room.
 const half=Array.from({length:12*16},(_,i)=>i%16>=8?255:0);
 const mask=async()=>{await p.evaluate(b=>__smInk.mask(b),half);};
 const together=y=>{const h=imagePose('victory',.5,y);for(const [m,i] of [[11,7],[12,8],[10,6]])h[m]={...h[m],x:h[i].x+.012};return [h];};
 const peace=y=>{const h=imagePose('victory',.5,y);h[8]={...h[8],x:h[8].x-.06};h[7]={...h[7],x:h[7].x-.03};h[12]={...h[12],x:h[12].x+.06};h[11]={...h[11],x:h[11].x+.03};return [h];};
 const feedFor=async(frames,ms)=>{const end=Date.now()+ms;while(Date.now()<end){await p.evaluate(f=>{__smInk.mask(window.__half);__smInk.feed(f);},frames);await p.waitForTimeout(33);}};
 await p.evaluate(h=>{window.__half=h;},half);
 const gone=async v=>p.waitForFunction(v=>__smInk.state().teleport.gone===v,v,{timeout:3000}).catch(async()=>{throw new Error(`expected gone ${v}: ${JSON.stringify((await state()).teleport)}`);});
 const settle=()=>p.waitForTimeout(700);
 // The output is mirrored, so the person shows on the left and the room on the right.
 const red=c=>c[0]>150&&c[2]<110,blue=c=>c[2]>150&&c[0]<110;
 const sides=async()=>({person:await p.evaluate(()=>probe(.15,.4)),room:await p.evaluate(()=>probe(.85,.4))});
 assert.equal((await state()).config.teleport,false);
 assert.equal(await popup.isHidden('#leave-row'),true);
 await mask();await feedFor(together(.6),1200);
 assert.equal((await state()).teleport.gone,false);
 ok('Teleport is off by default and the sign does nothing');

 await pop(()=>popup.check('#teleport'));await p.waitForFunction(()=>__smInk.state().config.teleport);
 assert.equal(await popup.isVisible('#leave-row'),true);
 await feedFor([],1500);
 const present=await sides();await shot('present');
 assert.ok(red(present.person)&&blue(present.room),'person in shot over the room '+JSON.stringify(present));
 assert.ok((await state()).teleport.plate,'the empty room is being built while the person is in shot');
 ok('turning Teleport on in the popup shows the leave option and starts building the empty room');

 await feedFor(together(.6),250);assert.equal((await state()).teleport.gone,false,'not before the hold time');
 await feedFor(together(.6),400);await gone(true);
 await feedFor(together(.6),250);await shot('vanishing');
 await feedFor(together(.6),1500);assert.equal((await state()).teleport.gone,true,'still gone while the same hold continues');
 ok('a single long hold teleports once');
 await feedFor([],700);
 const away=await sides();await shot('gone');
 assert.ok(blue(away.person)&&blue(away.room),'where the person stood now shows room colour '+JSON.stringify(away));
 ok('holding two fingers together at the head for about 0.4 s makes the person vanish, leaving the room',JSON.stringify(away));

 await feedFor([],600);await feedFor(together(.6),700);await gone(false);await feedFor([],800);
 const back=await sides();await shot('back');
 assert.ok(red(back.person),'the person is back '+JSON.stringify(back));
 ok('the same sign brings the person back');

 const colour=(await state()).config.colour;
 await feedFor(peace(.6),1500);
 let s=await state();assert.equal(s.teleport.gone,false,'peace sign does not teleport');
 assert.notEqual(s.config.colour,colour,'peace sign still changes ink colour');
 const colour2=s.config.colour;await feedFor([],300);
 await feedFor(together(.6),700);await gone(true);await feedFor(together(.6),600);
 assert.equal((await state()).config.colour,colour2,'the teleport sign does not change ink colour');
 await feedFor([],600);await feedFor(together(.6),700);await gone(false);await feedFor([],300);
 await feedFor(together(.98),1500);assert.equal((await state()).teleport.gone,false,'sign held at the chest');
 ok('a spread peace sign still changes ink colour and never teleports; the sign at chest height does nothing');

 await p.emulateMedia({reducedMotion:'reduce'});
 await feedFor(together(.6),700);await gone(true);
 const cut=await sides();assert.ok(blue(cut.person),'gone straight away '+JSON.stringify(cut));
 await feedFor([],600);await feedFor(together(.6),700);await gone(false);await feedFor([],300);
 await p.emulateMedia({reducedMotion:'no-preference'});
 ok('reduced motion cuts straight to the empty room');

 await pop(()=>popup.click('#backgrounds button[data-background=blur]'));await p.waitForFunction(()=>__smInk.state().config.background==='blur');
 await feedFor([],600);assert.ok(red((await sides()).person),'person in front of the blur');
 await feedFor(together(.6),700);await gone(true);await feedFor([],800);const blurOut=await sides();await shot('blur-gone');
 assert.ok(blue(blurOut.person),'blurred room where the person stood '+JSON.stringify(blurOut));
 await feedFor(together(.6),700);await gone(false);
 await pop(()=>popup.click('#backgrounds button[data-background=off]'));await p.waitForFunction(()=>__smInk.state().config.background==='off');
 ok('with a blurred background the person vanishes into a blurred empty room');

 await pop(()=>popup.uncheck('#ink'));await p.waitForFunction(()=>!__smInk.state().config.ink);
 await feedFor([],600);await feedFor(together(.6),700);await gone(true);
 await feedFor([],600);await feedFor(together(.6),700);await gone(false);
 await pop(()=>popup.check('#ink'));await p.waitForFunction(()=>__smInk.state().config.ink);
 ok('Teleport works with ink turned off');

 await feedFor([],600);await feedFor(together(.6),700);await gone(true);
 await feedFor([],2200);assert.equal(await p.evaluate(()=>window.left),0,'leave is off by default');
 await feedFor(together(.6),700);await gone(false);
 await pop(()=>popup.check('#teleport-leave'));await p.waitForFunction(()=>__smInk.state().config.teleportLeave);
 await feedFor([],600);await feedFor(together(.6),700);await gone(true);
 await feedFor([],600);await feedFor(together(.6),700);await gone(false);
 await feedFor([],1500);assert.equal(await p.evaluate(()=>window.left),0,'coming back within 1.5 s cancels the leave');
 await feedFor(together(.6),700);await gone(true);const outAt=await p.evaluate(()=>performance.now());
 await p.waitForFunction(()=>window.left>0,null,{timeout:4000});
 const after=await p.evaluate(t=>window.left-t,outAt);
 assert.ok(after>1000&&after<2200,'clicked about 1.5 s later: '+after);
 ok('Leave the call clicks the call page\'s Leave call button 1.5 s after vanishing, and coming back first cancels it',`${Math.round(after)} ms`);
 await p.evaluate(()=>{window.left=0;});await feedFor([],600);await feedFor(together(.6),700);await gone(false);
 await pop(()=>popup.uncheck('#teleport-leave'));

 const pink=c=>c[0]>180&&c[2]>180&&c[1]<90;
 await pop(()=>popup.click('#backgrounds button[data-background=screen]'));
 await p.evaluate(()=>__smInk.share(tone()));await p.waitForFunction(()=>__smInk.state().share.live);
 await feedFor([],600);
 assert.ok(!pink(await p.evaluate(()=>probe(.63,.8))),'presenter in over the screen');
 await feedFor(together(.6),700);await p.waitForFunction(()=>__smInk.state().config.presenter==='out');
 await p.waitForTimeout(250);await shot('screen-vanishing');await feedFor([],700);
 {const c=await p.evaluate(()=>probe(.63,.8));assert.ok(pink(c),'only the shared screen is left '+JSON.stringify(c));}await shot('screen-gone');
 assert.equal((await state()).teleport.gone,false,'screen mode uses presenter out, not the empty room');
 await feedFor(together(.6),700);await p.waitForFunction(()=>__smInk.state().config.presenter==='in');await feedFor([],700);
 assert.ok(!pink(await p.evaluate(()=>probe(.63,.8))),'presenter back');
 await popup.bringToFront();await popup.waitForFunction(()=>document.getElementById('presenter').textContent==='You: In');await p.bringToFront();
 ok('over a shared screen the sign pops the presenter out and in, kept in sync with the popup');
 await p.evaluate(()=>__smInk.share(null));

 await pop(()=>popup.uncheck('#teleport'));await p.waitForFunction(()=>!__smInk.state().config.teleport);
 await feedFor([],600);await feedFor(together(.6),1200);assert.equal((await state()).teleport.gone,false);
 ok('turning Teleport off stops the sign');

 assert.deepEqual(errors,[]);ok('no page errors');
 console.log('PASS',results.length,'checks; screenshots in',shots);
}finally{clearTimeout(kill);await context.close();server.close();}
