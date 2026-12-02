import test from 'node:test';
import assert from 'node:assert/strict';
import {HeadTrack,beamLook,handBox,handNearHead,captionAlpha,clampPhrase,eyeLine,headBox,signPlace,visorBox,PHRASE_DEFAULT,PHRASE_MAX,type Head} from '../src/ink/visor';
import {teleportPose,twoFingers} from '../src/ink/teleport';
import {imagePose,type PoseName} from './hand-fixtures';
import real from './real-hands.json' with {type:'json'};

type P={x:number;y:number;z:number};
const mirror=(h:P[])=>h.map(p=>({x:1-p.x,y:p.y,z:p.z}));
const together=(x:number,y:number)=>{const h=imagePose('victory',x,y);for(const [m,i] of [[11,7],[12,8],[10,6]])h[m]={...h[m],x:h[i].x+.012};return h;};
const peace=(x:number,y:number)=>{const h=imagePose('victory',x,y);h[8]={...h[8],x:h[8].x-.06};h[7]={...h[7],x:h[7].x-.03};h[12]={...h[12],x:h[12].x+.06};h[11]={...h[11],x:h[11].x+.03};return h;};
/** The two-finger hand moved so its fingertips land on (x,y) in raw camera orientation; mirror() turns it into landmarks. */
function tipsAt(x:number,y:number,make=together){const h=make(.5,.6),tx=(h[8].x+h[12].x)/2,ty=Math.min(h[8].y,h[12].y);return h.map(p=>({x:p.x+x-tx,y:p.y+y-ty,z:p.z}));}
const head:Head={top:.2,cx:.5,w:.2};
const A=4/3;
/** Person mask as RGBA alpha: a head ellipse on a wider torso. */
function maskOf(w:number,h:number,cx:number,top:number,hw:number){
 const a=new Uint8ClampedArray(w*h*4),hh=hw*w*1.3/h*h;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(x/w-cx)/(hw/2),dy=(y/h-top-hh/h/2)/(hh/h/2),inHead=dx*dx+dy*dy<=1,torso=y/h>top+hh/h*1.05&&Math.abs(x/w-cx)<hw*1.2;
  if(inHead||torso)a[(y*w+x)*4+3]=255;
 }
 return a;
}

test('the tips at the left or right edge of the head are the temple signs',()=>{
 assert.equal(signPlace(mirror(tipsAt(.5-.5*.2,.2+.2*.25*A)),head,A),'right');
 assert.equal(signPlace(mirror(tipsAt(.5+.5*.2,.2+.2*.25*A)),head,A),'left');
 assert.equal(signPlace(mirror(tipsAt(.5-.5*.2-.14*.2,.2+.2*.1*A)),head,A),'right','just outside the edge');
 assert.equal(signPlace(mirror(tipsAt(.5+.5*.2-.2*.2,.2+.2*.4*A)),head,A),'left','just inside the edge and low');
});
test('left and right follow the mirrored view, whatever side of the frame the head is on',()=>{
 const h:Head={top:.3,cx:.2,w:.15};
 const left=mirror(tipsAt(.2+.075,.3+.15*.2*A));
 assert.equal(signPlace(left,h,A),'left','raw x above the centre is the presenter\'s left in the mirror');
 assert.equal(signPlace(mirror(tipsAt(.2-.075,.3+.15*.2*A)),h,A),'right');
});
test('the middle of the forehead is the forehead sign, not a temple',()=>{
 assert.equal(signPlace(mirror(tipsAt(.5,.2+.01)),head,A),'forehead');
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.2,.2-.04)),head,A),'forehead','a little above the head and off centre');
 assert.equal(signPlace(mirror(tipsAt(.5,.2+.1)),head,A),'forehead');
});
test('between the forehead and the temple the sign is neither',()=>{
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.18,.2+.2*.2*A)),head,A),'forehead','inside the middle half');
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.65,.2+.2*.2*A)),head,A),'left','still at the edge');
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.95,.2+.2*.2*A)),head,A),null,'well outside the head');
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.1,.2+.2*.2*A)),{...head,w:.2},A),'forehead');
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.3,.2+.2*.2*A)),head,A),'left','past the middle quarter the sign is a temple');
});
test('the sign at chest height or on top of the head does not count',()=>{
 assert.equal(signPlace(mirror(tipsAt(.5-.1,.8)),head,A),null,'chest');
 assert.equal(signPlace(mirror(tipsAt(.5-.1,.2+.2*.95*A)),head,A),null,'temple column but too low');
 assert.equal(signPlace(mirror(tipsAt(.5-.1,.2+.2*.02*A)),head,A),null,'temple column but at the crown');
});
test('without a head the sign has no place',()=>{
 assert.equal(signPlace(mirror(tipsAt(.4,.3)),null,A),null);
});
test('other hand shapes never have a place',()=>{
 assert.equal(signPlace(mirror(tipsAt(.4,.25,peace)),head,A),null,'spread peace sign');
 for(const pose of ['open','fist','point','pinch','thumbUp','love'] as PoseName[])assert.equal(signPlace(mirror(imagePose(pose,.4,.3)),head,A),null,pose);
 assert.equal(signPlace([],head,A),null);
 assert.equal(signPlace(mirror(tipsAt(.4,.25).map(p=>({...p,y:1.2-p.y}))),head,A),null,'fingers pointing down');
});
test('no recorded real hand has a place, wherever it is moved',()=>{
 for(const s of real as {source:string;aspect:number;image:P[]}[]){
  const asp=1/s.aspect;
  for(const [x,y] of [[.5,.3],[.4,.25],[.6,.25],[.5,.2],[.4,.31],[.6,.31],[.4,.27],[.6,.27],[.38,.35],[.62,.35]]){
   const cx=s.image.reduce((m,p)=>m+p.x,0)/21,top=Math.min(...s.image.map(p=>p.y)),moved=s.image.map(p=>({x:p.x-cx+x,y:p.y-top+y,z:p.z}));
   assert.equal(signPlace(mirror(moved),head,asp),null,s.source);
  }
 }
});
test('teleportPose is unchanged by the shared finger shape',()=>{
 assert.equal(teleportPose(mirror(together(.5,.6)),null),true);
 assert.equal(teleportPose(mirror(peace(.5,.6)),null),false);
});
test('the head box comes from the rows just under the top of the person',()=>{
 const w=64,h=48,m=maskOf(w,h,.4,.15,.2),b=headBox(m,w,h)!;
 assert.ok(b,'head found');
 assert.ok(Math.abs(b.top-.15)<.03,'top '+b.top);
 assert.ok(Math.abs(b.cx-.4)<.02,'centre '+b.cx);
 assert.ok(b.w>.15&&b.w<.22,'width '+b.w+' not the shoulders');
 assert.equal(headBox(new Uint8ClampedArray(w*h*4),w,h),null);
});
test('the head box ignores specks',()=>{
 const w=64,h=48,m=maskOf(w,h,.5,.2,.2);m[(2*w+3)*4+3]=255;
 const b=headBox(m,w,h)!;assert.ok(Math.abs(b.top-.2)<.03&&Math.abs(b.cx-.5)<.02,JSON.stringify(b));
});
test('the visor follows a moving head and keeps the same spot on it',()=>{
 const w=64,h=48,first=headBox(maskOf(w,h,.35,.1,.2),w,h)!,k=eyeLine(first.top+.06,first,A);
 const a=visorBox(first,k,A,false);
 const later=headBox(maskOf(w,h,.6,.2,.2),w,h)!,b=visorBox(later,k,A,false);
 assert.ok(Math.abs((b.x-a.x)-.25)<.03,'moved right with the head');
 assert.ok(Math.abs((b.y-a.y)-.1)<.04,'moved down with the head');
 assert.ok(Math.abs(b.w-a.w)<.02,'same width');
 assert.ok(Math.abs(a.w-first.w*1.05)<1e-9);
});
test('the output mirror flips the visor across the frame',()=>{
 const a=visorBox(head,.5,A,false),b=visorBox(head,.5,A,true);
 assert.ok(Math.abs(a.x+b.x-1)<1e-9);assert.equal(a.y,b.y);
 const off=visorBox({...head,cx:.3},.5,A,true);assert.ok(Math.abs(off.x-.7)<1e-9);
});
test('the eye line sits below the fingertips and stays in a sane range',()=>{
 assert.ok(Math.abs(eyeLine(.2+.2*.5*A,head,A)-.6)<1e-9,'tips at half a head width, eyes a tenth lower');
 assert.equal(eyeLine(-1,head,A),.35);assert.equal(eyeLine(2,head,A),.8);
 const y=visorBox(head,eyeLine(.2+.2*.25*A,head,A),A).y;assert.ok(y>head.top&&y<head.top+head.w*A*1.3);
});
test('the head track eases toward the mask and does not jump',()=>{
 const t=new HeadTrack();t.update({top:.2,cx:.5,w:.2});
 t.update({top:.2,cx:.6,w:.2});
 const g=t.get()!;assert.ok(g.cx>.5&&g.cx<.55,'moved only part of the way '+g.cx);
 for(let i=0;i<30;i++)t.update({top:.2,cx:.6,w:.2});
 assert.ok(Math.abs(t.get()!.cx-.6)<.001,'settles');
 const jitter=new HeadTrack();jitter.update({top:.2,cx:.5,w:.2});
 let worst=0;for(let i=0;i<40;i++){jitter.update({top:.2,cx:.5+(i%2?.02:-.02),w:.2});worst=Math.max(worst,Math.abs(jitter.get()!.cx-.5));}
 assert.ok(worst<.012,'a two percent flicker moves the visor under half of that '+worst);
});
test('the head track freezes while a hand is up and starts from the first box even when frozen',()=>{
 const t=new HeadTrack();t.update({top:.2,cx:.5,w:.2},true);assert.equal(t.get()!.cx,.5);
 t.update({top:.2,cx:.5,w:.4},true);assert.equal(t.get()!.w,.2,'the hand-widened mask is ignored');
 t.update(null);assert.equal(t.get()!.w,.2);
 t.reset();assert.equal(t.get(),null);
});
test('the phrase is trimmed, limited to 60 characters and falls back to a default',()=>{
 assert.equal(clampPhrase('  hello   there '),'hello there');
 assert.equal(clampPhrase('x'.repeat(100)).length,PHRASE_MAX);
 assert.equal(clampPhrase(''),PHRASE_DEFAULT);assert.equal(clampPhrase('   '),PHRASE_DEFAULT);assert.equal(clampPhrase(undefined),PHRASE_DEFAULT);
});
test('the beam shoots out, holds and fades; reduced motion has none',()=>{
 assert.equal(beamLook(0).len,0);assert.equal(beamLook(.3).len,1);assert.equal(beamLook(.3).alpha,1);
 assert.ok(beamLook(.7).alpha<.6&&beamLook(.7).alpha>0);
 assert.equal(beamLook(1).alpha,0);assert.equal(beamLook(-.1).alpha,0);
 assert.deepEqual(beamLook(.3,true),{len:0,alpha:0});
});
test('the caption fades in and out',()=>{
 assert.equal(captionAlpha(0),0);assert.equal(captionAlpha(.5),1);assert.ok(captionAlpha(.95)<1&&captionAlpha(.95)>0);assert.equal(captionAlpha(1),0);
});

/** A realistic frame: head ellipse on shoulders plus a hand and forearm merged into the head side, with the matching landmarks. */
function realistic(asp:number,cx:number,side:'left'|'right',angle:number,dyHeads:number){
 const hw=.22,top=.12,mw=64,mh=Math.round(64/asp),a=new Uint8ClampedArray(mw*mh*4),headH=1.3*hw*asp;
 const base=imagePose('victory',.5,.6);for(const [m,i] of [[11,7],[12,8],[10,6]])base[m]={...base[m],x:base[i].x+.012};
 const wrist=base[0],rad=angle*Math.PI/180,towards=side==='left'?1:-1;
 const rot=base.map(q=>{const dx=q.x-wrist.x,dy=(q.y-wrist.y)/asp,t=towards*rad;return {x:wrist.x+dx*Math.cos(t)-dy*Math.sin(t),y:wrist.y+(dx*Math.sin(t)+dy*Math.cos(t))*asp,z:q.z};});
 const tip0=twoFingers(rot,asp,true)!,tx=(1-cx)+(side==='left'?-.5:.5)*hw,ty=top+dyHeads*hw*asp;
 const hand=rot.map(q=>({x:q.x+tx-tip0.x,y:q.y+ty-tip0.y,z:q.z})),box=handBox(hand,0)!,wr=hand[0];
 for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){
  const fx=(x+.5)/mw,fy=(y+.5)/mh,dx=(fx-cx)/(hw/2),dy=(fy-top-headH/2)/(headH/2);
  const headPx=dx*dx+dy*dy<=1,torso=fy>top+headH*1.05&&Math.abs(fx-cx)<hw*1.4;
  const handPx=fx>=box.x0&&fx<=box.x1&&fy>=box.y0&&fy<=box.y1,arm=Math.abs(fx-(1-wr.x))<.03&&fy>=wr.y;
  if(headPx||torso||handPx||arm)a[(y*mw+x)*4+3]=255;
 }
 return {a,mw,mh,hand,head:{top,cx,w:hw}};
}
for(const [name,asp] of [['640x480',4/3],['1280x720',16/9]] as [string,number][])
for(const side of ['left','right'] as const)
for(const [pose,angle,dy] of [['pointing up',0,.35],['pointing up at eyebrow height',0,.55],['diagonal',45,.5],['sideways toward the head',90,.55]] as [string,number,number][])
// A hand held up at the temple covers part of the head, so only the frozen head is trusted there.
test(`${name}: two fingers ${pose} at the ${side} temple, hand merged into the mask`,()=>{
 const r=realistic(asp,.45,side,angle,dy),exclude=[handBox(r.hand,.02)!],measured=headBox(r.a,r.mw,r.mh,exclude)!;
 if(angle>0)assert.ok(Math.abs(measured.cx-r.head.cx)<.1*r.head.w&&Math.abs(measured.w-r.head.w)<.1*r.head.w&&Math.abs(measured.top-r.head.top)<.1*r.head.w*asp,'head measured around the hand '+JSON.stringify(measured));
 assert.equal(signPlace(r.hand,r.head,asp),side,'true head');
 if(angle>0)assert.equal(signPlace(r.hand,measured,asp),side,'measured head');
 assert.ok(handNearHead(handBox(r.hand),measured,asp),'the hand counts as near the head, so the track freezes');
});
test('without excluding the hand the merged mask is wrong, which is why it is excluded',()=>{
 let polluted=0;
 for(const side of ['left','right'] as const){
  const r=realistic(4/3,.45,side,0,.35),raw=headBox(r.a,r.mw,r.mh)!;
  if(Math.abs(raw.w-r.head.w)>.1*r.head.w||Math.abs(raw.cx-r.head.cx)>.1*r.head.w)polluted++;
 }
 assert.ok(polluted>0,'the plain measure is thrown off when a hand reaches the head');
});
test('the head track keeps the clean head while a hand near the head is merged in',()=>{
 const clean=realistic(4/3,.45,'left',0,.35),t=new HeadTrack();
 const c=headBox(maskOf(64,48,.45,.12,.22),64,48)!;t.update(c);
 const dirty=headBox(clean.a,clean.mw,clean.mh)!;
 t.update(dirty,handNearHead(handBox(clean.hand),t.get(),4/3));
 assert.ok(Math.abs(t.get()!.w-c.w)<1e-9&&Math.abs(t.get()!.cx-c.cx)<1e-9,'frozen on the clean head');
});
test('a hand far from the head does not freeze the track',()=>{
 const head={top:.12,cx:.5,w:.2};
 assert.equal(handNearHead(handBox(mirror(imagePose('open',.5,.9)))!,head,4/3),false,'hand at the chest');
 assert.equal(handNearHead(handBox(mirror(imagePose('open',.5,.25)))!,head,4/3),true);
});
test('near misses beside the head still fail: spread peace sign, chest height, down-pointing',()=>{
 const head={top:.12,cx:.45,w:.22},y=.12+.22*.55*4/3,x=(1-.45)-.5*.22;
 assert.equal(signPlace(mirror(tipsAt(1-x,y,peace)),head,4/3),null,'peace sign at the temple');
 assert.equal(signPlace(mirror(tipsAt(1-x,.85)),head,4/3),null,'chest height');
 assert.equal(signPlace(mirror(tipsAt(1-x,y).map(p=>({...p,y:2*y-p.y}))),head,4/3),null,'fingers pointing down');
});

import {VISOR_GRACE_MS,VISOR_PALM_MS,palmSign,templeZones,visorRead} from '../src/ink/visor';
import {TeleportTrigger} from '../src/ink/teleport';

/** A recorded hand (raw orientation) rotated in the image plane, scaled so the palm is palmLen head widths long, with its palm centre at (x,y) mirrored. */
function realAt(src:{image:P[];aspect:number},deg:number,x:number,y:number,hd:Head,palmLen=.7,flip=false){
 const a=src.aspect,h=src.image,c=h[9],len=Math.hypot(h[0].x-c.x,(h[0].y-c.y)/a),k=palmLen*hd.w/len,r=deg*Math.PI/180;
 return h.map(p=>{
  const dx=(p.x-c.x)*(flip?-1:1),dy=(p.y-c.y)/a,rx=dx*Math.cos(r)-dy*Math.sin(r),ry=dx*Math.sin(r)+dy*Math.cos(r);
  return {x:1-(1-x+0)+(-rx*k)*-1,y:y+ry*k*A,z:p.z};
 });
}
const sideways=real.filter(r=>r.source==='woman_hands')[1] as any;
/** The recorded sideways open hand turned so the fingers point up. */
const upright=(deg=0,x=.3,y=.35,hd=head,len=.7,flip=false)=>realAt({image:sideways.image,aspect:A},(flip?90:-90)+deg,x,y,hd,len,flip);

test('an open hand held up beside the head reads as a palm sign on either side and at several head sizes',()=>{
 for(const w of [.14,.2,.3])for(const side of [-1,1]){
  const hd:Head={top:.2,cx:.5,w},x=.5+side*.7*w,y=.2+.4*w*A,h=upright(0,x,y,hd,.7,side>0);
  const r=visorRead(h,hd,A,0);
  assert.equal(r.kind,'palm',`w ${w} side ${side} ${JSON.stringify(r)}`);
  assert.equal((r as any).place,side<0?'left':'right');
 }
});
test('an open hand that is moving, at the chest, pointing down, or a fist at the temple, is not a sign',()=>{
 const x=.5-.7*head.w,y=.2+.4*head.w*A,h=upright(0,x,y);
 assert.equal(visorRead(h,head,A,1).kind,null);
 assert.equal(visorRead(upright(0,x,.8),head,A,0).kind,null);
 assert.equal(visorRead(upright(180,x,y),head,A,0).kind,null);
 assert.equal(visorRead(upright(0,.5,.2+.4*head.w*A),head,A,0).kind,null,'in front of the face');
 const fist=mirror(imagePose('fist',.5-.7*head.w,y)).map(p=>({...p}));
 assert.equal(visorRead(fist,head,A,0).kind,null);
 assert.equal(visorRead(h,null,A,0).kind,null);
});
test('a tilted open hand still counts',()=>{
 for(const deg of [-25,-12,12,25]){const hd=head,r=visorRead(upright(deg,.5-.7*hd.w,.2+.4*hd.w*A),hd,A,0);assert.equal(r.kind,'palm','tilt '+deg);}
});
test('two fingers pressed together near the temple still read as fingers with a looser gap than before',()=>{
 const h=mirror(tipsAt(.5-.5*head.w,.2+.4*head.w*A));
 assert.equal(visorRead(h,head,A,0).kind,'fingers');
});
test('the temple zones sit either side of the head',()=>{
 const z=templeZones(head,A);assert.ok(z.left.x1<.5&&z.right.x0>.5&&z.left.y0>head.top);
 assert.equal(palmSign(upright(0,.5-.7*head.w,.2+.4*head.w*A),head,A)?.place,'left');
});
test('the visor hold survives a dropped frame at a slow tracker rate, the plain hold does not',()=>{
 const run=(t:TeleportTrigger,hold:number)=>{let fired=false;for(let at=0;at<=1500;at+=110){const active=!(at>=330&&at<=440);if(t.update(active,at,hold))fired=true;}return fired;};
 assert.equal(run(new TeleportTrigger(VISOR_GRACE_MS),VISOR_PALM_MS),true);
 assert.equal(run(new TeleportTrigger(),VISOR_PALM_MS),false,'the old 150 ms grace resets on two missed frames');
});
test('hold progress rises to 1 and is 0 when idle or after firing',()=>{
 const t=new TeleportTrigger(VISOR_GRACE_MS);assert.equal(t.progress(0,1000),0);
 t.update(true,0,1000);t.update(true,500,1000);assert.ok(Math.abs(t.progress(500,1000)-.5)<1e-9);
 assert.equal(t.update(true,1000,1000),true);assert.equal(t.progress(1000,1000),0);
});
