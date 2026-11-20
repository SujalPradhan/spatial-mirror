import test from 'node:test';
import assert from 'node:assert/strict';
import {TELEPORT_HOLD_MS,TELEPORT_COOLDOWN_MS,TeleportTrigger,maskCentre,maskTop,teleportPose,teleportLook} from '../src/ink/teleport';
import {imagePose,type PoseName} from './hand-fixtures';
import real from './real-hands.json' with {type:'json'};

type P={x:number;y:number;z:number};
const mirror=(h:P[])=>h.map(p=>({x:1-p.x,y:p.y,z:p.z}));
/** Two fingers side by side and touching, the teleport sign. */
function together(y:number){const h=imagePose('victory',.5,y);h[11]={...h[11],x:h[7].x+.012};h[12]={...h[12],x:h[8].x+.012};h[10]={...h[10],x:h[6].x+.012};return mirror(h);}
/** The same two fingers opened into a V. */
function peace(y:number){const h=imagePose('victory',.5,y);h[8]={...h[8],x:h[8].x-.06};h[7]={...h[7],x:h[7].x-.03};h[12]={...h[12],x:h[12].x+.06};h[11]={...h[11],x:h[11].x+.03};return mirror(h);}

test('two fingers together at the top of the frame is the teleport sign',()=>{
 assert.equal(teleportPose(together(.6),null),true);
 assert.equal(teleportPose(together(.6),null,4/3),true);
});
test('the sign low in the frame does not count without a head to compare to',()=>{
 assert.equal(teleportPose(together(.95),null),false);
});
test('the sign counts only near the head when a person mask gives the head',()=>{
 const tips=Math.min(together(.6)[8].y,together(.6)[12].y);
 assert.equal(teleportPose(together(.6),tips-.05),true,'tips just under the top of the head');
 assert.equal(teleportPose(together(.6),tips-.5),false,'tips far below the head, at the chest');
 assert.equal(teleportPose(together(.6),tips+.2),false,'tips well above the head');
});
test('near misses do not teleport',()=>{
 assert.equal(teleportPose(peace(.6),null),false,'peace sign with fingers spread');
 for(const pose of ['open','fist','point','pinch','thumbUp','love'] as PoseName[])assert.equal(teleportPose(mirror(imagePose(pose,.5,.6)),null),false,pose);
 assert.equal(teleportPose(together(.6).map(p=>({...p,y:1.2-p.y})),null),false,'fingers pointing down');
 assert.equal(teleportPose([],null),false);
});
test('no recorded real hand teleports, even raised to the top of the frame',()=>{
 for(const s of real as {source:string;aspect:number;image:P[]}[]){
  const top=Math.min(...s.image.map(p=>p.y)),raised=s.image.map(p=>({...p,y:p.y-top+.05}));
  assert.equal(teleportPose(mirror(raised),null,1/s.aspect),false,s.source);
 }
});
test('the trigger fires once per hold and only after the hold time',()=>{
 const t=new TeleportTrigger();let fired=0;
 for(let at=0;at<=1000;at+=50)if(t.update(true,at))fired++;
 assert.equal(fired,1);
 const u=new TeleportTrigger();
 assert.equal(u.update(true,0),false);assert.equal(u.update(true,TELEPORT_HOLD_MS-1),false);assert.equal(u.update(true,TELEPORT_HOLD_MS),true);
});
test('a one frame tracking drop does not restart the hold',()=>{
 const t=new TeleportTrigger();
 t.update(true,0);t.update(true,100);t.update(false,170);t.update(true,240);assert.equal(t.update(true,TELEPORT_HOLD_MS),true);
});
test('a hold that starts inside the cooldown is spent; one after it fires',()=>{
 const t=new TeleportTrigger(),fire=TELEPORT_HOLD_MS;
 t.update(true,0);assert.equal(t.update(true,fire),true);
 t.update(false,fire+50);t.update(false,fire+250);
 const early=fire+TELEPORT_COOLDOWN_MS-100;
 t.update(true,early);assert.equal(t.update(true,early+TELEPORT_HOLD_MS+500),false,'begun inside the cooldown, never fires even when held past it');
 const end=early+TELEPORT_HOLD_MS+500;t.update(false,end+50);t.update(false,end+250);
 const again=end+300;t.update(true,again);assert.equal(t.update(true,again+TELEPORT_HOLD_MS),true);
});
test('vanishing starts visible and ends gone; coming back ends fully visible',()=>{
 assert.equal(teleportLook(0,true).alpha,1);
 const mid=teleportLook(.7,true);assert.ok(mid.scaleX<.6&&mid.flash>0,'squeezing into a streak');
 assert.equal(teleportLook(1,true).alpha,0);
 assert.deepEqual(teleportLook(1,false),{alpha:1,scaleX:1,scaleY:1,flash:0});
 assert.equal(teleportLook(0,false).alpha,0);
});
test('reduced motion cuts straight to gone or back',()=>{
 assert.equal(teleportLook(0,true,true).alpha,0,'gone from the first frame');
 assert.equal(teleportLook(0,false,true).alpha,1,'back from the first frame');
 assert.equal(teleportLook(.5,false,true).alpha,1);
});
test('mask helpers find the top and middle of the person',()=>{
 const w=10,h=10,a=new Uint8ClampedArray(w*h*4);
 for(let y=3;y<10;y++)for(let x=6;x<9;x++)a[(y*w+x)*4+3]=255;
 assert.equal(maskTop(a,w,h),.3);
 assert.ok(Math.abs(maskCentre(a,w,h)-.75)<1e-9);
 assert.equal(maskTop(new Uint8ClampedArray(w*h*4),w,h),null);
});
