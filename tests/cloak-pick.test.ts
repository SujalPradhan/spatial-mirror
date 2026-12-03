import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CLOAK_CHOICES,CLOAK_LABELS,CLOAK_PRESETS,colourMatch,candidates,faintCounts,isFaint,isSkinLike,latch,lightLevel,darkSet,darkClear,pickBox,pickCloth,pickLabel,pickNote,pickText,plateOverlap,resampleAlpha,skinOverlap,type ColourRange,type Latch} from '../extension/cloak-math';
import {DEFAULT_CONFIG} from '../extension/protocol';
import {SKIN,WARM_SKIN} from './cloak-media';

type Rgb=[number,number,number];
const shade=(c:Rgb,k:number):Rgb=>[c[0]*k,c[1]*k,c[2]*k];
const toward=(c:Rgb,t:Rgb,k:number):Rgb=>[c[0]+(t[0]-c[0])*k,c[1]+(t[1]-c[1])*k,c[2]+(t[2]-c[2])*k];
const SKINS:Rgb[]=[[255,224,189],[255,205,148],[241,194,125],[234,192,134],[224,172,105],[224,172,150],[205,133,63],[198,134,66],[160,107,70],[141,85,36],[112,76,57],[90,60,40],[60,40,30],[214,130,100],[224,150,120],[235,175,150],[214,120,92],SKIN,WARM_SKIN];
const WALLS:Rgb[]=[[255,255,255],[250,250,250],[245,235,215],[255,250,240],[230,220,200],[222,184,135],[200,190,175],[180,175,170],[120,120,120]];
const WOOD:Rgb[]=[[139,90,43],[160,100,50],[101,67,33],[193,154,107],[120,72,40],[85,55,30],[205,133,63]];
const WARM:Rgb[]=[[255,140,0],[230,120,30],[255,165,0],[255,105,180],[255,160,180],[255,192,203],[250,128,114],[255,215,0]];
const CLOTHS:Record<string,Rgb>={olive:[85,107,47],teal:[0,128,128],forest:[34,100,50],lime:[150,230,40],lightBlue:[150,180,210],sky:[135,190,235],navy:[20,35,110],green:[30,150,60],blue:[30,70,200],red:[200,25,35],magenta:[205,30,60],purple:[110,40,160]};

// Deterministic noise so the patches look like a sensor, not a flat fill.
let seed=7;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const clamp=(v:number)=>Math.max(0,Math.min(255,v));
const W=80,H=60,BOX=pickBox(W,H);
function frame(fill:(x:number,y:number)=>Rgb,noise=4){
 const d=new Uint8ClampedArray(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const c=fill(x,y),n=(rnd()-.5)*noise,i=(y*W+x)*4;d[i]=clamp(c[0]+n);d[i+1]=clamp(c[1]+n);d[i+2]=clamp(c[2]+n);d[i+3]=255;}
 return d;
}
const inBox=(x:number,y:number)=>x>=BOX.x&&x<BOX.x+BOX.w&&y>=BOX.y&&y<BOX.y+BOX.h;
const WALL:Rgb=[222,205,178];
/** A cloth in the box with folds: a shading wave, a few dark creases and bright highlights. */
const cloth=(c:Rgb)=>frame((x,y)=>inBox(x,y)?shade(c,Math.max(.45,Math.min(1,.8+.2*Math.sin(x*.4+y*.25)-(Math.sin(x*.2-y*.3)>.9?.3:0)))):WALL);
const mustPick=(rgba:Uint8ClampedArray)=>{const r=pickCloth(rgba,W,H,BOX);assert.ok(r.ok,JSON.stringify(r));return r as Extract<typeof r,{ok:true}>;};
const match=(c:Rgb,range:ColourRange,s?:number)=>colourMatch(c[0],c[1],c[2],'custom',s,range);

test('custom is a colour choice with a label and the presets are unchanged',()=>{
 assert.deepEqual([...CLOAK_CHOICES],['green','blue','red','custom']);assert.equal(CLOAK_LABELS.custom,'Custom (picked)');
 assert.deepEqual(CLOAK_PRESETS.green,{centre:125,half:35,sat:.35,satMin:.22,val:.16});
 assert.deepEqual(CLOAK_PRESETS.blue,{centre:225,half:30,sat:.4,satMin:.25,val:.16});
 assert.deepEqual(CLOAK_PRESETS.red,{centre:0,half:8,sat:.62,satMin:.55,val:.2});
 assert.equal(DEFAULT_CONFIG.cloakCustom,null);assert.equal(DEFAULT_CONFIG.cloakPick,0);
 assert.equal(colourMatch(30,150,60,'custom'),0,'custom with no stored range matches nothing');
 const px=new Uint8ClampedArray([30,150,60,255]),bg=new Uint8ClampedArray([200,200,200,255]);
 assert.equal(candidates(px,bg,1,1,{colour:'custom',sensitivity:.5})[0],0);
 assert.equal(candidates(px,bg,1,1,{colour:'custom',sensitivity:.5,custom:{centre:130,half:30,sat:.3,satMin:.2,val:.12}})[0],1);
});

test('skin tones are skin-like, strong cloth colours are not',()=>{
 for(const c of SKINS)assert.ok(isSkinLike(...c),`skin ${c}`);
 for(const name of ['teal','forest','lime','sky','navy','green','blue','red','magenta','purple','lightBlue','olive'])for(const k of [.5,1])assert.ok(!isSkinLike(...shade(CLOTHS[name],k)),`${name} x${k}`);
});

for(const name of ['olive','teal','forest','lime','lightBlue','sky','navy','green','blue','red','magenta','purple']){
 test(`pick ${name}: the range keys the cloth shaded .45 to 1, folded and lit, and leaves skin, walls, wood and warm tones`,()=>{
  const c=CLOTHS[name],r=mustPick(cloth(c)),range=r.range;
  for(const k of [.45,.6,.8,1])assert.ok(match(shade(c,k),range)>=.5,`shade ${k}: ${match(shade(c,k),range).toFixed(2)} ${JSON.stringify(range)}`);
  for(const w of [.05,.1])assert.ok(match(toward(c,[255,255,255],w),range)>=.5,`highlight ${w}`);
  for(const [label,set] of [['skin',SKINS],['wall',WALLS],['wood',WOOD],['warm',WARM]] as const)for(const t of set)for(const k of [.6,1])for(const s of [.25,.5,.75])assert.ok(match(shade(t,k),range,s)<.5,`${label} ${t} x${k} sens ${s}: ${match(shade(t,k),range,s).toFixed(2)} ${JSON.stringify(range)}`);
  assert.equal(r.stats.faint,rgbSat(c)<.3,'faint only for washed colours');
 });
}
const rgbSat=(c:Rgb)=>(Math.max(...c)-Math.min(...c))/Math.max(...c);

test('a red cloth that wraps zero degrees is picked round the circle',()=>{
 const wrap=frame((x,y)=>{if(!inBox(x,y))return WALL;const t=((x+y)%6)/6;return t<.5?[200,25,45]:[205,35,25];});
 const r=mustPick(wrap),{centre,half}=r.range;
 assert.ok(centre>=340||centre<=15,`centre ${centre}`);assert.ok(half>=10&&half<=40);
 for(const c of [[200,25,45],[205,35,25],[200,25,35]] as Rgb[])assert.ok(match(c,r.range)>=.5,String(c));
 assert.ok(match([30,150,60],r.range)<.1&&match([30,70,200],r.range)<.1);
 const mixed=frame((x,y)=>inBox(x,y)?(x%2?[205,30,60]:[205,25,35]):WALL),m=mustPick(mixed);
 assert.ok(match([205,30,60],m.range)>=.5&&match([205,25,35],m.range)>=.5,'a band across zero keeps both sides');
});

const NEUTRAL:Rgb[]=[[0,0,0],[255,255,255],[128,128,128],[200,200,200],[240,240,238],[90,90,92],[30,30,30],[250,252,255]];
for(const [name,c] of [['washed blue',[170,190,215]],['pastel green',[170,215,185]]] as [string,Rgb][])for(const noise of [3,6,10])test(`pick ${name} with noise ${noise}: nearly the whole cloth matches and nothing else does`,()=>{
 const patch=frame((x,y)=>inBox(x,y)?shade(c,.6+.4*(.5+.5*Math.sin(x*.4+y*.25))):WALL,noise*2),r=mustPick(patch);
 let n=0,hit=0;for(let y=BOX.y;y<BOX.y+BOX.h;y++)for(let x=BOX.x;x<BOX.x+BOX.w;x++){const i=(y*W+x)*4;n++;if(colourMatch(patch[i],patch[i+1],patch[i+2],'custom',.5,r.range)>=.5)hit++;}
 assert.ok(hit/n>=.9,`${(hit/n*100).toFixed(0)}% matched ${JSON.stringify(r.range)}`);
 for(const [label,set] of [['skin',SKINS],['wall',WALLS],['wood',WOOD],['warm',WARM],['neutral',NEUTRAL]] as const)for(const t of set)for(const k of [.6,1])assert.ok(match(shade(t,k),r.range)<.5,`${label} ${t} x${k}: ${match(shade(t,k),r.range).toFixed(2)} ${JSON.stringify(r.range)}`);
});

test('range shape: half width, floors and clamps',()=>{
 const r=mustPick(cloth(CLOTHS.teal)).range;
 assert.ok(r.half>=10&&r.half<=40);assert.ok(r.sat>=.18&&r.sat<=.6);assert.ok(r.satMin>=.15&&r.satMin<=r.sat);assert.ok(r.val>=.08&&r.val<=.2);
 assert.ok(Math.abs(r.centre-180)<8,String(r.centre));
 const faint=mustPick(cloth(CLOTHS.lightBlue));assert.ok(faint.stats.faint&&faint.range.sat<.3);
 assert.ok(!mustPick(cloth(CLOTHS.teal)).stats.faint);
});

test('failures: skin, grey, white, black and an unclear box say why',()=>{
 const why=(rgba:Uint8ClampedArray)=>{const r=pickCloth(rgba,W,H,BOX);return r.ok?'ok':r.reason;};
 for(const s of [SKIN,WARM_SKIN,[255,224,189],[141,85,36]] as Rgb[])assert.equal(why(frame((x,y)=>inBox(x,y)?s:WALL)),'skin',String(s));
 for(const g of [[128,128,128],[245,245,245],[20,20,20],[200,200,205]] as Rgb[])assert.equal(why(frame((x,y)=>inBox(x,y)?g:WALL)),'grey',String(g));
 assert.notEqual(why(frame(()=>WALL)),'ok','a box of beige wall is refused');
 assert.equal(why(frame(()=>[240,240,238])),'grey','a box of white wall is too neutral to key');
 const COOL:Rgb=[196,202,208],thirdCloth=frame((x,y)=>inBox(x,y)?(x<BOX.x+BOX.w*.25?CLOTHS.teal:COOL):WALL);
 assert.equal(why(thirdCloth),'unclear','a quarter of a cloth in the box');
 const patchwork=frame((x,y)=>inBox(x,y)?([CLOTHS.red,CLOTHS.blue,CLOTHS.green,CLOTHS.magenta] as Rgb[])[(x>>2)%4]:WALL);
 assert.equal(why(patchwork),'unclear','many colours at once');
 assert.equal(why(frame((x,y)=>inBox(x,y)?[235,170,140]:WALL)),'skin','salmon pink reads as skin');
 assert.equal(why(frame((x,y)=>inBox(x,y)?[240,120,20]:WALL)),'skin','an orange whose range would eat skin tones is refused');
 const half=frame((x,y)=>inBox(x,y)?(y<BOX.y+BOX.h*.3?SKIN:CLOTHS.teal):WALL);
 assert.equal(why(half),'ok','a third skin, the rest cloth still picks the cloth from the kept pixels');
 assert.ok(match(SKIN,(mustPick(half)).range)<.1);
});

test('skin overlap fails a range that would eat a face',()=>{
 const w=60,h=40,box={x:20,y:12,w:20,h:16},rgba=new Uint8ClampedArray(w*h*4),person=new Uint8Array(w*h);
 const put=(x:number,y:number,c:Rgb)=>{const i=(y*w+x)*4;rgba[i]=c[0];rgba[i+1]=c[1];rgba[i+2]=c[2];rgba[i+3]=255;};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){put(x,y,[222,205,178]);const body=Math.abs(x-30)<18&&y>5;if(body)person[y*w+x]=1;
  if(body)put(x,y,[30,40,80]);
  if(Math.hypot(x-30,y-9)<6){put(x,y,SKIN);person[y*w+x]=1;}
  if(x>=box.x&&x<box.x+box.w&&y>=box.y&&y<box.y+box.h)put(x,y,CLOTHS.teal);}
 const wide:ColourRange={centre:25,half:40,sat:.2,satMin:.15,val:.1},teal=mustPickRange(CLOTHS.teal);
 assert.ok(skinOverlap(wide,rgba,person,w,h,box)>.03,'a wide warm range hits the face: '+skinOverlap(wide,rgba,person,w,h,box));
 assert.ok(skinOverlap(teal,rgba,person,w,h,box)<=.03);
 assert.equal(skinOverlap(wide,rgba,new Uint8Array(w*h),w,h,box),0,'no person, no overlap');
});
const mustPickRange=(c:Rgb)=>mustPick(cloth(c)).range;

test('plate overlap warns when the room has the colour',()=>{
 const range=mustPickRange(CLOTHS.sky),room=(window:boolean)=>{const d=new Uint8ClampedArray(100*75*4);for(let i=0;i<d.length;i+=4){const x=(i/4)%100,y=Math.floor(i/4/100),win=window&&x<30&&y<40;d[i]=win?170:214;d[i+1]=win?205:196;d[i+2]=win?235:172;d[i+3]=255;}return d;};
 assert.ok(plateOverlap(range,room(true))>.03,String(plateOverlap(range,room(true))));
 assert.equal(plateOverlap(range,room(false)),0);
 assert.equal(plateOverlap(range,new Uint8ClampedArray(0)),0);
});

test('pick texts and notes',()=>{
 const t=(reason:'unclear'|'skin'|'grey'|'busy')=>pickText({ok:false,reason});
 assert.equal(t('unclear'),"Couldn't see one clear colour in the box. Fill the box with the cloth.");
 assert.equal(t('skin'),'That looks like skin or a bare wall. Fill the box with the cloth.');
 assert.equal(t('grey'),'That cloth is too grey to key. Use a strongly coloured one.');
 const range=mustPickRange(CLOTHS.teal),stats={kept:1,sat:.9,val:.7,spread:3,faint:false};
 assert.equal(pickText({ok:true,range,stats}),'Cloth colour picked');
 assert.equal(pickText({ok:true,range,stats:{...stats,faint:true}}),'Colour looks faint. Add light in front of you.');
 assert.equal(t('busy'),'Finish the room capture, then pick again.');
 assert.equal(pickNote(undefined),'');assert.equal(pickNote({state:'failed',reason:'skin'}),t('skin'));
 assert.equal(pickNote({state:'done',warn:'Parts of your room are this colour too.'}),'Cloth colour picked. Parts of your room are this colour too.');
 assert.equal(pickLabel(0,{state:'countdown'},0),'Hold your cloth in the box… 3');assert.equal(pickLabel(2100,{state:'countdown'},0),'Hold your cloth in the box… 1');
 assert.equal(pickLabel(3100,{state:'sampling'},0),'Hold still…');
 assert.equal(pickLabel(0,{state:'done'},500),'Cloth colour picked');assert.equal(pickLabel(0,{state:'done'},1300),null);
 assert.equal(pickLabel(0,{state:'failed',reason:'grey'},2000),t('grey'));assert.equal(pickLabel(0,{state:'failed',reason:'grey'},3100),null);
});

test('light level: dark frames are flagged and normal ones are not, with hysteresis and a hold time',()=>{
 const flat=(v:number)=>new Uint8ClampedArray(64*48*4).fill(v);
 assert.ok(Math.abs(lightLevel(flat(100))-100)<.01);assert.equal(lightLevel(new Uint8ClampedArray(0)),0);
 const room=new Uint8ClampedArray(64*48*4);for(let i=0;i<room.length;i+=4){room[i]=214;room[i+1]=196;room[i+2]=172;room[i+3]=255;}
 const dim=room.map((v,i)=>(i&3)===3?v:v*.25) as unknown as Uint8ClampedArray;
 assert.ok(lightLevel(room)>150&&darkClear(lightLevel(room)));assert.ok(darkSet(lightLevel(dim)),String(lightLevel(dim)));
 const s:Latch={on:false,since:null};let t=0;
 const feed=(level:number,ms:number)=>{for(const end=t+ms;t<end;t+=100)latch(s,darkSet(level),darkClear(level),t);return s.on;};
 assert.equal(feed(120,3000),false);assert.equal(feed(40,1200),false,'not yet 1.5 s');assert.equal(feed(40,600),true,'now it is');
 assert.equal(feed(60,3000),true,'between 55 and 65 stays dark');assert.equal(feed(70,100),false,'clears above 65');
 assert.equal(feed(40,1000),false);assert.equal(feed(60,1000),false,'a brief dip that recovers into the band resets the timer');assert.equal(feed(40,1000),false);
});

test('faint cloth: pale pixels in the hue band outnumber matched ones',()=>{
 const w=60,h=40,limit=new Uint8Array(w*h).fill(1),bg=new Uint8ClampedArray(w*h*4);for(let i=0;i<bg.length;i+=4){bg[i]=bg[i+1]=bg[i+2]=200;bg[i+3]=255;}
 const px=(c:Rgb)=>{const d=new Uint8ClampedArray(w*h*4);for(let i=0;i<d.length;i+=4){d[i]=200;d[i+1]=200;d[i+2]=200;d[i+3]=255;}for(let y=10;y<30;y++)for(let x=15;x<45;x++){const i=(y*w+x)*4;d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];}return d;};
 const params={colour:'green' as const,sensitivity:.5};
 const strong=faintCounts(px([30,150,60]),bg,w,h,params,limit),pale=faintCounts(px([140,185,155]),bg,w,h,params,limit);
 assert.ok(!isFaint(strong),JSON.stringify(strong));assert.ok(isFaint(pale),JSON.stringify(pale));
 assert.ok(!isFaint(faintCounts(px([140,185,155]),bg,w,h,params,new Uint8Array(w*h))),'outside the person limit nothing counts');
 assert.ok(!isFaint(faintCounts(px([140,185,155]),px([140,185,155]),w,h,params,limit)),'a pale thing that was always in the room does not count');
 assert.ok(!isFaint(faintCounts(px(SKIN),bg,w,h,{colour:'red',sensitivity:1},limit)),'skin is not faint cloth');
 assert.ok(!isFaint(faintCounts(px([140,185,155]),bg,w,h,{colour:'custom',sensitivity:.5},limit)),'no custom range, nothing to be faint');
});

test('the resampled person mask feeds the overlap check on the frame grid',()=>{
 const data=new Uint8ClampedArray(4*4*4);data[(1*4+1)*4+3]=255;
 const m=resampleAlpha(data,4,4,8,8,4,3);assert.equal(m.reduce((a,b)=>a+b,0),4);
});
