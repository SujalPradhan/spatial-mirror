import {chromium} from 'playwright';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SKIN,video} from './cloak-media.ts';

// Runs the bookmark on a call page with each effect alone and in common combinations, headless and headed, and writes a markdown table.
// Needs a build: MARK_HOST=http://127.0.0.1:47832 npm run build:mark. Environment: BENCH_OUT, BENCH_SECONDS, BENCH_MODES=headless,headed, BENCH_ONLY=name,name, MARK_CHANNEL.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),site=process.env.MARK_OUT||path.join(root,'dist-mark');
const markHost=new URL(process.env.MARK_HOST||'http://127.0.0.1:47832'),markBase=markHost.origin+markHost.pathname.replace(/\/+$/,'');
const bookmark=(await readFile(path.join(site,'bookmark.txt'),'utf8')).trim();
if(!bookmark.includes(`'${markBase}/mark/page.js'`))throw new Error(`bookmark.txt was not built for ${markBase}`);
const SECONDS=Number(process.env.BENCH_SECONDS||10),WARM=Number(process.env.BENCH_WARM||8),MODES=(process.env.BENCH_MODES||'headless,headed').split(',');
const out=process.env.BENCH_OUT||path.join(root,'mark-bench.md');

const SCENARIOS=[
 ['none',{}],['ink',{ink:true}],['teleport',{teleport:true}],['visor',{visor:true}],['cloak',{cloak:true}],['blur',{background:'blur'}],['slides',{background:'slides'}],
 ['ink + blur',{ink:true,background:'blur'}],['ink + visor',{ink:true,visor:true}],['ink + cloak',{ink:true,cloak:true}],
 ['all five',{ink:true,teleport:true,visor:true,cloak:true,background:'blur'}],
 ['object swap',{swap:true}],['ink + object swap',{ink:true,swap:true}],
].filter(([n])=>!process.env.BENCH_ONLY||process.env.BENCH_ONLY.split(',').includes(n));

const call=`<!doctype html><meta charset=utf-8><title>bench call</title><main><video id=v muted playsinline width=480></video></main>
<script>
window.__smInkTest={helloTimeoutMs:30000};
window.go=async()=>{const s=await navigator.mediaDevices.getUserMedia({video:true});const v=document.getElementById('v');v.srcObject=s;await v.play();window.__frames=0;const tick=()=>{window.__frames++;v.requestVideoFrameCallback(tick);};v.requestVideoFrameCallback(tick);return true;};
</script>`;
const callServer=http.createServer((_q,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end(call);});
const TYPES={'.js':'text/javascript','.html':'text/html','.wasm':'application/wasm'};
let served=0;
const markServer=http.createServer(async(req,res)=>{
 const u=new URL(req.url,markHost.origin),prefix=markHost.pathname.replace(/\/+$/,'');
 if(!u.pathname.startsWith(prefix+'/')){res.writeHead(404);res.end();return;}
 try{const body=await readFile(path.join(site,path.normalize(u.pathname.slice(prefix.length))));served+=body.length;res.writeHead(200,{'content-type':TYPES[path.extname(u.pathname)]||'application/octet-stream','access-control-allow-origin':'*'});res.end(body);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>callServer.listen(0,'127.0.0.1',r));
await new Promise(r=>markServer.listen(Number(markHost.port),markHost.hostname,r));
const base=`http://localhost:${callServer.address().port}/`;
const dir=await mkdtemp(path.join(tmpdir(),'sm-bench-'));
const cam=path.join(dir,'camera.y4m');await writeFile(cam,video({cloth:[0,128,128],skin:SKIN},7,9,{hold:'cloth',holdSeconds:10}));

const secs=t=>{const m=/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(t.trim());return m?(+(m[1]||0))*86400+(+(m[2]||0))*3600+(+m[3])*60+parseFloat(m[4]):0;};
/** CPU seconds and resident memory per browser process, by kind, for the process tree under the browser. */
function procs(root){
 const rows=execFileSync('ps',['-axo','pid=,ppid=,time=,rss=,command='],{encoding:'utf8'}).split('\n').map(l=>/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map(m=>({pid:+m[1],ppid:+m[2],cpu:secs(m[3]),rss:+m[4]/1024,cmd:m[5]}));
 const kids=new Map();for(const r of rows){(kids.get(r.ppid)??kids.set(r.ppid,[]).get(r.ppid)).push(r);}
 const mine=new Map(),walk=pid=>{for(const r of kids.get(pid)||[]){mine.set(r.pid,r);walk(r.pid);}};
 const top=rows.find(r=>r.pid===root);if(top)mine.set(top.pid,top);walk(root);
 const kind=c=>/--type=gpu-process/.test(c)?'gpu':/--type=renderer/.test(c)?'renderer':/--type=/.test(c)?'other':'browser';
 return new Map([...mine.values()].map(r=>[r.pid,{cpu:r.cpu,rss:r.rss,kind:kind(r.cmd)}]));
}
const delta=(a,b,ms)=>{
 const t={browser:0,renderer:0,gpu:0,other:0},rss={total:0};
 for(const [pid,x] of b){const y=a.get(pid);if(y)t[x.kind]+=(x.cpu-y.cpu)*1000/ms*100;rss.total+=x.rss;}
 return {...t,total:t.browser+t.renderer+t.gpu+t.other,rssMb:rss.total,gpuSeen:[...b.values()].some(x=>x.kind==='gpu')};
};

/** The main browser process: the one started with this run's camera file and no --type. */
const browserPid=()=>{
 const row=execFileSync('ps',['-axo','pid=,command='],{encoding:'utf8'}).split('\n').find(l=>l.includes(`--use-file-for-fake-video-capture=${cam}`)&&!l.includes('--type='));
 if(!row)throw new Error('browser process not found');
 return Number(row.trim().split(/\s+/)[0]);
};
async function measure(mode,name,config){
 const headed=mode==='headed';
 const browser=await chromium.launch({channel:process.env.MARK_CHANNEL||'chrome',headless:!headed,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${cam}`,'--autoplay-policy=no-user-gesture-required','--mute-audio','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling','--window-size=1280,800']});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:800}});
  await context.addInitScript(cfg=>{try{localStorage.setItem('sm-ink:config',JSON.stringify({teleportLeave:false,guide:false,...cfg}));}catch{}},config);
  const page=await context.newPage();await page.goto(base);
  const cdpNav=await context.newCDPSession(page);await cdpNav.send('Page.navigate',{url:bookmark});await cdpNav.detach();
  await page.waitForFunction(()=>!!document.querySelector('[data-sm-ink-panel]')&&typeof __smInk==='object',null,{timeout:20000});
  const before=served;
  await page.evaluate(()=>go());
  const wantTracker=Boolean(config.ink||config.teleport||config.visor||config.cloak||config.swap||(config.background&&config.background!=='off'));
  if(wantTracker)await page.waitForFunction(()=>__smInk.state().tracker==='ready',null,{timeout:60000});
  await page.waitForTimeout(WARM*1000);
  const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  const pid=browserPid(),p0=procs(pid),m0=await metrics(),f0=await page.evaluate(()=>window.__frames),t0=Date.now();
  const trackerFps=[];
  for(let i=0;i<SECONDS;i++){await page.waitForTimeout(1000);trackerFps.push(await page.evaluate(()=>__smInk.state().fps));}
  const ms=Date.now()-t0,p1=procs(pid),m1=await metrics(),f1=await page.evaluate(()=>window.__frames);
  const frames=f1-f0,task=(m1.TaskDuration-m0.TaskDuration)*1000,script=(m1.ScriptDuration-m0.ScriptDuration)*1000;
  const cpu=delta(p0,p1,ms),heap=await page.evaluate(()=>performance.memory?.usedJSHeapSize/1048576);
  const state=await page.evaluate(()=>__smInk.state());
  return {mode,name,fps:frames*1000/ms,mainMsPerFrame:frames?task/frames:NaN,mainBusy:task/ms*100,scriptMs:frames?script/frames:NaN,trackerFps:trackerFps.reduce((a,b)=>a+b,0)/trackerFps.length,heap,cpu,fetchedMb:(served-before)/1048576,tracker:state.tracker,seg:state.seg?.state};
 }finally{await browser.close().catch(()=>{});}
}

const results=[];
for(const mode of MODES)for(const [name,config] of SCENARIOS){
 try{const r=await measure(mode,name,config);results.push(r);console.log(mode,name,r.fps.toFixed(1)+'fps',r.mainMsPerFrame.toFixed(1)+'ms/frame',r.trackerFps.toFixed(1)+'tfps',r.cpu.total.toFixed(0)+'%cpu');}
 catch(e){console.log(mode,name,'FAILED',e.message.split('\n')[0]);results.push({mode,name,error:e.message.split('\n')[0]});}
}
callServer.close();markServer.close();

const f=(v,d=1)=>Number.isFinite(v)?v.toFixed(d):'-';
let md=`# Bookmark mode benchmark\n\nRun ${new Date().toISOString()} on ${process.platform}/${process.arch}, ${SECONDS} s sampled after ${WARM} s warm-up, one fresh browser per row. Camera: synthetic 480x360 file, not a real webcam.\n\n`;
for(const mode of MODES){
 md+=`## ${mode}\n\n| Effects on | Output fps | Main thread ms/frame | Main thread busy % | Tracker fps | JS heap MB (page) | CPU % all browser procs | Renderers | GPU proc | Browser proc | RSS MB | Fetched MB |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
 for(const r of results.filter(x=>x.mode===mode))md+=r.error?`| ${r.name} | failed: ${r.error} |||||||||||\n`:`| ${r.name} | ${f(r.fps)} | ${f(r.mainMsPerFrame)} | ${f(r.mainBusy,0)} | ${f(r.trackerFps)} | ${f(r.heap,0)} | ${f(r.cpu.total,0)} | ${f(r.cpu.renderer,0)} | ${r.cpu.gpuSeen?f(r.cpu.gpu,0):'n/a'} | ${f(r.cpu.browser,0)} | ${f(r.cpu.rssMb,0)} | ${f(r.fetchedMb)} |\n`;
 md+='\n';
}
md+=`CPU % is CPU time over the sample window from \`ps\` (100 = one full core, so values can pass 100). Main thread figures are the call page's own thread from the DevTools Performance metrics (TaskDuration), divided by output frames. The tracker runs in a cross-origin iframe, so its work shows in the renderer and CPU columns, not in the page's main thread or heap.\n\nNot measurable here: real GPU load. Headless uses a software renderer, so the GPU process column there is CPU rasterising, not a GPU. Headed on this machine shows the GPU process CPU only, not GPU utilisation, power or temperature. Models run on the CPU delegate by design, so a machine with a busy GPU is not tested. The camera is a 480x360 synthetic file, so a real 720p camera costs more per frame. Headed rows depend on window visibility and the OS power state.\n`;
await writeFile(out,md);console.log('written',out);
process.exit(0);
