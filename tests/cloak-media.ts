export const W=480,H=360,FPS=10;
export type Rgb=[number,number,number];
export interface Scene {cloth:Rgb;skin:Rgb}
export const CLOTHS:Record<'green'|'blue'|'red',Rgb>={green:[34,160,70],blue:[35,80,200],red:[200,30,40]};
export const SKIN:Rgb=[224,172,140],WARM_SKIN:Rgb=[214,120,92];
export const FACE={cx:240,cy:95,rx:28,ry:38};

const clamp=(v:number)=>v<0?0:v>255?255:v;
const hash=(x:number,y:number)=>{let h=(x*374761393+y*668265263)|0;h=(h^(h>>>13))*1274126177|0;return ((h^(h>>>16))>>>0)/4294967296;};

/** A static patterned room: wall gradient, window, shelves, poster blocks, a rug and speckle, so a median of frames has something to get right. */
export function room():Uint8Array{
 const f=new Uint8Array(W*H*3);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let r=214-y*.08+x*.02,g=196-y*.07+x*.01,b=172-y*.06;
  if(y>300){r=96+(x%40<20?6:0);g=70;b=52;}
  if(x>40&&x<130&&y>30&&y<170){r=170;g=205;b=235;if(x===85||y===100){r=235;g=235;b=235;}}
  if(x>340&&x<450&&y>70&&y<95){r=110;g=82;b=58;}
  if(x>340&&x<450&&y>140&&y<165){r=110;g=82;b=58;}
  if(x>360&&x<400&&y>45&&y<70){r=180;g=60;b=60;}
  if(x>405&&x<440&&y>115&&y<140){r=70;g=90;b=150;}
  if(((x>>4)+(y>>4))%7===0&&y<300){r-=9;g-=9;b-=9;}
  const n=(hash(x,y)-.5)*6,i=(y*W+x)*3;f[i]=clamp(r+n);f[i+1]=clamp(g+n);f[i+2]=clamp(b+n);
 }
 return f;
}

const near=(x:number,y:number,ax:number,ay:number,bx:number,by:number,d:number)=>{const dx=bx-ax,dy=by-ay,k=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));return Math.hypot(x-ax-k*dx,y-ay-k*dy)<=d;};
const inEllipse=(x:number,y:number,cx:number,cy:number,rx:number,ry:number)=>((x-cx)/rx)**2+((y-cy)/ry)**2<=1;
/** The cloth, held out past the shoulders between two hands and swaying; shading and creases come from folds that move with it. */
export function inCloth(x:number,y:number,t:number){
 const sway=34*Math.sin(t*1.1),lean=.08*Math.sin(t*.9),top=200+(x-240-sway)*lean+10*Math.sin((x-sway)*.025);
 const half=185-Math.max(0,(y-200))*.38;
 return y>top&&y<345&&Math.abs(x-240-sway)<half;
}
function clothShade(x:number,y:number,t:number){
 const sway=34*Math.sin(t*1.1),u=x-sway;
 let s=.82+.18*Math.sin(u*.11+y*.05+1.3*Math.sin(y*.045));
 const fold=Math.sin(u*.045-y*.03+2);if(fold>.93)s*=.55;else if(fold>.8)s*=.8;
 if(Math.sin(u*.07+y*.09)>.97)s*=1.12;
 return s*(.96+hash(x,y)*.08);
}

/** The room with a person in it: skin head, dark hair and torso, and the moving cloth held at arm's length. Returns the frame and which pixels are cloth. */
export function personFrame(base:Uint8Array,t:number,{cloth,skin}:Scene){
 const f=base.slice(),mask=new Uint8Array(W*H),sway=34*Math.sin(t*1.1);
 const put=(x:number,y:number,c:Rgb,k=1)=>{const i=(y*W+x)*3;f[i]=clamp(c[0]*k);f[i+1]=clamp(c[1]*k);f[i+2]=clamp(c[2]*k);};
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const cx=240;
  if(y>=150&&inEllipse(x,y,cx,430,185,300))put(x,y,[28,32,46],.9+hash(x,y)*.2);
  for(const side of [-1,1])if(near(x,y,cx+side*105,170,cx+side*182+sway,215,15))put(x,y,[28,32,46]);
  if(y>135&&y<165&&Math.abs(x-cx)<16)put(x,y,skin,.92);
  if(inEllipse(x,y,FACE.cx,FACE.cy,44,54))put(x,y,skin,.98+hash(x,y)*.04);
  if(inEllipse(x,y,cx,70,46,36)&&y<80)put(x,y,[34,26,22]);
  if(inEllipse(x,y,FACE.cx-17,FACE.cy-4,5,3)||inEllipse(x,y,FACE.cx+17,FACE.cy-4,5,3))put(x,y,[40,30,28]);
  if(inEllipse(x,y,FACE.cx,FACE.cy+24,12,4))put(x,y,[150,70,70]);
  if(inCloth(x,y,t)){put(x,y,cloth,clothShade(x,y,t));mask[y*W+x]=1;}
  for(const side of [-1,1])if(inEllipse(x,y,cx+side*182+sway,215,18,18)){put(x,y,skin);mask[y*W+x]=0;}
 }
 return {frame:f,cloth:mask};
}

/** RGB frames as a 4:2:0 y4m the fake camera can play (BT.601 full-range to match what the browser decodes). */
export function y4m(frames:Uint8Array[],fps=FPS):Buffer{
 const head=Buffer.from(`YUV4MPEG2 W${W} H${H} F${fps}:1 Ip A1:1 C420jpeg\n`),tag=Buffer.from('FRAME\n'),parts:Buffer[]=[head];
 for(const rgb of frames){
  const y=Buffer.alloc(W*H),u=Buffer.alloc(W*H/4),v=Buffer.alloc(W*H/4);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){const k=(j*W+i)*3;y[j*W+i]=clamp(.299*rgb[k]+.587*rgb[k+1]+.114*rgb[k+2]);}
  for(let j=0;j<H/2;j++)for(let i=0;i<W/2;i++){
   let r=0,g=0,b=0;for(const [dx,dy] of [[0,0],[1,0],[0,1],[1,1]]){const k=((2*j+dy)*W+2*i+dx)*3;r+=rgb[k];g+=rgb[k+1];b+=rgb[k+2];}
   r/=4;g/=4;b/=4;u[j*W/2+i]=clamp(128-.168736*r-.331264*g+.5*b);v[j*W/2+i]=clamp(128+.5*r-.418688*g-.081312*b);
  }
  parts.push(tag,y,u,v);
 }
 return Buffer.concat(parts);
}

export interface VideoOptions {hold?:'cloth'|'face';holdSeconds?:number;dim?:number}
/** The person stands still with the cloth held flat in the centre box (or with their face filling it), shaded the same way as the moving cloth. */
export function holdFrame(base:Uint8Array,t:number,scene:Scene,kind:'cloth'|'face'){
 const f=personFrame(base,0,scene).frame,put=(x:number,y:number,c:Rgb,k=1)=>{const i=(y*W+x)*3;f[i]=clamp(c[0]*k);f[i+1]=clamp(c[1]*k);f[i+2]=clamp(c[2]*k);};
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  if(kind==='cloth'&&x>=150&&x<330&&y>=95&&y<265)put(x,y,scene.cloth,clothShade(x+40,y,0)*(.95+.05*Math.sin(t)));
  if(kind==='face'&&inEllipse(x,y,240,180,125,115))put(x,y,scene.skin,.85+hash(x,y)*.04);
 }
 return f;
}
const dimmed=(f:Uint8Array,k:number)=>f.map(v=>v*k);

/** `roomSeconds` of the empty room, then the person for `personSeconds`, then optionally `holdSeconds` with the cloth (or a face) in the centre box. The file loops, so the room phase comes round again. `dim` scales every pixel to simulate a dark room. */
export function video(scene:Scene,roomSeconds=7,personSeconds=9,{hold,holdSeconds=8,dim=1}:VideoOptions={}){
 const base=room(),frames:Uint8Array[]=[];
 for(let i=0;i<roomSeconds*FPS;i++)frames.push(base);
 for(let i=0;i<personSeconds*FPS;i++)frames.push(personFrame(base,i/FPS,scene).frame);
 if(hold)for(let i=0;i<holdSeconds*FPS;i++)frames.push(holdFrame(base,i/FPS,scene,hold));
 return y4m(dim===1?frames:frames.map(f=>dimmed(f,dim)));
}
