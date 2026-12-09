import type {HandPose,MirrorPoint} from '../mirror/contracts';

export interface InkPoint {x:number;y:number}
/** Points are normalized 0..1 over the frame; width is a fraction of frame width. */
export interface Stroke {points:InkPoint[];colour:string;width:number;createdAt:number;finishedAt:number|null}
export const FADE_MS=8000,DEFAULT_WIDTH=.008;

export class InkBoard {
 strokes:Stroke[]=[];keep=false;private active:Stroke|null=null;
 constructor(readonly fadeMs=FADE_MS,private readonly follow=.6,private readonly minStep=.0015){}
 get drawing(){return this.active!==null;}
 begin(x:number,y:number,now:number,colour:string,width=DEFAULT_WIDTH){this.end(now);const stroke:Stroke={points:[{x,y}],colour,width,createdAt:now,finishedAt:null};this.strokes.push(stroke);this.active=stroke;return stroke;}
 /** Eases toward the new point so hand jitter does not show in the line. */
 add(x:number,y:number){
  const stroke=this.active;if(!stroke)return;const last=stroke.points[stroke.points.length-1];
  if(Math.hypot(x-last.x,y-last.y)<this.minStep)return;
  stroke.points.push({x:last.x+(x-last.x)*this.follow,y:last.y+(y-last.y)*this.follow});
 }
 end(now:number){if(this.active)this.active.finishedAt=now;this.active=null;}
 alpha(stroke:Stroke,now:number){return stroke.finishedAt===null||this.keep?1:Math.max(0,Math.min(1,1-(now-stroke.finishedAt)/this.fadeMs));}
 prune(now:number){if(!this.keep)this.strokes=this.strokes.filter(s=>this.alpha(s,now)>0);}
 /** Turning keep off starts the fade from now, so held ink does not vanish at once. */
 setKeep(on:boolean,now:number){if(this.keep&&!on)for(const s of this.strokes)if(s.finishedAt!==null)s.finishedAt=now;this.keep=on;}
 undo(now:number){
  for(let i=this.strokes.length-1;i>=0;i--)if(this.alpha(this.strokes[i],now)>0){if(this.strokes[i]===this.active)this.active=null;this.strokes.splice(i,1);return true;}
  return false;
 }
 clear(){this.strokes=[];this.active=null;}
 /** Drops the stroke in progress without keeping it. */
 cancelActive(){if(this.active)this.strokes=this.strokes.filter(s=>s!==this.active);this.active=null;}
}

/** The slice of a TrackedHand the ink needs, so a GestureFrame passes straight in. */
export interface InkHand {id:number;pose:HandPose;indexTip:MirrorPoint;pinch:MirrorPoint;landmarks:MirrorPoint[]}
const gap3=(a:MirrorPoint,b:MirrorPoint)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const OTHER_SIGNS=new Set<HandPose>(['fist','thumbUp','thumbDown','victory','love']);
/** Thumb-to-index gap in palm lengths. */
export function pinchGap(landmarks:MirrorPoint[]){const a=landmarks[4],b=landmarks[8],c=landmarks[0],d=landmarks[9];if(!a||!b||!c||!d)return Infinity;const palm=gap3(c,d);return palm>1e-5?gap3(a,b)/palm:Infinity;}
export interface InkFrame {at:number;hands:InkHand[]}
export interface InkOptions {colour:string;width:number;
 /** Store x mirrored, for a surface that shows the unmirrored camera while gestures are in mirror space. */
 flipX:boolean;
 /** Palm length (wrist to middle knuckle) below which a pinch is ignored as a far or tiny hand. */
 minPalm:number;graceMs:number;undoHoldMs:number;
 /** Two pinching hands belong to the slide zoom: a stroke in progress is cancelled and none starts until both let go. */
 twoHand:boolean;
 /** One Euro filter on the pinch point: cutoff in Hz at rest and its growth per unit of speed, so slow lines are steady and fast ones keep up. 0 is off. */
 minCutoff:number;beta:number;
 /** A pinch must hold this long before a stroke starts, and its first points are kept. */
 startMs:number;
 /** Thumb-to-index gap in palm lengths: a stroke starts below onRatio and holds until the fingers open past offRatio. 0 is off. */
 onRatio:number;offRatio:number;
 /** A stroke survives a lost pinch for this long. */
 releaseMs:number;
 /** A new pinch this close to where a lost stroke ended carries it on instead of starting another. 0 is off. */
 rejoin:number}
export const INK_DEFAULTS:InkOptions={colour:'#ff3b30',width:DEFAULT_WIDTH,flipX:false,minPalm:.05,graceMs:150,undoHoldMs:500,twoHand:false,minCutoff:0,beta:0,startMs:0,onRatio:0,offRatio:0,releaseMs:0,rejoin:0};
/** Steadier lines and fewer broken or accidental strokes, for camera feeds that carry real landmark noise. */
export const INK_REFINED:Partial<InkOptions>={minCutoff:.6,beta:4,startMs:60,onRatio:.32,offRatio:.7,releaseMs:120,rejoin:.1};
export interface InkCursor {x:number;y:number;drawing:boolean}

class Smoother {
 private x=0;private y=0;private dx=0;private dy=0;private at=-1;
 reset(){this.at=-1;}
 step(p:InkPoint,at:number,o:InkOptions):InkPoint{
  if(o.minCutoff<=0)return p;
  if(this.at<0){this.x=p.x;this.y=p.y;this.dx=0;this.dy=0;this.at=at;return p;}
  const dt=Math.max(.005,(at-this.at)/1000),a=(fc:number)=>1-Math.exp(-2*Math.PI*fc*dt);
  this.at=at;
  const ad=a(1.5);this.dx+=((p.x-this.x)/dt-this.dx)*ad;this.dy+=((p.y-this.y)/dt-this.dy)*ad;
  const k=a(o.minCutoff+o.beta*Math.hypot(this.dx,this.dy));
  this.x+=(p.x-this.x)*k;this.y+=(p.y-this.y)*k;return {x:this.x,y:this.y};
 }
}

export class InkController {
 options:InkOptions;cursor:InkCursor|null=null;
 private blocked=false;private handId:number|null=null;private lostAt:number|null=null;private weakAt:number|null=null;private downSince:number|null=null;private undone=false;
 private pending:{id:number;since:number;pts:{p:InkPoint;at:number}[]}|null=null;private last:InkPoint|null=null;private smooth=new Smoother();
 constructor(readonly board=new InkBoard(),options:Partial<InkOptions>={}){this.options={...INK_DEFAULTS,...options};}
 private map(p:MirrorPoint):InkPoint{return {x:this.options.flipX?1-p.x:p.x,y:p.y};}
 private wide(hand:InkHand){const a=hand.landmarks[0],b=hand.landmarks[9];return !!a&&!!b&&Math.hypot(a.x-b.x,a.y-b.y)>=this.options.minPalm;}
 private pinching(hand:InkHand){return hand.pose==='pinch'&&this.wide(hand);}
 private closing(hand:InkHand){const r=this.options.onRatio;return this.pinching(hand)&&(r<=0||pinchGap(hand.landmarks)<=r);}
 private holding(hand:InkHand){
  if(this.pinching(hand))return true;
  const r=this.options.offRatio;return r>0&&!OTHER_SIGNS.has(hand.pose)&&this.wide(hand)&&pinchGap(hand.landmarks)<r;
 }
 private extend(hand:InkHand,at:number){const p=this.map(hand.pinch);this.last=p;const q=this.smooth.step(p,at,this.options);this.board.add(q.x,q.y);}
 update(frame:InkFrame){
  const {at}=frame,o=this.options,hands=frame.hands,pinchers=hands.filter(h=>this.pinching(h)).length;
  if(o.twoHand&&pinchers>=2){this.blocked=true;this.pending=null;if(this.handId!==null){this.board.cancelActive();this.handId=null;this.lostAt=null;this.weakAt=null;}}
  else if(pinchers===0)this.blocked=false;
  if(!this.blocked&&this.handId!==null){
   const hand=hands.find(h=>h.id===this.handId);
   if(hand&&this.holding(hand)){this.lostAt=null;this.weakAt=null;this.extend(hand,at);}
   else if(hand){this.weakAt??=at;if(at-this.weakAt>=o.releaseMs)this.finish(at);}
   else{
    this.lostAt??=at;
    const near=o.rejoin>0&&this.last?hands.find(h=>this.closing(h)&&Math.hypot(this.map(h.pinch).x-this.last!.x,this.map(h.pinch).y-this.last!.y)<=o.rejoin):undefined;
    if(near){this.handId=near.id;this.lostAt=null;this.weakAt=null;this.extend(near,at);}
    else if(at-this.lostAt>=o.graceMs)this.finish(at);
   }
  }
  if(this.handId===null&&!this.blocked){
   const hand=hands.find(h=>this.closing(h));
   if(!hand)this.pending=null;
   else{
    const point=this.map(hand.pinch);
    if(this.pending?.id!==hand.id)this.pending={id:hand.id,since:at,pts:[]};
    this.pending.pts.push({p:point,at});
    if(at-this.pending.since>=o.startMs){
     const [first,...rest]=this.pending.pts;this.pending=null;
     this.handId=hand.id;this.lostAt=null;this.weakAt=null;this.smooth.reset();
     this.last=first.p;this.smooth.step(first.p,first.at,o);this.board.begin(first.p.x,first.p.y,at,o.colour,o.width);
     for(const r of rest){this.last=r.p;const q=this.smooth.step(r.p,r.at,o);this.board.add(q.x,q.y);}
    }
   }
  }
  if(!hands.some(h=>h.pose==='thumbDown')){this.downSince=null;this.undone=false;}
  else{this.downSince??=at;if(!this.undone&&at-this.downSince>=o.undoHoldMs){this.undone=true;this.board.undo(at);}}
  const shown=hands.find(h=>h.id===this.handId)??hands[0];
  this.cursor=shown?{...this.map(shown.indexTip),drawing:this.handId!==null}:null;
 }
 /** Ends any stroke and hides the cursor, for when ink is switched off. */
 reset(now:number){this.finish(now);this.cursor=null;this.downSince=null;this.undone=false;this.pending=null;}
 private finish(now:number){this.board.end(now);this.handId=null;this.lostAt=null;this.weakAt=null;this.last=null;}
}
