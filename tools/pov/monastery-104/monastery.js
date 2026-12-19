"use strict";
// CRCH, SLP 278. Локальный ноль находится под осью главного барабана.
const W=286,H=332,OX=153.5,OY=233,PI=Math.PI,sin=Math.sin,cos=Math.cos;
const rad=a=>a*PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sub=(a,b)=>a.map((x,i)=>x-b[i]),add=(a,b)=>a.map((x,i)=>x+b[i]),mul=(a,s)=>a.map(x=>x*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/(Math.hypot(...a)||1));
function ground(u,v){return [v-OY+(u-OX)*.5,v-OY-(u-OX)*.5]}
function buildMonastery(){
 const faces=[];
 let part='Основание';
 function face(a,b,c,d,m,uv){
  const f={p:[a,b,c,d],n:unit(cross(sub(d,a),sub(b,a))),part,m};
  if(uv)f.textureUV=uv;
  faces.push(f)
 }
 function box(x,y,z,w,d,h,m,top=m){
  const v=(s,t,k)=>[x+s*w*.5,y+t*d*.5,z+k*h];
  const a=v(-1,1,0),b=v(1,1,0),c=v(1,-1,0),d0=v(-1,-1,0);
  const p=v(-1,1,1),q=v(1,1,1),r=v(1,-1,1),s=v(-1,-1,1);
  face(a,b,q,p,m);face(b,c,r,q,m);face(c,d0,s,r,m);face(d0,a,p,s,m);
  face(p,q,r,s,top);face(d0,c,b,a,m)
 }
 // Локальная плоскость фасада. Одна и та же арка подходит прямой стене и барабану.
 function arch(x,y,z,t,w,h,rim=1.4,door=false){
  const r=w/2,H=h-r;
  const p=(u,v,k)=>[x+cos(t)*u+sin(t)*k,y-sin(t)*u+cos(t)*k,z+v];
  const curve=(i,R,k)=>p(-R*cos(i),H+R*sin(i),k);
  const steps=door?16:8,depth=door?3.8:1.15;
  const panel=door?'door':'glass',trim=door?'stone':'trim';
  function band(a,b,c,d,m){
   const uv=!door&&(sin(t)+cos(t)<.32||part==='Световой барабан'&&sin(t)+cos(t)<.8)?[a,b,c,d].map(q=>{
    const u=(q[0]-x)*cos(t)-(q[1]-y)*sin(t);
    return [154+u*7/w,115-(q[2]-z)*33/h]
   }):null;
   face(a,b,c,d,m,uv)
  }
  band(p(-r,0,.32),p(r,0,.32),p(r,H,.32),p(-r,H,.32),panel);
  for(const s of [-1,1]){
   const a=s*r,b=s*(r+rim);
   face(p(a,0,depth),p(b,0,depth),p(b,H,depth),p(a,H,depth),trim);
   for(const u of [a,b])face(p(u,0,0),p(u,0,depth),p(u,H,depth),p(u,H,0),trim)
  }
  for(let i=0;i<steps;i++){
   const a=i*PI/steps,b=(i+1)*PI/steps;
   band(p(0,H,.32),curve(b,r,.32),curve(a,r,.32),p(0,H,.32),panel);
   face(curve(a,r,depth),curve(b,r,depth),curve(b,r+rim,depth),curve(a,r+rim,depth),trim);
   for(const R of [r,r+rim])face(curve(a,R,0),curve(b,R,0),curve(b,R,depth),curve(a,R,depth),trim)
  }
 }
 function ring(x,y,z,r,h,R,m,N=32){
  const p=(i,a,b)=>[x+a*sin(2*PI*i/N),y+a*cos(2*PI*i/N),b];
  for(let i=0;i<N;i++){
   const a=p(i,r,z),b=p(i+1,r,z),c=p(i+1,R,z+h),d=p(i,R,z+h);
   let uv;
   if(m==='cone'&&sin((i+.5)*2*PI/N)+cos((i+.5)*2*PI/N)<.36){
    const j=N/8+(i%6)-3;
    uv=[p(j,r,z),p(j+1,r,z),p(j+1,R,z+h),p(j,R,z+h)].map(sourcePoint)
   }
   face(a,b,c,d,m,uv);
   if(R>0)face([x,y,z+h],d,c,[x,y,z+h],m);
   if(r>0)face([x,y,z],b,a,[x,y,z],m)
  }
 }
 function drum(x,y,z,r,eave,top,count){
  ring(x,y,z,r,eave-z,r,'stone');
  ring(x,y,z,r+1.2,4,r+1.2,'base');
  ring(x,y,z+4,r+1.3,2,r,'trim');
  ring(x,y,eave-6,r+.6,3,r+1.3,'base');
  ring(x,y,eave-3,r+1.3,3,r+2.5,'trim');
  for(let i=0;i<count;i++){
   const t=PI/4+i*2*PI/count;
   arch(x+r*sin(t),y+r*cos(t),z+10,t,8.4,34);
  }
  const R=r+4.45;
  ring(x,y,eave,R,2,R,'edge');
  ring(x,y,eave+2,R,top-eave-2,0,'cone')
 }
 // Крестообразная кровля с четырьмя фронтонами.
 function wing(i,len,w,low,high){
  const t=i*PI/2,dx=sin(t),dy=cos(t);
  const p=(u,v,z)=>[dx*v+dy*u,dy*v-dx*u,z];
  const block=(u,v,z,a,b,h,m)=>{
   const [x,y]=p(u,v,z);
   box(x,y,z,i%2?b:a,i%2?a:b,h,m)
  };
  block(0,len/2,0,2*w,len,low,'stone');
  block(0,len/2,0,2*w+2,len+2,5,'base');
  for(const s of [-1,1])block(s*w,len/2,low-6,2,len,4,'trim');
  const peak=p(0,len,high);
  face(p(-w,len,low),p(w,len,low),peak,peak,'stone');
  for(const s of [-1,1]){
   const edge=s*(w+2),pts=[p(0,0,high+2),p(0,len+2,high+2),p(edge,len+2,low),p(edge,0,low)];
   if(s<0)pts.reverse();
   const lower=pts.map(a=>sub(a,[0,0,3.25]));
   face(...pts,'tiles');face(...lower.slice().reverse(),'edge');
   for(let k=0;k<4;k++){
    const j=(k+1)%4;face(lower[k],lower[j],pts[j],pts[k],'blue')
   }
   block(s*(w-1),len-1,4,2.9,3,low-6,'trim')
  }
  if(i!==0)for(const j of [-1,0,1]){
   arch(...p(j*20,len,i===2?57:63),t,9,j?27:41,1.7);
   if(i!==1)arch(...p(j*20,len,13),t,9,32)
  }
 }
 part='Неф';
 wing(0,67,33,90,124);wing(1,74,36,94,124);
 wing(2,62,32,89,122);
 // Низкая западная галерея остаётся под силуэтом поперечного нефа.
 box(-40,0,0,18,78,59,'stone');
 box(-40,0,0,20,79,5,'base');
 box(-40,0,57,19,79,3,'trim');
 const west=[[-30,39,77],[-30,-39,77],[-51,-39,62],[-51,39,62]];
 const ledge=west.map(p=>sub(p,[0,0,3]));
 face(...west,'tiles');face(...ledge.slice().reverse(),'edge');
 for(let i=0;i<4;i++){
  const j=(i+1)%4;
  face(ledge[i],ledge[j],west[j],west[i],'blue')
 }
 for(const s of [-1,1]){
  const top=[-31,s*39,75];face([-31,s*39,59],[-49,s*39,59],top,top,'stone')
 }
 for(const y of [-24,-8,8,24])arch(-49,y,12,-PI/2,8,34);
 part='Боковые приделы';
 for(const a of [-1,1])for(const b of [-1,1]){
  const start=faces.length;
  const x=a*41,y=b*53;
  box(x,y-b*1.5,0,19,32,66,'stone');
  box(x,y-b*1.5,0,21,32,5,'base');
  const pts=[[30,69,83],[52,69,69],[52,35,69],[30,35,83]].map(([u,v,z])=>[a*u,b*v,z]);
  if(a*b<0)pts.reverse();
  const low=pts.map(p=>sub(p,[0,0,4]));
  face(...pts,'tiles');face(...low.slice().reverse(),'edge');
  for(let i=0;i<4;i++){
   const j=(i+1)%4;face(low[i],low[j],pts[j],pts[i],'blue')
  }
  const p=[a*31,b*67.5,66],q=[a*50.5,b*67.5,66],r=[a*31,b*67.5,81];
  face(p,q,r,r,'stone');
  arch(a*50.5,y,25,a*PI/2,8,27);
  arch(x,b*67.5,6,b>0?0:PI,8,37,2,true);
  if(b<0){
   // Дальний придел короче. Общие вершины сдвигаем только один раз.
   const points=new Set(faces.slice(start).flatMap(f=>f.p));
   for(const p of points)if(p[1]<-39)p[1]+=Math.min(6.5,(-39-p[1])*.31)
  }
 }
 part='Световой барабан';
 box(0,0,87,56,56,37,'stone');
 box(0,0,120,58,58,4,'base');
 box(0,0,123,59,59,3,'trim');
 drum(0,0,126,27.7,185,233,14);
 part='Апсида';
 drum(9,77,0,25.45,62,108,13);
 part='Портал';
 box(84,0,0,20,74,53,'stone');
 for(const y of [-35,-17,17,35])box(94,y,0,2.7,3.1,52,'base');
 for(const y of [-27,27])arch(94,y,1,PI/2,9,36,1.7);
 arch(94,0,0,PI/2,28,47,4,true);
 for(const s of [-1,1]){
  const pts=[[73,0,72],[96,0,72],[96,s*38,55],[73,s*38,55]];
  if(s>0)pts.reverse();
  const low=pts.map(p=>sub(p,[0,0,3.4]));
  face(...pts,'tiles');face(...low.slice().reverse(),'edge');
  for(let i=0;i<4;i++){
   const j=(i+1)%4;face(low[i],low[j],pts[j],pts[i],'blue')
  }
 }
 const tip=[94,0,70];face([94,37,53],[94,-37,53],tip,tip,'stone');
 part='Мощение';
 for(let i=0;i<8;i++)for(let j=0;j<4;j++){
  if(i>5&&j===0)continue;
  box(66+8.95*j,40+i*8.1,.02,8.89,8.05,.64,'path')
 }
 for(let j=0;j<3;j++)box(54+4*j,53,0,4,24,4-j*1.3,'base','path');
 for(const x of [63,89]){
  const y=x===63?79:52;
  ring(x,y,0,3,7,3.5,'base',8);ring(x,y,7,3.8,15,0,'tree',8)
 }
 // Скрытые и почти касательные скаты получают черепицу с юго-восточного ската.
 for(const f of faces){
  const [a,b]=f.n;
  if(f.m==='tiles'&&f.part==='Портал'&&b<0){
   f.textureUV=f.p.map(([x,y,z])=>sourcePoint([x,-y,z]))
  }else if(f.m==='tiles'&&(a+b<.1||f.p.every(p=>p[0]<0||p[1]<0))){
   const axis=Math.abs(a)>Math.abs(b)?1:0;
   const along=f.p.map(p=>p[axis]),heights=f.p.map(p=>p[2]);
   const fraction=(v,A)=>(v-Math.min(...A))/(Math.max(...A)-Math.min(...A)||1);
   f.textureUV=f.p.map(p=>{
    const x=36+fraction(p[axis],along)*34,y=35-fraction(p[2],heights)*32;
    return sourcePoint([x,y,126-y*.75])
   })
  }
 }
 return faces
}
function material(m,x,y,z,n,src){
 const wrap=(v,d)=>(Math.floor(v)%d+d)%d;
 // Длину ряда на барабанах считаем по дуге, без смены оси у диагонали.
 const upper=Math.abs(Math.hypot(x,y)-27.7)<3.5&&z>=126;
 const apse=Math.abs(Math.hypot(x-9,y-77)-25.45)<3.5&&z<=62;
 const u=upper?27.7*Math.atan2(y,x):apse?25.45*Math.atan2(y-77,x-9):Math.abs(n[0])>.65?y:x;
 function sample(i,j){
  const p=4*(Math.floor(i)+W*Math.floor(j));
  return src[p]<<16|src[p+1]<<8|src[p+2]
 }
 const a=wrap(u,12);
 switch(m){
  case 'tiles':case 'cone':return sample(173+wrap(x,21),149+wrap(y,16));
  case 'blue':return 0x1b3798;
  case 'trim':{
   const i=wrap(u,22);
   return sample(145+i,133-Math.abs(i-8)*.45+wrap(-z,3))
  }
  case 'glass':{
   const i=wrap(u,7),j=wrap(z,29);
   return sample(150+i,84+j)
  }
  case 'door':return 0x6c3d21;
  case 'edge':return 0x46270c;
  case 'base':return sample(65+wrap(u,23),286+wrap(-z,5));
  case 'path':return sample(144+a,314+wrap(y,7));
  case 'tree':return 0x254214;
  default:{
   // Два простенка по обе стороны окна нижнего придела.
   const {along,joint,key,gain}=bond(u,z,6,104);
   const left=key&1,dx=along*6;
   const px=(left?140:161)+dx;
   const py=(left?240:229)+(key>>>8)%31+(1-joint)*5-dx*.5;
   return shadePiece(sample(px,py),gain)
  }
 }
}
function monasteryData(id,rgba){
 if(id!==0||rgba.length!==W*H*4)throw Error('Ожидается CRCH 286 × 332');
 const mesh=prepareModel(buildMonastery(),rgba,{stone:1.04,trim:1.08},material);
 const roof=[roofPatch({data:rgba,w:W,h:H},[155,158,33,-24,16,10]),
  roofPatch({data:rgba,w:W,h:H},[100,146,27,-12,13,17])];
 for(const f of mesh.faces){
  if(f.m==='tiles'&&f.textureUV)coverSlope(f,roof,[6,3.6,.95],104);
  if(f.textureUV||!['stone','base','trim','glass'].includes(f.m))continue;
  const [nx,ny,nz]=f.n;
  f.light=clamp(.96+.22*nx-.15*ny+.12*nz,.70,1.13)
 }
 return mesh
}
