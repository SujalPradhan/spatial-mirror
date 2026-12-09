import {test} from 'node:test';
import assert from 'node:assert/strict';
import {INK_DEFAULTS,INK_REFINED,InkBoard,InkController,pinchGap,type InkOptions} from '../src/ink/ink';
import {GestureTracker} from '../src/mirror/gestures';
import {imagePose} from './hand-fixtures';

type Pt={x:number;y:number};
let seed=3;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296-.5;};
const SIGMA=Number(process.env.SIG||.012),lerp=(a:Pt[],b:Pt[],t:number)=>a.map((p,i)=>({x:p.x+(b[i].x-p.x)*t,y:p.y+(b[i].y-p.y)*t,z:((p as any).z??0)+(((b[i] as any).z??0)-((p as any).z??0))*t}));
const noisy=(h:{x:number;y:number;z:number}[],s=SIGMA)=>h.map(p=>({x:p.x+rnd()*s*3.46,y:p.y+rnd()*s*3.46,z:p.z+rnd()*s}));
/** Landmarks of a pinching hand whose pinch point sits at (x,y); closed is 0 open .. 1 pinched. */
const posed=(x:number,y:number,closed=1)=>lerp(imagePose('open',x,y),imagePose('pinch',x,y),closed);

interface Sample {at:number;x:number;y:number;closed:number;hand?:boolean;id?:number}
interface Result {board:InkBoard}
/** Landmarks of each sample go through the real gesture tracker and the controller. */
function play(samples:Sample[],options:Partial<InkOptions>,flipX=false):Result{
 const tracker=new GestureTracker(),ctl=new InkController(new InkBoard(),{...options,flipX});
 for(const s of samples){
  const hands=s.hand===false?[]:[noisy(posed(s.x,s.y,s.closed))];
  ctl.update(tracker.update(hands,s.at,[],[],1));
 }
 ctl.reset(samples.at(-1)!.at+1);
 return {board:ctl.board};
}
/** Timestamps at a result rate with jitter. */
function clock(ms:number,fps:number){const out:number[]=[];let t=0;while(t<ms){out.push(t);t+=1000/fps*(1+rnd()*.5);}return out;}
const tip=imagePose('pinch',0,0);
/** Where the pinch point is for a hand placed at p, in the mirrored space the controller works in. */
const pinchAt=(p:Pt)=>({x:1-p.x-(tip[4].x+tip[8].x)/2,y:p.y+(tip[4].y+tip[8].y)/2});
const circle=(t:number)=>({x:.5+.12*Math.cos(t/1000*2.1),y:.5+.12*Math.sin(t/1000*2.1)});
const line=(t:number)=>({x:.2+.6*Math.min(1,Math.max(0,(t-300)/450)),y:.5});

/** Writing sequence: open hand, fingers close, move along path, fingers open. */
function writing(path:(t:number)=>Pt,ms:number,fps:number,extra:(s:Sample)=>Sample=s=>s){
 const times=clock(ms,fps);
 return times.map(at=>{const p=path(at),closed=at<150?0:at<300?(at-150)/150:at>ms-250?Math.max(0,(ms-at)/250*1):1;return extra({at,x:p.x,y:p.y,closed});});
}
const dist=(a:Pt,b:Pt)=>Math.hypot(a.x-b.x,a.y-b.y);
/** Cross-track error of the stored points against a dense sample of the true path. */
function crossTrack(board:InkBoard,path:(t:number)=>Pt,from:number,to:number){
 const dense:Pt[]=[];for(let t=from;t<=to;t+=5)dense.push(pinchAt(path(t)));
 const pts=board.strokes.flatMap(s=>s.points),e=pts.map(p=>Math.min(...dense.map(q=>dist(p,q))));
 return Math.sqrt(e.reduce((a,b)=>a+b*b,0)/Math.max(1,e.length));
}
/** Turning noise: mean absolute second difference of consecutive stored points. */
const roughness=(board:InkBoard)=>{
 const pts=board.strokes.flatMap(s=>s.points);let sum=0,n=0;
 for(let i=2;i<pts.length;i++){sum+=Math.hypot(pts[i].x-2*pts[i-1].x+pts[i-2].x,pts[i].y-2*pts[i-1].y+pts[i-2].y);n++;}
 return n?sum/n:0;
};
const metrics=(label:string,options:Partial<InkOptions>,fps:number,path:(t:number)=>Pt,ms:number,runs=12)=>{
 let jit=0,rough=0,strokes=0,lag=0;
 for(let r=0;r<runs;r++){
  seed=100+r;const res=play(writing(path,ms,fps),options),pts=res.board.strokes[0]?.points??[];
  jit+=crossTrack(res.board,path,0,ms);rough+=roughness(res.board);strokes+=res.board.strokes.length;
  lag+=pts.length?dist(pts[pts.length-1],pinchAt(path(ms-250))):1;
 }
 return {label,jitter:jit/runs,roughness:rough/runs,strokes:strokes/runs,endLag:lag/runs};
};
const LEGACY:Partial<InkOptions>={...INK_DEFAULTS},REFINED:Partial<InkOptions>={...INK_REFINED,...JSON.parse(process.env.INK_TRY||'{}')};

test('a slow line is steadier with the refinements, at every result rate',()=>{
 for(const fps of [20,12]){
  const a=metrics('legacy',LEGACY,fps,circle,3000),b=metrics('refined',REFINED,fps,circle,3000);
  if(process.env.INK_REPORT)console.log(`circle ${fps} fps`,JSON.stringify(a),JSON.stringify(b));
  if(process.env.INK_REPORT)continue;
  assert.ok(b.roughness<a.roughness*.8,`${fps} fps roughness ${b.roughness} vs ${a.roughness}`);
  assert.ok(b.jitter<=a.jitter*1.05,`${fps} fps cross-track ${b.jitter} vs ${a.jitter}`);
  assert.ok(b.strokes<=1.01);
 }
});

test('a fast stroke keeps up: the end of the line is no further behind than before plus a hair',()=>{
 for(const fps of [20,12]){
  const a=metrics('legacy',LEGACY,fps,line,1400),b=metrics('refined',REFINED,fps,line,1400);
  if(process.env.INK_REPORT){console.log(`fast line ${fps} fps`,JSON.stringify(a),JSON.stringify(b));continue;}
  assert.ok(b.endLag<=a.endLag+.03,`${fps} fps end lag ${b.endLag} vs ${a.endLag}`);
 }
});

test('a fingers-loose wobble and a lost hand id mid-stroke do not break the stroke when refined',()=>{
 const count=(options:Partial<InkOptions>)=>{
  let n=0;
  for(let r=0;r<12;r++){
   seed=200+r;
   const s=writing(circle,3000,15,x=>{
    const wobble=x.at>1200&&x.at<1460?{...x,closed:.58}:x;
    return x.at>1800&&x.at<1900?{...wobble,hand:false}:wobble;
   });
   n+=play(s,options).board.strokes.length;
  }
  return n/12;
 };
 const a=count(LEGACY),b=count(REFINED);
 if(process.env.INK_REPORT)console.log('strokes per intended stroke, legacy vs refined',a,b);
 assert.ok(b<a,`${b} vs ${a}`);assert.ok(b<=1.01);
});

test('fingers that pass near each other on a moving open hand do not start a stroke when refined',()=>{
 const count=(options:Partial<InkOptions>)=>{
  let n=0;
  for(let r=0;r<12;r++){
   seed=300+r;
   const s=clock(2500,15).map(at=>({at,x:.3+at*.0002,y:.5,closed:at>900&&at<1000?.8:0}));
   n+=play(s,options).board.strokes.length;
  }
  return n/12;
 };
 const a=count(LEGACY),b=count(REFINED);
 if(process.env.INK_REPORT)console.log('accidental strokes, legacy vs refined',a,b);
 assert.ok(b<=a);assert.equal(b,0);
});

test('a brief gap in tracking that returns under a new hand id continues the same stroke',()=>{
 const ctl=new InkController(new InkBoard(),{...INK_REFINED});
 const h=(id:number,x:number)=>({id,pose:'pinch' as const,pinch:{x,y:.5,z:0},indexTip:{x,y:.5,z:0},landmarks:Array.from({length:21},(_,i)=>({x:i===9?x:x,y:i===9?.3:.5,z:0}))});
 let t=0;for(;t<300;t+=33)ctl.update({at:t,hands:[h(1,.2+t*.0004)]});
 ctl.update({at:t,hands:[]});t+=33;
 for(;t<700;t+=33)ctl.update({at:t,hands:[h(2,.2+t*.0004)]});
 assert.equal(ctl.board.strokes.length,1);
 const legacy=new InkController(new InkBoard());
 for(t=0;t<300;t+=33)legacy.update({at:t,hands:[h(1,.2+t*.0004)]});
 legacy.update({at:t,hands:[]});t+=33;
 for(;t<700;t+=33)legacy.update({at:t,hands:[h(2,.2+t*.0004)]});
 assert.ok(legacy.board.strokes.length>1);
});

test('pinch gap is the thumb-to-index distance in palm lengths',()=>{
 assert.ok(pinchGap(imagePose('pinch'))<.3);assert.ok(pinchGap(imagePose('open'))>.8);assert.equal(pinchGap([]),Infinity);
});

test('the refined start keeps the first points of the stroke',()=>{
 const ctl=new InkController(new InkBoard(),{...INK_REFINED});
 const h=(x:number)=>({id:1,pose:'pinch' as const,pinch:{x,y:.5,z:0},indexTip:{x,y:.5,z:0},landmarks:Array.from({length:21},(_,i)=>({x,y:i===9?.3:.5,z:0}))});
 for(let t=0;t<=200;t+=33)ctl.update({at:t,hands:[h(.2+t*.001)]});
 const pts=ctl.board.strokes[0].points;assert.ok(Math.abs(pts[0].x-.2)<1e-9);assert.ok(pts.length>=5);
 const early=new InkController(new InkBoard(),{...INK_REFINED});early.update({at:0,hands:[h(.2)]});early.update({at:33,hands:[]});
 assert.equal(early.board.strokes.length,0);
});
