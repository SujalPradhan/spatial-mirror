import test from 'node:test';
import assert from 'node:assert/strict';
import {HeadTrack,beamLook,captionAlpha,clampPhrase,eyeLine,headBox,signPlace,visorBox,PHRASE_DEFAULT,PHRASE_MAX,type Head} from '../src/ink/visor';
import {teleportPose} from '../src/ink/teleport';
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
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.75,.2+.2*.2*A)),head,A),null,'well outside the head');
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.1,.2+.2*.2*A)),{...head,w:.2},A),'forehead');
 assert.equal(signPlace(mirror(tipsAt(.5+.2*.3,.2+.2*.2*A)),head,A),'left','past the middle quarter the sign is a temple');
});
test('the sign at chest height or on top of the head does not count',()=>{
 assert.equal(signPlace(mirror(tipsAt(.5-.1,.8)),head,A),null,'chest');
 assert.equal(signPlace(mirror(tipsAt(.5-.1,.2+.2*.6*A)),head,A),null,'temple column but too low');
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
  for(const [x,y] of [[.5,.3],[.4,.25],[.6,.25],[.5,.2]]){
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
 assert.ok(eyeLine(.2+.2*.2*A,head,A)>.2*1+.3-.01);
 assert.equal(eyeLine(-1,head,A),.35);assert.equal(eyeLine(2,head,A),.85);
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
