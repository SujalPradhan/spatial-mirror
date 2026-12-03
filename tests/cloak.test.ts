import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CLOAK_COLOURS,CLOAK_PRESETS,GROW_R,backgroundDiff,captureLabel,cleanMask,cloakActive,cloakStatus,cloakStatusText,colourMatch,dilate,erode,grow,medianFrames,open,close,personRegions,resampleAlpha,rgbToHsv,type CloakPreset,type CloakState} from '../extension/cloak-math';
import {DEFAULT_CONFIG} from '../extension/protocol';

type Rgb=[number,number,number];
const shade=(c:Rgb,k:number):Rgb=>[c[0]*k,c[1]*k,c[2]*k];
const toward=(c:Rgb,t:Rgb,k:number):Rgb=>[c[0]+(t[0]-c[0])*k,c[1]+(t[1]-c[1])*k,c[2]+(t[2]-c[2])*k];
const CLOTH:Record<CloakPreset,Rgb>={green:[30,150,60],blue:[30,70,200],red:[200,25,35]};
const match=(c:Rgb,colour:CloakPreset,s?:number)=>colourMatch(c[0],c[1],c[2],colour,s);
const SENS=[0,.25,.5,.75,1];

test('hue and saturation come out right for pure and grey pixels',()=>{
 assert.deepEqual(rgbToHsv(255,0,0),{h:0,s:1,v:1});
 assert.equal(Math.round(rgbToHsv(0,255,0).h),120);assert.equal(Math.round(rgbToHsv(0,0,255).h),240);
 assert.equal(rgbToHsv(128,128,128).s,0);assert.equal(rgbToHsv(0,0,0).v,0);
});

for(const colour of CLOAK_COLOURS){
 test(`${colour} cloth matches its own preset flat, shaded and creased`,()=>{
  const base=CLOTH[colour];
  assert.ok(match(base,colour)>=.99,'flat');
  for(const k of [.45,.6,.8,1])assert.ok(match(shade(base,k),colour)>=.9,`shade ${k}`);
  // A crease catches light (blend toward white) or falls into shadow (dark and slightly desaturated).
  for(const w of [.05,.1,.15,.2])assert.ok(match(toward(base,[255,255,255],w),colour)>=.5,`highlight ${w}`);
  for(const k of [.35,.5])assert.ok(match(toward(shade(base,k),[0,0,0],.1),colour)>=.5,`fold ${k}`);
  for(const s of SENS)assert.ok(match(base,colour,s)>=.99,`sensitivity ${s}`);
 });
 test(`${colour} preset does not match the other cloth colours`,()=>{
  for(const other of CLOAK_COLOURS)if(other!==colour)for(const s of SENS)for(const k of [.4,1])assert.ok(match(shade(CLOTH[other],k),colour,s)<.2,`${other} at ${k} vs ${colour}, sensitivity ${s}`);
 });
}

const SKIN:Rgb[]=[[255,224,189],[255,205,148],[241,194,125],[234,192,134],[224,172,105],[224,172,150],[205,133,63],[198,134,66],[160,107,70],[141,85,36],[112,76,57],[90,60,40],[60,40,30],[214,130,100],[224,150,120],[235,175,150],[214,120,92]];
const WALLS:Rgb[]=[[255,255,255],[250,250,250],[245,235,215],[255,250,240],[230,220,200],[222,184,135],[200,190,175],[180,175,170],[120,120,120]];
const WOOD:Rgb[]=[[139,90,43],[160,100,50],[101,67,33],[193,154,107],[120,72,40],[85,55,30],[205,133,63]];
const WARM:Rgb[]=[[255,140,0],[230,120,30],[255,165,0],[255,105,180],[255,160,180],[255,192,203],[250,128,114],[255,215,0]];
for(const [name,set] of [['skin tones, light to dark',SKIN],['cream and white walls',WALLS],['wood brown',WOOD],['orange, pink and yellow',WARM]] as const){
 test(`${name} are rejected by every preset at every sensitivity`,()=>{
  for(const c of set)for(const colour of CLOAK_COLOURS)for(const s of SENS){
   for(const k of [.6,1])assert.ok(match(shade(c,k),colour,s)<.2,`${c} x${k} vs ${colour} sensitivity ${s}: ${match(shade(c,k),colour,s).toFixed(2)}`);
  }
 });
}
test('red keeps a saturation floor that sensitivity cannot lower below the preset minimum',()=>{
 const p=CLOAK_PRESETS.red;assert.ok(p.satMin>=.5);
 const warmFace:Rgb=[214,130,100];assert.ok(rgbToHsv(...warmFace).s<p.satMin);
 assert.ok(match(warmFace,'red',1)<.05);
 assert.ok(match([200,25,35],'red',0)>.99);
});
test('sensitivity widens what counts as cloth',()=>{
 const edge:Rgb=[30,150,150];
 const lo=match(edge,'green',0),hi=match(edge,'green',1);
 assert.ok(hi>=lo);
 const paleGreen:Rgb=[170,215,185];assert.ok(match(paleGreen,'green',.5)<.5);
});

test('the background gate ignores sensor noise and passes real change',()=>{
 const bg:Rgb=[120,110,100];
 assert.equal(backgroundDiff(120,110,100,...bg),0);
 for(const n of [-8,-5,5,8])assert.equal(backgroundDiff(120+n,110-n,100+n,...bg),0,'noise '+n);
 assert.equal(backgroundDiff(30,150,60,...bg),1);
 assert.ok(backgroundDiff(90,110,100,...bg,1)>backgroundDiff(90,110,100,...bg,0),'a higher sensitivity opens the gate sooner');
 assert.equal(backgroundDiff(60,150,60,...[60,150,60]),0,'cloth in front of the same colour wall is not different');
});

const W=100,H=75;
const rect=(x0:number,y0:number,x1:number,y1:number,w=W,h=H)=>{const m=new Uint8Array(w*h);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)m[y*w+x]=1;return m;};
const or=(...ms:Uint8Array[])=>{const o=new Uint8Array(ms[0].length);for(const m of ms)for(let i=0;i<o.length;i++)o[i]|=m[i];return o;};
const count=(m:Uint8Array)=>m.reduce((a,b)=>a+(b?1:0),0);
const at=(m:Uint8Array,x:number,y:number)=>m[y*W+x];

test('dilate and erode are square, exact and keep their size contract',()=>{
 const dot=rect(50,40,51,41),d=dilate(dot,W,H,2);
 assert.equal(count(d),25);assert.equal(at(d,48,38),1);assert.equal(at(d,52,42),1);assert.equal(at(d,53,40),0);
 const block=rect(30,20,50,40);assert.equal(count(erode(block,W,H,1)),18*18);
 assert.deepEqual(dilate(block,W,H,0),block);
 assert.equal(count(erode(dot,W,H,1)),0);
 assert.equal(count(erode(new Uint8Array(W*H).fill(1),W,H,3)),W*H,'a full frame stays full');
});
test('opening removes specks and closing fills pinholes',()=>{
 const blob=rect(30,20,60,50),speck=rect(80,10,81,11);
 const o=open(or(blob,speck),W,H,1);assert.equal(at(o,80,10),0);assert.equal(count(o),count(blob));
 const holed=blob.slice();holed[35*W+45]=0;holed[36*W+45]=0;
 const c=close(holed,W,H,2);assert.equal(at(c,45,35),1);assert.equal(at(c,45,36),1);assert.equal(count(c),count(blob));
});
test('resampling the person mask picks the right cells and honours the stride',()=>{
 const mw=4,mh=2,data=new Uint8ClampedArray(mw*mh*4);data[(0*mw+3)*4+3]=255;data[(1*mw+0)*4+3]=50;
 const r=resampleAlpha(data,mw,mh,8,4,4,3);
 assert.equal(r[0*8+7],1);assert.equal(r[3*8+0],0,'below the cut');assert.equal(r[0*8+0],0);assert.equal(r[1*8+6],1);
});
test('grow follows connected cloth and nothing else',()=>{
 const cand=or(rect(40,30,50,45),rect(50,35,60,40)),seed=rect(40,30,45,45),limit=new Uint8Array(W*H).fill(1);
 assert.equal(count(grow(cand,seed,limit,W,H)),count(cand));
 const stranger=rect(80,10,90,20);assert.equal(at(grow(or(cand,stranger),seed,limit,W,H),85,15),0);
 assert.equal(count(grow(cand,new Uint8Array(W*H),limit,W,H)),0,'no seed, no cloak');
});

// Person block 40..60 x 20..60 on a 100 wide frame: seed reach 4 px, limit reach 18 px.
const person=rect(40,20,60,60);
const fresh=():CloakState=>({prev:null});
test('person-region rule: cloth on the body is hidden',()=>{
 const cloth=rect(45,30,58,50);
 const m=cleanMask(cloth,person,W,H,fresh());
 assert.equal(at(m,50,40),255);assert.ok(count(m.map(v=>v?1:0))>=count(cloth));
});
test('person-region rule: a cloth held out past the body is hidden whole while connected',()=>{
 const cloth=or(rect(50,30,60,50),rect(60,35,76,45));
 const m=cleanMask(cloth,person,W,H,fresh());
 assert.equal(at(m,70,40),255,'held-out part');assert.equal(at(m,55,40),255);
});
test('person-region rule: cloth beyond the generous limit or disconnected from the body is left alone',()=>{
 const {limit}=personRegions(person,W,H);assert.equal(limit[40*W+77],1);assert.equal(limit[40*W+79],0);
 const far=or(rect(50,30,60,50),rect(60,35,90,45)),m=cleanMask(far,person,W,H,fresh());
 assert.equal(at(m,70,40),255);assert.equal(at(m,85,40),0,'past 18% of the width');
 const apart=rect(68,30,78,45);assert.equal(count(cleanMask(apart,person,W,H,fresh())),0,'a coloured thing not touching the body');
 assert.equal(count(cleanMask(rect(5,5,20,20),person,W,H,fresh())),0,'a coloured thing in the corner');
 assert.equal(count(cleanMask(rect(45,30,58,50),new Uint8Array(W*H),W,H,fresh())),0,'nobody in frame, nothing hidden');
});
test('mask cleanup drops specks, fills holes, thickens the edge and eases over time',()=>{
 const blob=rect(42,30,58,50),noisy=or(blob,rect(70,10,71,11,W,H));noisy[40*W+50]=0;
 const m=cleanMask(noisy,person,W,H,fresh());
 assert.equal(at(m,50,40),255,'hole filled');assert.equal(at(m,70,10),0,'speck gone');
 assert.equal(at(m,42-GROW_R,40),255,'edge thickened');assert.equal(at(m,42-GROW_R-1,40),0);
 const st=fresh();cleanMask(blob,person,W,H,st);
 assert.equal(at(cleanMask(new Uint8Array(W*H),person,W,H,st),50,40),255,'one empty frame does not drop it');
 assert.equal(at(cleanMask(new Uint8Array(W*H),person,W,H,st),50,40),0,'two do');
});

test('the median of 15 frames drops a person who walks through',()=>{
 const n=15,len=8,frames=Array.from({length:n},()=>new Uint8ClampedArray(len).fill(90));
 for(let f=0;f<n;f++)for(let i=0;i<len;i++)frames[f][i]=i%4===3?255:90;
 for(const f of [3,4,5,6,7])frames[f][0]=250;
 const out=new Uint8ClampedArray(len);medianFrames(frames,out);
 assert.equal(out[0],90);assert.equal(out[3],255);
 const part=new Uint8ClampedArray(len).fill(7);medianFrames(frames,part,4,8);assert.equal(part[0],7);assert.equal(part[4],90);
});
test('the capture overlay counts 3, 2, 1, then asks for stillness, then confirms and ends',()=>{
 assert.match(captureLabel(0,null)!,/^Step out of view… 3$/);
 assert.match(captureLabel(1000,null)!,/ 2$/);assert.match(captureLabel(2999,null)!,/ 1$/);
 assert.equal(captureLabel(3000,null),'Hold still…');
 assert.equal(captureLabel(4200,4000),'Room captured');assert.equal(captureLabel(5300,4000),null);
});

test('cloak off is the identity: off by default, never active without being on, a room and a person',()=>{
 assert.equal(DEFAULT_CONFIG.cloak,false);assert.equal(DEFAULT_CONFIG.cloakColour,'green');assert.equal(DEFAULT_CONFIG.cloakCapture,0);
 for(const room of [true,false])for(const body of [true,false])assert.equal(cloakActive(false,room,body),false);
 assert.equal(cloakActive(true,false,true),false);assert.equal(cloakActive(true,true,false),false);assert.equal(cloakActive(true,true,true),true);
 assert.equal(cloakStatus(false,true,true,'countdown'),'off');assert.equal(cloakStatusText('off'),'');
});
test('the popup is told what to do until a room is stored',()=>{
 assert.equal(cloakStatus(true,false,true,'idle'),'needs-background');
 assert.match(cloakStatusText('needs-background'),/Capture empty room/);
 assert.equal(cloakStatus(true,false,true,'countdown'),'countdown');assert.equal(cloakStatus(true,true,true,'capturing'),'capturing');
 assert.equal(cloakStatus(true,true,true,'idle'),'ready');assert.equal(cloakStatus(true,true,false,'idle'),'no-person');
});
