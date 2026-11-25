type Ctx=CanvasRenderingContext2D;
interface Figure {x:number;base:number;s:number;rim:string;pose:'stand'|'cross'|'hip'|'wide';cape:number;head:'round'|'hood'|'crest'|'bun'|'fins';face:number}
const FIGURES:Figure[]=[
 {x:.50,base:.80,s:.86,rim:'#ffd24a',pose:'stand',cape:0,head:'crest',face:0},
 {x:.17,base:.82,s:.84,rim:'#ff5d8f',pose:'cross',cape:0,head:'bun',face:1},
 {x:.84,base:.82,s:.84,rim:'#7dff7a',pose:'hip',cape:0,head:'fins',face:-1},
 {x:.06,base:.95,s:1,rim:'#4fd8ff',pose:'stand',cape:1,head:'hood',face:1},
 {x:.27,base:.93,s:.96,rim:'#c58bff',pose:'hip',cape:0,head:'round',face:1},
 {x:.73,base:.93,s:.98,rim:'#ff9a3c',pose:'wide',cape:-1,head:'crest',face:-1},
 {x:.94,base:.95,s:1,rim:'#ff4d4d',pose:'cross',cape:-1,head:'hood',face:-1},
];
const rnd=(i:number)=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const rr=(c:Ctx,x:number,y:number,w:number,h:number,r:number)=>{c.beginPath();c.roundRect(x,y,w,h,r);};
const unit=(h:number,f:Figure)=>h*.058*f.s;

/** One team member as a single path: head, shoulders, torso, legs, optional cape and headgear. */
function figurePath(w:number,h:number,f:Figure):Path2D {
 const r=unit(h,f),x=f.x*w,b=f.base*h,p=new Path2D(),sh=b-6.1*r;
 p.arc(x,b-7.1*r,r,0,Math.PI*2);p.closePath();
 if(f.head==='hood'){p.moveTo(x-r*1.5,b-6*r);p.bezierCurveTo(x-r*1.6,b-8.4*r,x+r*.4,b-9*r,x+f.face*r*1.4,b-7.4*r);p.lineTo(x+r*1.5,b-6*r);p.closePath();}
 if(f.head==='crest'){p.moveTo(x-r*.6,b-7.9*r);p.quadraticCurveTo(x-f.face*r*.2,b-9.2*r,x-f.face*r*1.7,b-8.9*r);p.quadraticCurveTo(x-f.face*r*.5,b-8.5*r,x+r*.6,b-7.9*r);p.closePath();}
 if(f.head==='bun'){p.moveTo(x+r*.9,b-8*r);p.arc(x+r*.55,b-8.1*r,r*.55,0,Math.PI*2);p.closePath();}
 if(f.head==='fins'){for(const d of [-1,1]){p.moveTo(x+d*r*.9,b-7.4*r);p.lineTo(x+d*r*1.9,b-8.5*r);p.lineTo(x+d*r*1.05,b-6.6*r);p.closePath();}}
 const sw=f.pose==='cross'?2.3:2,hw=f.pose==='wide'?1.3:1.05;
 p.moveTo(x-r*.45,sh-r*.2);p.lineTo(x+r*.45,sh-r*.2);p.lineTo(x+r*sw,sh+r*.35);p.lineTo(x+r*(sw-.1),sh+r*2.6);
 if(f.pose==='cross'){p.lineTo(x+r*(sw-.2),sh+r*3.4);p.lineTo(x-r*(sw-.2),sh+r*3.4);}
 p.lineTo(x+r*hw,sh+r*3.1);
 if(f.pose==='wide'){p.lineTo(x+r*2,b);p.lineTo(x+r*.9,b);p.lineTo(x,sh+r*4.6);p.lineTo(x-r*.9,b);p.lineTo(x-r*2,b);}
 else{p.lineTo(x+r*.95,b);p.lineTo(x+r*.1,b);p.lineTo(x+r*.05,sh+r*4.4);p.lineTo(x-r*.05,sh+r*4.4);p.lineTo(x-r*.1,b);p.lineTo(x-r*.95,b);}
 p.lineTo(x-r*hw,sh+r*3.1);p.lineTo(x-r*(sw-.1),sh+r*2.6);p.lineTo(x-r*sw,sh+r*.35);p.closePath();
 if(f.pose==='hip'){const d=f.face;p.moveTo(x+d*r*sw,sh+r*.9);p.lineTo(x+d*r*(sw+1.1),sh+r*2.5);p.lineTo(x+d*r*(sw-.1),sh+r*3.2);p.closePath();}
 if(f.cape){const d=f.cape;p.moveTo(x-d*r*.5,sh-r*.1);p.lineTo(x-d*r*sw,sh+r*.4);p.bezierCurveTo(x-d*r*(sw+1.2),sh+r*3,x-d*r*(sw+2.9),b-r*1.4,x-d*r*(sw+3.7),b);p.lineTo(x-d*r*.2,b-r*.2);p.closePath();}
 return p;
}

const sky=(c:Ctx,w:number,h:number)=>{
 const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#04060d');g.addColorStop(.45,'#0b1428');g.addColorStop(.74,'#0a1020');g.addColorStop(1,'#03050a');
 c.fillStyle=g;c.fillRect(0,0,w,h);
};
/** The hall itself: wall panels, light bars, tall windows and a polished floor, drawn once per size. */
function hall(c:Ctx,w:number,h:number){
 sky(c,w,h);
 const floor=h*.74;
 for(let i=0;i<9;i++){
  const x=w*i/8,g=c.createLinearGradient(x,0,x+w/8,0);g.addColorStop(0,'rgba(120,170,255,.06)');g.addColorStop(.06,'rgba(10,18,36,.0)');g.addColorStop(1,'rgba(0,0,0,.25)');
  c.fillStyle=g;c.fillRect(x,h*.04,w/8,floor-h*.04);
  c.fillStyle='rgba(90,150,255,.10)';c.fillRect(x,h*.04,Math.max(1,w*.002),floor-h*.04);
 }
 for(const x of [.2,.5,.8]){
  const ww=w*.1,wx=x*w-ww/2,g=c.createLinearGradient(0,h*.1,0,floor);g.addColorStop(0,'#0e2a52');g.addColorStop(1,'#07101f');
  c.fillStyle=g;c.beginPath();c.moveTo(wx,floor-h*.04);c.lineTo(wx,h*.22);c.quadraticCurveTo(wx+ww/2,h*.08,wx+ww,h*.22);c.lineTo(wx+ww,floor-h*.04);c.closePath();c.fill();
  c.strokeStyle='rgba(110,190,255,.35)';c.lineWidth=Math.max(1,w*.002);c.stroke();
  for(let i=0;i<26;i++){c.fillStyle=`rgba(190,225,255,${.25+rnd(i+x*50)*.5})`;const s=Math.max(1,w*.0025*rnd(i*3+x*9));c.fillRect(wx+ww*.1+rnd(i*7+x*3)*ww*.8,h*.2+rnd(i*11+x)*(floor-h*.3),s,s);}
 }
 const strip=c.createLinearGradient(0,0,w,0);strip.addColorStop(0,'rgba(60,200,255,0)');strip.addColorStop(.5,'rgba(60,200,255,.55)');strip.addColorStop(1,'rgba(60,200,255,0)');
 c.fillStyle=strip;c.fillRect(0,h*.03,w,Math.max(2,h*.008));c.fillRect(0,floor-h*.01,w,Math.max(2,h*.006));
 for(let i=0;i<7;i++){const x=w*(.08+i*.14),g=c.createLinearGradient(0,0,0,h*.2);g.addColorStop(0,'rgba(150,210,255,.28)');g.addColorStop(1,'rgba(150,210,255,0)');c.fillStyle=g;c.beginPath();c.moveTo(x-w*.012,0);c.lineTo(x+w*.012,0);c.lineTo(x+w*.05,h*.2);c.lineTo(x-w*.05,h*.2);c.closePath();c.fill();}
 const fg=c.createLinearGradient(0,floor,0,h);fg.addColorStop(0,'#101a2e');fg.addColorStop(.35,'#0a1222');fg.addColorStop(1,'#03060c');
 c.fillStyle=fg;c.fillRect(0,floor,w,h-floor);
 c.strokeStyle='rgba(80,170,255,.16)';c.lineWidth=1;
 for(let i=-10;i<=10;i++){c.beginPath();c.moveTo(w/2+i*w*.02,floor);c.lineTo(w/2+i*w*.22,h);c.stroke();}
 for(let i=1;i<6;i++){const y=floor+(h-floor)*Math.pow(i/6,1.7);c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
}
/** The team: each figure dark with a coloured rim light on the near edge and a soft glow, reflected faintly in the floor. */
function team(c:Ctx,w:number,h:number){
 const rim=Math.max(1.5,w*.0035);
 for(const f of [...FIGURES].sort((a,b)=>a.s-b.s)){
  const p=figurePath(w,h,f),r=unit(h,f);
  c.save();c.translate(0,f.base*h*2);c.scale(1,-1);c.globalAlpha=.1;c.fillStyle=f.rim;c.fill(p);c.restore();
  c.save();c.shadowColor=f.rim;c.shadowBlur=r*2.2;c.fillStyle=f.rim;c.translate((f.face||-1)*rim,0);c.fill(p);c.restore();
  c.save();c.fillStyle='#04060c';c.fill(p);c.restore();
  const g=c.createLinearGradient(0,(f.base-9*r),0,f.base*h);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(2,4,10,.55)');
  c.save();c.fillStyle=g;c.fill(p);c.restore();
 }
}
let layer:HTMLCanvasElement|null=null,layerKey='';
function staticLayer(w:number,h:number){
 const key=`${w}x${h}`;
 if(!layer||layerKey!==key){layer=document.createElement('canvas');layer.width=w;layer.height=h;layerKey=key;const c=layer.getContext('2d')!;hall(c,w,h);team(c,w,h);}
 return layer;
}
const glowText=(c:Ctx,t:string,x:number,y:number,col:string)=>{c.save();c.shadowColor=col;c.shadowBlur=8;c.fillStyle=col;c.fillText(t,x,y);c.restore();};
function card(c:Ctx,x:number,y:number,w:number,h:number,label:string,alpha:number){
 c.save();c.globalAlpha=alpha;
 c.shadowColor='rgba(70,210,255,.8)';c.shadowBlur=w*.06;
 rr(c,x,y,w,h,h*.1);c.fillStyle='rgba(8,24,44,.62)';c.fill();c.shadowBlur=0;
 c.lineWidth=Math.max(1,w*.008);c.strokeStyle='rgba(110,225,255,.85)';c.stroke();
 const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,'rgba(120,220,255,.16)');g.addColorStop(1,'rgba(120,220,255,0)');rr(c,x,y,w,h,h*.1);c.fillStyle=g;c.fill();
 c.strokeStyle='rgba(255,255,255,.9)';c.lineWidth=Math.max(1.5,w*.012);const k=h*.14;
 c.beginPath();c.moveTo(x,y+k);c.lineTo(x,y);c.lineTo(x+k,y);c.moveTo(x+w-k,y+h);c.lineTo(x+w,y+h);c.lineTo(x+w,y+h-k);c.stroke();
 c.fillStyle='rgba(180,235,255,.9)';c.font=`600 ${Math.round(h*.13)}px system-ui,sans-serif`;c.textBaseline='top';c.textAlign='left';
 c.fillText(label,x+w*.06,y+h*.1);
 c.restore();
}
function cards(c:Ctx,w:number,h:number,t:number,phrase:string){
 const s=w/640,f=(i:number)=>Math.sin(t*1.1+i*2.1)*h*.006,fl=(i:number)=>.9+.1*Math.sin(t*3+i*5);
 {
  const x=w*.03,y=h*.07+f(0),cw=w*.27,ch=h*.2;card(c,x,y,cw,ch,'TEAM ONLINE',fl(0));
  c.save();c.globalAlpha=fl(0);c.textBaseline='alphabetic';c.font=`700 ${Math.round(ch*.5)}px system-ui,sans-serif`;glowText(c,'7',x+cw*.07,y+ch*.76,'#8ff0ff');
  for(let i=0;i<7;i++){const col=FIGURES[i].rim,cx=x+cw*.36+i*cw*.088,cy=y+ch*.62,pulse=1+.2*Math.sin(t*2+i);c.save();c.shadowColor=col;c.shadowBlur=6*s;c.fillStyle=col;c.beginPath();c.arc(cx,cy,cw*.03*pulse,0,Math.PI*2);c.fill();c.restore();}
  c.restore();
 }
 {
  const cw=w*.26,ch=h*.17,x=w*.97-cw,y=h*.06+f(1);card(c,x,y,cw,ch,'BRIEFING ROOM',fl(1));
  c.save();c.globalAlpha=fl(1);
  const on=Math.sin(t*4)>-.2;c.fillStyle=on?'#ff4d4d':'rgba(255,77,77,.25)';c.beginPath();c.arc(x+cw*.1,y+ch*.58,ch*.07,0,Math.PI*2);c.fill();
  c.fillStyle='rgba(235,250,255,.95)';c.font=`700 ${Math.round(ch*.2)}px system-ui,sans-serif`;c.textBaseline='middle';c.fillText('LIVE',x+cw*.17,y+ch*.58);
  for(let i=0;i<9;i++){const bh=ch*(.12+.28*Math.abs(Math.sin(t*2.2+i*1.3)));c.fillStyle='rgba(120,230,255,.85)';c.fillRect(x+cw*.5+i*cw*.05,y+ch*.9-bh,cw*.03,bh);}
  c.restore();
 }
 {
  const cw=w*.3,ch=h*.15,x=w*.97-cw,y=h*.27+f(2);card(c,x,y,cw,ch,'MESSAGE',fl(2));
  c.save();c.globalAlpha=fl(2);c.textBaseline='middle';c.textAlign='left';
  let size=Math.round(ch*.3);c.font=`700 ${size}px system-ui,sans-serif`;
  while(size>8&&c.measureText(phrase).width>cw*.86){size--;c.font=`700 ${size}px system-ui,sans-serif`;}
  glowText(c,phrase,x+cw*.07,y+ch*.62,'#ffffff');c.restore();
 }
}
function light(c:Ctx,w:number,h:number,t:number){
 c.save();c.globalCompositeOperation='lighter';
 for(let i=0;i<2;i++){
  const x=((t*(.035+i*.02)+i*.5)%1.4-.2)*w,bw=w*.18,g=c.createLinearGradient(x-bw,0,x+bw,0);
  g.addColorStop(0,'rgba(120,190,255,0)');g.addColorStop(.5,'rgba(150,215,255,.10)');g.addColorStop(1,'rgba(120,190,255,0)');
  c.fillStyle=g;c.beginPath();c.moveTo(x-bw*.2,0);c.lineTo(x+bw*.2,0);c.lineTo(x+bw*1.4,h);c.lineTo(x-bw*1.0,h);c.closePath();c.fill();
 }
 for(let i=0;i<34;i++){
  const px=(rnd(i)*w+Math.sin(t*.3+i)*w*.01)%w,py=((rnd(i+50)-t*.01*(.5+rnd(i+90)))%1+1)%1*h,a=.15+.35*rnd(i+7)*(.6+.4*Math.sin(t*1.5+i));
  c.fillStyle=`rgba(170,220,255,${a})`;c.fillRect(px,py,Math.max(1,w*.0025),Math.max(1,w*.0025));
 }
 c.restore();
}
/** The built-in hero hall, or the user's own picture cover-fitted, with the floating call cards and moving light on top. */
export function drawScene(c:Ctx,w:number,h:number,now:number,phrase:string,image:CanvasImageSource|null,imageSize?:{w:number;h:number}){
 const t=now/1000;
 if(image&&imageSize&&imageSize.w>0&&imageSize.h>0){
  const k=Math.max(w/imageSize.w,h/imageSize.h),dw=imageSize.w*k,dh=imageSize.h*k;
  c.drawImage(image,(w-dw)/2,(h-dh)/2,dw,dh);
  const v=c.createRadialGradient(w/2,h/2,h*.3,w/2,h/2,h*.9);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.35)');c.fillStyle=v;c.fillRect(0,0,w,h);
 }else{
  c.drawImage(staticLayer(w,h),0,0);
  c.save();for(const f of FIGURES){
   const r=unit(h,f),x=f.x*w+f.face*r*.28,y=f.base*h-7.15*r,a=.75+.25*Math.sin(t*1.7+f.x*9);
   c.shadowColor=f.rim;c.shadowBlur=r*.9;c.fillStyle=f.rim;c.globalAlpha=a;
   for(const d of [-1,1]){c.beginPath();c.ellipse(x+d*r*.38,y,r*.2,r*.1,0,0,Math.PI*2);c.fill();}
  }c.restore();
 }
 light(c,w,h,t);cards(c,w,h,t,phrase);
}

/** An original wraparound visor: dark frame, curved ruby lens with a moving sheen, side pieces and a red glow, centred on (cx,cy) and W wide. */
export function drawVisor(c:Ctx,cx:number,cy:number,W:number,now:number){
 const H=W*.3,t=now/1000;
 c.save();c.translate(cx,cy);
 c.save();c.globalCompositeOperation='lighter';
 const halo=c.createRadialGradient(0,0,W*.05,0,0,W*.85);halo.addColorStop(0,'rgba(255,40,30,.38)');halo.addColorStop(1,'rgba(255,0,0,0)');c.fillStyle=halo;c.fillRect(-W,-W,W*2,W*2);
 c.restore();
 for(const d of [-1,1]){
  c.save();c.translate(d*W*.5,H*.02);c.rotate(d*.18);
  rr(c,-W*.045,-H*.3,W*.09,H*.62,W*.02);c.fillStyle='#14080b';c.fill();c.strokeStyle='#3a1218';c.lineWidth=Math.max(1,W*.008);c.stroke();
  c.shadowColor='#ff2a2a';c.shadowBlur=W*.05;c.fillStyle='#ff4040';c.beginPath();c.arc(0,-H*.05,W*.012,0,Math.PI*2);c.fill();
  c.restore();
 }
 const frame=new Path2D();
 frame.moveTo(-W*.5,-H*.3);frame.quadraticCurveTo(0,-H*.85,W*.5,-H*.3);frame.lineTo(W*.47,H*.14);frame.quadraticCurveTo(0,H*.68,-W*.47,H*.14);frame.closePath();
 const fg=c.createLinearGradient(0,-H*.6,0,H*.5);fg.addColorStop(0,'#3a1219');fg.addColorStop(.5,'#160608');fg.addColorStop(1,'#0a0305');
 c.fillStyle=fg;c.fill(frame);c.lineWidth=Math.max(1,W*.01);c.strokeStyle='#050204';c.stroke(frame);
 const lens=new Path2D();
 lens.moveTo(-W*.455,-H*.2);lens.quadraticCurveTo(0,-H*.66,W*.455,-H*.2);lens.lineTo(W*.43,H*.09);lens.quadraticCurveTo(0,H*.5,-W*.43,H*.09);lens.closePath();
 c.save();c.shadowColor='#ff1a1a';c.shadowBlur=W*.1;
 const lg=c.createRadialGradient(0,-H*.05,W*.02,0,-H*.05,W*.5);lg.addColorStop(0,'#ff6a55');lg.addColorStop(.35,'#ec1727');lg.addColorStop(1,'#5b000e');
 c.fillStyle=lg;c.fill(lens);c.restore();
 c.save();c.clip(lens);
 const sx=(((t*.45)%1.6)-.3)*W-W*.5,sg=c.createLinearGradient(sx-W*.1,0,sx+W*.1,0);sg.addColorStop(0,'rgba(255,230,220,0)');sg.addColorStop(.5,'rgba(255,230,220,.55)');sg.addColorStop(1,'rgba(255,230,220,0)');
 c.fillStyle=sg;c.fillRect(-W,-H,W*2,H*2);
 c.strokeStyle='rgba(255,200,190,.65)';c.lineWidth=Math.max(1,H*.05);c.beginPath();c.moveTo(-W*.4,-H*.24);c.quadraticCurveTo(0,-H*.6,W*.4,-H*.24);c.stroke();
 c.fillStyle='rgba(255,220,200,.55)';c.fillRect(-W*.45,-H*.05,W*.9,Math.max(1,H*.05));
 c.restore();
 c.restore();
}
/** The optic beam: a tapered red bolt with a white core shooting from the visor toward the far side of the frame, fading as it goes. */
export function drawBeam(c:Ctx,cx:number,cy:number,W:number,w:number,look:{len:number;alpha:number}){
 if(look.alpha<=0||look.len<=0)return;
 const H=W*.3,dir=cx<w/2?1:-1,x0=cx+dir*W*.45,len=(dir>0?w-x0:x0)*look.len+W*.2,x1=x0+dir*len,T=H*.9;
 c.save();c.globalCompositeOperation='lighter';c.globalAlpha=look.alpha;
 for(const [k,col] of [[3.2,'rgba(255,30,20,.22)'],[1.5,'rgba(255,50,30,.7)'],[.5,'rgba(255,235,225,1)']] as [number,string][]){
  const g=c.createLinearGradient(x0,0,x1,0);g.addColorStop(0,col);g.addColorStop(.85,col);g.addColorStop(1,'rgba(255,0,0,0)');
  c.fillStyle=g;c.beginPath();c.moveTo(x0,cy-T*k*.5);c.lineTo(x1,cy-T*k*.18);c.lineTo(x1,cy+T*k*.18);c.lineTo(x0,cy+T*k*.5);c.closePath();c.fill();
 }
 const f=c.createRadialGradient(x0,cy,0,x0,cy,W*.5);f.addColorStop(0,'rgba(255,240,230,.9)');f.addColorStop(.3,'rgba(255,60,40,.5)');f.addColorStop(1,'rgba(255,0,0,0)');c.fillStyle=f;c.fillRect(x0-W*.5,cy-W*.5,W,W);
 c.restore();
}
/** A speech bubble beside the head on the side with more room, its tail toward the head. */
export function drawCaption(c:Ctx,text:string,w:number,h:number,head:{x:number;top:number;w:number;eye:number},alpha:number){
 if(alpha<=0)return;
 const size=Math.round(Math.max(13,w*.036)),pad=size*.7,maxW=w*.34;
 c.save();c.globalAlpha=alpha;c.font=`700 ${size}px system-ui,sans-serif`;c.textBaseline='middle';c.textAlign='left';
 const words=text.split(' '),lines:string[]=[];let line='';
 for(const word of words){const next=line?line+' '+word:word;if(line&&c.measureText(next).width>maxW-pad*2){lines.push(line);line=word;}else line=next;}
 if(line)lines.push(line);
 const tw=Math.min(maxW-pad*2,Math.max(...lines.map(l=>c.measureText(l).width))),bw=tw+pad*2,bh=lines.length*size*1.25+pad*1.2,right=head.x<.5;
 const hx=head.x*w,hw=head.w*w,gap=size*.9;
 let bx=right?hx+hw/2+gap:hx-hw/2-gap-bw;bx=Math.max(w*.02,Math.min(w*.98-bw,bx));
 const by=Math.max(h*.03,Math.min(h*.9-bh,head.eye*h+size*1.4));
 c.shadowColor='rgba(0,0,0,.5)';c.shadowBlur=size*.6;c.fillStyle='rgba(255,255,255,.97)';
 rr(c,bx,by,bw,bh,size*.8);c.fill();
 const ty=by+Math.min(bh-size*.8,size*.9),tx=right?bx:bx+bw;
 c.beginPath();c.moveTo(tx,ty-size*.4);c.lineTo(tx+(right?-1:1)*gap*.9,ty+size*.1);c.lineTo(tx,ty+size*.4);c.closePath();c.fill();
 c.shadowBlur=0;c.fillStyle='#10131a';
 lines.forEach((l,i)=>c.fillText(l,bx+pad,by+pad*.6+size*.625+i*size*1.25));
 c.restore();
}
