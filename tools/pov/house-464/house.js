"use strict";
// Дом HOUS3, SLP 2244. X и Y отсчитываются от опорной точки исходного тайла.
const W=226,H=182,OX=112,OY=139,PI=Math.PI,sin=Math.sin,cos=Math.cos;
const rad=a=>a*PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sub=(a,b)=>a.map((x,i)=>x-b[i]),add=(a,b)=>a.map((x,i)=>x+b[i]),mul=(a,s)=>a.map(x=>x*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/(Math.hypot(...a)||1));
function ground(u,v){return [v-OY+(u-OX)*.5,v-OY-(u-OX)*.5]}
function buildHouse(){
 const faces=[];
 let part='Фахверк';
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
 function rod(a,b,r,m='wood',n=4,R=r,cap=m){
  const axis=unit(sub(b,a)),e=unit(cross(axis,Math.abs(axis[2])>.96?[1,0,0]:[0,0,1])),f=cross(e,axis);
  const v=(p,i,radius)=>{
   const t=(i+.5)*2*PI/n;
   return add(p,mul(add(mul(e,cos(t)),mul(f,sin(t))),radius/(n===4?Math.SQRT1_2:1)))
  };
  for(let i=0;i<n;i++){
   const p=v(a,i,r),q=v(a,i+1,r),s=v(b,i,R),t=v(b,i+1,R);
   face(p,q,t,s,m);face(b,s,t,b,cap);face(a,q,p,a,cap)
  }
 }
 function ring(x,y,z,r,h,m,R=r,top=m){rod([x,y,z],[x,y,z+h],r,m,16,R,top)}
 function plinth(x,y,w,d,h){
  box(x,y,0,w+.95,d+.95,6.8,'masonry');
  box(x,y,6.6,w,d,h-6.6,'lime');
  box(x,y,6.2,w+1.5,d+1.5,2.9,'blue');
  box(x,y,9,w+1.75,d+1.75,1.65,'wood')
 }
 // Стены под фронтонами и выступающая низкая часть дома.
 const ridge=-28.75,front=36.8,back=-48,peak=80.74,run=24.5,drop=27.65;
 const height=x=>peak-Math.abs(x-ridge)*drop/run;
 plinth(-27.4,-5.6,38.8,84.8,54.2);
 plinth(4.65,23.5,24.5,26.6,23.5);
 function gable(y,sign){
  const left=[-46.8,y,height(-46.8)-1],right=[-8,y,height(-8)-1],p=[ridge,y,peak-1];
  const [a,b]=sign===1?[left,right]:[right,left];
  face([a[0],y,53],[b[0],y,53],b,a,'lime');
  face(a,b,p,p,'lime');
  const v=(x,z)=>[x,y+sign*.46,z];
  const beam=(x,z,u,h,r=.82)=>rod(v(x,z),v(u,h),r,'wood');
  for(const z of sign>0?[14,34.3,53.8]:[10,30,52])beam(-46.6,z,-8,z,1.1);
  beam(ridge,52,ridge,peak-1,1.04);
  for(const x of [-46.1,sign>0?-25.6:-28.2,-8.4])beam(x,8,x,54,1.05);
  for(const k of [-1,1]){
   beam(ridge,52,ridge+12*k,65,.92);
   beam(ridge+19*k,52,ridge+10*k,sign>0?35:31,.82);
   beam(ridge,peak-2,ridge+20*k,55,1.12)
  }
 }
 gable(front,1);gable(back,-1);
 box(-27.45,front+.28,6.8,38.7,.64,6.4,'blue');
 // Подшивка между верхней обвязкой и скатами.
 for(const x of [-46.8,-8]){
  const y1=x===-8?10.2:front;
  face([x,back,54],[x,y1,54],[x,y1,height(x)-1],[x,back,height(x)-1],'lime')
 }
 for(let x of [-47.15,-7.5]){
  for(const z of [10,30,52])box(x,-5.6,z-1,1.65,86,2,'wood');
  for(const y of [-47.5,-31,-13,7,22,36.1])box(x,y,8.4,1.86,1.9,47,'wood');
  for(const y of x< -40?[-29,9]:[9,23])rod([x,y,30.4],[x,y+13.4,51],.88,'wood');
  if(x< -40)for(const y of [-45,-11,24])rod([x,y,10],[x,y+12,29],.93,'wood')
 }
 // За длинным свесом нет исходных пикселей стены. Продлеваем штукатурку
 // с простенка под окном, не перенося кромку черепицы на стену.
 const plaster=[[151,40],[156.8,37.1],[156.8,25],[151,27.9]];
 face([-7.96,10.2,10],[-7.96,-13.4,10],[-7.96,-13.4,52],[-7.96,10.2,52],'lime',plaster);
 rod([-7.02,6.45,51],[-7.02,-12,31.2],.98,'wood');
 rod([-7.02,6.45,11],[-7.02,-12,29.2],.98,'wood');
 // Стёкла и решётки остаются текстурой на тонкой плоскости за рамой.
 function windowAt(x,y,z,side,w=11,h=15){
  const dx=[1,0,-1,0][side],dy=[0,-1,0,1][side];
  const q=(u,v,t)=>[x+dx*u-dy*t,y+dy*u+dx*t,z+v];
  const uv=[[138.1,94.5],[147.4,89.85],[147.4,78.35],[138.1,83]];
  face(q(-w/2,0,.28),q(w/2,0,.28),q(w/2,h,.28),q(-w/2,h,.28),'glass',side>=2?uv:null);
  for(let i of [-1,1])rod(q(i*w/2,-.5,.68),q(i*w/2,h+.4,.68),.69,'wood');
  rod(q(-w*.6,-.5,.95),q(w*.6,-.5,.95),.94,'sill');
  rod(q(-w*.58,h+.25,.6),q(w*.58,h+.25,.6),.78,'wood');
  if(side>=2)rod(q(-w*.59,-1,1.27),q(w*.59,-1,1.27),.85,'oak')
 }
 for(const x of [-39.45,-12.4])windowAt(x,front,15.3,0,10.6,17.9);
 windowAt(-8,-38.4,31,1,11.6,15.8);
 windowAt(-39,back,12,2);windowAt(-17,back,12,2);
 for(const y of [-39,-3,29.3])windowAt(-46.8,y,32,3,10.2,15.8);
 for(const y of [-21,15])windowAt(-46.8,y,12,3);
 part='Вход';
 box(-7.5,-21.8,1.8,1.74,14,45,'shade');
 box(-6.43,-21.8,2,.7,12.9,43.2,'door');
 for(const y of [-28.5,-14.8])box(-6.25,y,2,2.22,1.69,44.2,'wood');
 box(-6.1,-21.7,45,2.47,16,2.3,'wood');
 box(-5,-21.7,.2,6.8,16,3.1,'stone');
 box(-.4,-21.7,.12,3.25,18.4,1.48,'stone');
 rod([-6,-17.4,18],[-4.8,-17.4,18],.84,'iron',7);
 for(const y of [36.8,10.2]){
  const s=y===36.8?1:-1;
  for(const z of [11,22])box(4.5,y+.52*s,z,25.4,1.55,1.85,'wood');
  for(const x of [4.2,16.9])box(x,y+.5*s,8.7,1.7,1.75,height(x)-9.6,'wood');
  const a=[-8,y,23],b=[17,y,23],c=[17,y,height(17)-1.6],d=[-8,y,height(-8)-1.6];
  if(s===1)face(a,b,c,d,'lime');else face(b,a,d,c,'lime');
  rod([-7.8,y+.52*s,23],[16.8,y+.52*s,23],.92,'wood')
 }
 box(16.9,23.5,22.8,1.35,26.6,height(17)-24.2,'wood');
 box(17.3,23.5,10.5,1.7,27,1.8,'wood');
 box(17.35,23.5,20.75,1.85,27.5,1.85,'wood');
 box(17.4,23.5,8.6,1.55,1.75,13.1,'wood');
 part='Кровля';
 // Ближний скат продолжается над пристройкой. Задний скат разворачивается
 // на узор видимого участка той же кровли без проекции окон и трубы.
 const eave=37.8,far=-52.45;
 function roof(x0,x1,y0,y1,mirror=false){
  const v=(x,y)=>[x,y,height(x)],a=v(x0,y1),b=v(x1,y1),c=v(x1,y0),d=v(x0,y0);
  const texture=mirror?[a,b,c,d].map(([x,y])=>{
   const u=ridge+1.45+(ridge-x)*.831;
   return sourcePoint([u,y*.961,height(u)])
  }):null;
  face(a,b,c,d,'tiles',texture);
  const below=[a,b,c,d].map(p=>sub(p,[0,0,2.14]));
  face(...below.slice().reverse(),'eaves');
  for(let i=0;i<4;i++){
   const j=(i+1)%4,top=[a,b,c,d];
   face(below[i],below[j],top[j],top[i],'eaves')
  }
 }
 roof(ridge-run,ridge,far,eave,true);
 roof(ridge,ridge+run,far,eave);
 roof(ridge+run,19.3,7.2,eave);
 rod([ridge,eave,peak],[ridge,far,peak],1.02,'ridge',8);
 for(const y of [far+1.1,eave-.85]){
  for(const side of [-1,1]){
   const end=side===1&&y>0?19.2:ridge+side*23.8;
   rod([ridge,y,peak-2.14],[end,y,height(end)-2.14],1.06,'wood')
  }
 }
 part='Дымоход';
 const cx=-24.9,cy=-56.55;
 box(cx,cy,0,29.4,16.35,19,'lime');
 box(cx,cy,0,29.6,16.4,4.8,'masonry');
 function taper(x,y,z,a,b,h,d){
  const v=(sx,sy,t)=>[x+sx*(a-t*d),y+sy*(b-t*d*.57),z+t*h];
  for(let k of [-1,1]){
   face(v(-k,k,0),v(k,k,0),v(k,k,1),v(-k,k,1),'lime');
   face(v(k,k,0),v(k,-k,0),v(k,-k,1),v(k,k,1),'lime',k===1?[[153,43],[156.8,41.1],[156.8,30],[153,31.9]]:null)
  }
 }
 taper(cx,cy,19,14.7,8.175,24,5.7);
 box(cx,cy,42,18.6,10,1.8,'rim');
 box(cx,cy,42,18,9.65,39,'lime');
 box(cx,cy,79,19.2,10.2,4,'blue');
 box(cx,cy,83,19.2,10.45,1.5,'sill');
 box(cx,cy,84.4,17.9,8.8,.4,'shade');
 for(let i of [-1,1]){
  box(cx,cy+4.33*i,84.4,18.65,1.95,6.95,'stone','rim');
  box(cx+8.35*i,cy,84.4,1.96,7.1,6.95,'stone','rim')
 }
 part='Колодец';
 const wx=38.36,wy=-38.39;
 const off=(x,y,z)=>[wx+x,wy+y,z];
 const circle=(r,z,j)=>off(r*cos(j*PI/12),r*sin(j*PI/12),z);
 for(let i=0;i<24;i++){
  const j=i+1;
  face(circle(11.45,0,j),circle(11.45,0,i),circle(11.45,15.32,i),circle(11.45,15.32,j),'masonry');
  face(circle(8.4,6,i),circle(8.4,6,j),circle(8.4,16,j),circle(8.4,16,i),'well');
  face(circle(11.95,14.9,i),circle(11.95,14.9,j),circle(11.95,16.18,j),circle(11.95,16.18,i),'stone');
  face(circle(8.4,16.18,i),circle(8.4,16.18,j),circle(11.95,16.18,j),circle(11.95,16.18,i),'rim')
 }
 ring(wx,wy,5,8.5,.72,'well',8.5,'shade');
 for(const s of [-1,1]){
  box(wx+s*13.96,wy,0,3.25,2.73,46.8,'oak');
  box(wx+s*12.4,wy,46.2,4.2,5.6,1.74,'wood');
  for(const k of [-1,1])rod(off(s*13.85,0,43.4),off(s*12.6,k*3.5,46.6),.58,'oak')
 }
 rod(off(-16,0,29.6),off(16.5,0,29.6),1.07,'wood',8);
 rod(off(-3.6,0,29.6),off(3.6,0,29.6),2,'rope',9);
 rod(off(0,1.42,29.6),off(0,1.42,6),.4,'rope',5);
 rod(off(16.5,0,29.6),off(18,-8,36.76),.72,'iron');
 rod(off(18,-8,36.76),off(28.75,-8,36.76),.7,'oak',6);
 box(wx,wy,46.45,30,2.3,2.4,'wood');
 const cap=[[168.2,92.4],[188,100.3],[208.8,88.75],[189,80.7]].map(([u,v])=>[...ground(u,v+48.75),48.75]);
 const crown=cap.map(p=>[wx+(p[0]-wx)*.31,wy+(p[1]-wy)*.31,56.5]);
 const point=off(0,0,58.75);
 for(let i=0;i<4;i++){
  const a=cap[i],b=cap[(i+1)%4];
  const p=crown[i],q=crown[(i+1)%4];
  face(a,b,q,p,'wellTiles',i>=2?[[173,91],[186,98],[188,82],[187,82]]:null);
  face(p,q,point,point,'wellTiles');
  rod(a,b,.66,'wood');
  rod(a,p,.5,'ridge',5);rod(p,point,.45,'ridge',5)
 }
 part='Утварь и двор';
 function barrel(u,v,r,h){
  const [x,y]=ground(u,v);
  ring(x,y,0,r*.82,h*.51,'staves',r);
  ring(x,y,h*.51,r,h*.49,'staves',r*.86,'lid');
  for(const k of [.14,.77])ring(x,y,k*h,r*.99,1.12,'iron')
 }
 barrel(15.5,135,7.95,19.7);barrel(24.3,130.2,4.95,22);
 for(let i=0;i<2;i++){
  const [x,y]=ground(69.3+11*i,161.58+i*1.3);
  box(x,y,0,11,8,11-i*3,'crate','lid')
 }
 for(let j=0;j<3;j++){
  const [x,y]=ground(29.1+7.65*j,141.6+3.56*j);
  box(x,y,0,8.5,10,7,'stone','rim');
  if(j<2)box(x+.6,y,7,8.7,9.35,5,'stone','rim')
 }
 let seed=464;
 function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function shrub(u,v,h,r){
  const [x,y]=ground(u,v);
  for(let j=0;j<31;j++){
   const t=rnd(),a=x+r*(rnd()-.5)*2*(1-t*.72),b=y+r*(rnd()-.5)*2*(1-t*.72),z=t*h;
   const tip=[a,b,z+2+rnd()*2.5],size=1.35+rnd()*1.91;
   face([a-size,b,z],[a,b+size,z+.3],[a+size,b,z],tip,'vine');
   face([a,b-size,z],[a+size,b,z],[a,b+size,z+.3],tip,'vine')
  }
 }
 shrub(103,168.9,12,6.1);shrub(120,162,10,5.4);shrub(60,155,8,5);shrub(112,167,8,4.8);
 shrub(136,140,13,6.1);shrub(147,133,16,6.3);shrub(161,104,11,5.8);shrub(153,132,11,6.1);
 shrub(32,141,9,5.4);shrub(126,157,9,4.45);shrub(123,152,13.25,4.4);shrub(109,169,7.4,4.7);shrub(158,129,10.8,4.7);
 for(const [u,v,r] of [[112.25,179.35,3.72],[121.5,175.5,3.79],[132.5,170.4,3.5],[137.7,166.7,3.5],[142.55,163.74,4.13],[143.5,157,3.2],[139.1,155,3.51],[135.9,148.47,3.56],[150.6,146.6,3.5],[162,143,3.85]]){
  const [x,y]=ground(u,v);
  rod([x,y,.08],[x+.4,y,1.29],r,'stone',7,r*.82,'path')
 }
 // Закрытые крышей и колодцем участки обвязки получают волокна
 // со стойки дверного проёма. Наличники отделены от стекла.
 for(const f of faces){
  const [x,y,z]=f.p[0];
  if(f.m==='wood'&&((f.part==='Фахверк'&&x>-10&&y<10)||(f.part==='Вход'&&y<0))){
   f.textureUV=[[131,101],[132.4,100],[132.4,81],[131,82]]
  }
  if(f.part==='Фахверк'&&f.m==='lime'&&y>36&&f.n[1]>.99){
   f.textureUV=[[78,136],[83,138.5],[83,133],[78,130.5]]
  }
  if(f.part==='Фахверк'&&f.m==='wood'&&y>36&&x<-6){
   f.textureUV=[[47,101],[49,102],[49,77],[47,76]]
  }
  if(f.part==='Дымоход'&&f.m==='lime'&&f.n[1]>.9&&z>=42){
   f.textureUV=[[151,41],[156,43.5],[156,26],[151,23.5]]
  }
  if(f.part==='Дымоход'&&f.m==='lime'&&f.n[0]>.9&&(z===0||z>=42)){
   f.textureUV=[[153,42],[156.8,40.1],[156.8,26],[153,27.9]]
  }
 }
 return faces
}
function material(m,x,y,z,n,data){
 function sample(i,j,fallback){
  const p=4*((i|0)+(j|0)*W);
  return data[p+3]?data[p]<<16|data[p+1]<<8|data[p+2]:fallback
 }
 const wrap=(v,b)=>(Math.floor(v)%b+b)%b;
 const u=Math.abs(n[0])>.65?y:x,t=wrap(u,7),v=wrap(z,11);
 switch(m){
  case 'tiles':case 'wellTiles':return sample(70+wrap(x,32),58+wrap(y,16),0xb4571c);
  case 'ridge':return sample(78+t,49-t*.5+wrap(u,3),0xba5b11);
  case 'eaves':return 0x502b17;
  case 'lime':{
   // Наклонный дымоход и штукатурка в пролётах фахверка HOUS3.
   const chimney=y<-48;
   const a=wrap(u+Math.floor(z/11)*3,10),i=Math.min(a,9-a);
   if(chimney){
    const j=wrap(80-z,34);
    return sample(152+i,25+Math.min(j,33-j)-.5*i,0xcfae86)
   }
   const j=wrap(52-z,18);
   return sample(139+i,104+Math.min(j,17-j)-i*.5,0xe1c8a8)
  }
  case 'wood':{
   const along=Math.abs(n[2])>.6?u:z;
   const j=wrap(along*1.1,40);
   return sample(47+wrap(u*.8,3),78+Math.min(j,39-j),0x4b2916)
  }
  case 'sill':case 'oak':return sample(201+wrap(u,3),126+v,0x704423);
  case 'blue':return sample(138+wrap(u,8),16+t*.5+wrap(z,3),0x15399c);
  case 'glass':return sample(138+t,84-t*.5+v,0xc99655);
  case 'door':return 0x633314;
  case 'masonry':case 'stone':{
   const {along,joint,key,gain}=bond(u,z,3,464);
   const a=key%12+along*6;
   return shadePiece(sample(179+a,132+(key>>>6)%5+3*(1-joint)+.15*Math.min(a,18-a),0x847161),gain)
  }
  case 'rim':case 'path':return sample(139+wrap(x,4),161+wrap(y,3),0xbfa57b);
  case 'well':case 'shade':return 0x160e0b;
  case 'iron':return 0x28201b;
  case 'rope':return 0x9e7446;
  case 'staves':case 'crate':return sample(9+t,120+v,0x814b15);
  case 'lid':return sample(75+t,147+wrap(y,3),0x785131);
  case 'vine':return sample(104+wrap(x+y,7),159+wrap(z+y,5),0x285914);
  default:throw Error('Неизвестный материал дома '+m)
 }
}
function houseData(id,rgba){
 if(id!==0||rgba.length!==W*H*4)throw Error('Ожидается одна модель HOUS3 и спрайт 226 × 182');
 const mesh=prepareModel(buildHouse(),rgba,{wood:1.21,stone:1.24,lime:1.04,blue:1.2},material);
 const roof=[roofPatch({data:rgba,w:W,h:H},[51,64,64,-32,18,26]),
  roofPatch({data:rgba,w:W,h:H},[79,54,53,-26,19,28])];
 for(const f of mesh.faces){
  if(f.m==='wellTiles'||(f.m==='tiles'&&f.textureUV))coverSlope(f,roof,[6.8,4,.97],464);
  if(f.textureUV||!['lime','wood','masonry','glass'].includes(f.m))continue;
  const [nx,ny,nz]=f.n;
  f.light=clamp(.92+.21*nx-.13*ny+.12*nz,.72,1.13)
 }
 return mesh
}
