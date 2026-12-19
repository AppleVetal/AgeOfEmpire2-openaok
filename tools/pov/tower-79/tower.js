"use strict";
// WCTW, SLP 2652. Оси в пикселях проекции игры. Середина конька проходит между 59-м и 60-м пикселем.
const W=119,H=226,OX=59.58,OY=202,PI=Math.PI,cos=Math.cos,sin=Math.sin;
const rad=a=>a*PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sub=(p,q)=>p.map((x,i)=>x-q[i]),add=(p,q)=>p.map((x,i)=>x+q[i]),times=(p,k)=>p.map(x=>x*k);
const cross=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
const unit=p=>times(p,1/(Math.hypot(...p)||1));
function buildTower(variant){
 const faces=[];
 let side=0,part='Основание';
 function point(u,d,z){
  switch(side){
   case 0:return [u,d,z];
   case 1:return [d,-u,z];
   case 2:return [-u,-d,z];
   case 3:return [-d,u,z]
  }
 }
 function quad(a,b,c,d,m){
  const n=unit(cross(sub(d,a),sub(b,a)));
  faces.push({p:[a,b,c,d],n,m,part})
 }
 function slab(x,y,z,w,h,t,m,cap=m){
  const v=(i,j,k)=>point(x+i*w/2,y+j*h/2,z+k*t);
  const a=v(-1,1,0),b=v(1,1,0),c=v(1,-1,0),d=v(-1,-1,0);
  const aa=v(-1,1,1),bb=v(1,1,1),cc=v(1,-1,1),dd=v(-1,-1,1);
  quad(a,b,bb,aa,m);quad(b,c,cc,bb,m);quad(c,d,dd,cc,m);quad(d,a,aa,dd,m);
  quad(aa,bb,cc,dd,cap);quad(d,c,b,a,m)
 }
 function beam(a,b,r,m,steps=4){
  a=point(...a);b=point(...b);
  const axis=unit(sub(b,a)),t1=unit(cross(axis,Math.abs(axis[2])>.98?[1,0,0]:[0,0,1])),t2=cross(t1,axis);
  const v=(p,k)=>{
   const angle=(k+.5)*2*PI/steps;
   return add(p,times(add(times(t1,cos(angle)),times(t2,sin(angle))),r/cos(PI/steps)))
  };
  for(let k=0;k<steps;k++)quad(v(a,k),v(a,k+1),v(b,k+1),v(b,k),m);
  if(steps===4){
   quad(v(a,3),v(a,2),v(a,1),v(a,0),m);
   quad(v(b,0),v(b,1),v(b,2),v(b,3),m)
  }
 }
 function four(fn){for(side=0;side<4;side++)fn();side=0}
 function board(a,b,c,d,h,m){
  const top=[a,b,c,d].map(p=>point(...p)),low=top.map(p=>sub(p,[0,0,h]));
  quad(...top,m);quad(...low.slice().reverse(),'underside');
  for(let j=0;j<4;j++){let k=(j+1)%4;quad(low[j],low[k],top[k],top[j],m)}
 }
 slab(0,0,0,37.4,37.4,101,'wall');
 slab(0,0,0,38.4,38.4,3.5,'sill');
 part='Каркас и заполнение стен';
 four(()=>{
  slab(-18.3,18.3,0,2.45,2.45,102,'oak');
  slab(0,18.9,2,1.7,1.15,96,'timber');
  for(const z of [3.6,30,49.2,71.7,94])slab(0,18.9,z,38,1.25,2.15,'oak');
  for(const s of [-1,1]){
   beam([s*16.9,19.1,72.4],[s*1.5,19.1,92.3],.64,'timber');
   if(!variant||side<2)beam([s*16.8,18.96,69.9],[s*1.6,18.96,51.5],.62,'oak');
   if(side>=2)beam([s*17,18.94,5],[s*1.3,18.94,28.9],.65,'timber');
   if(side>=2&&variant){
    const x=s*9.2;
    slab(x,19.18,52.2,6.1,.86,16.9,'shade');
    slab(x,19.67,53,2,.4,14.5,'slot');
    for(const j of [-1,1])slab(x+j*2.5,19.92,52.1,1.15,1.2,16.9,'oak');
    slab(x,20,51.6,7.6,2.6,1.55,'sill');
    slab(x,20,68.2,7.1,1.65,1.7,'timber')
   }
  }
 });
 part='Выносные опоры';
 four(()=>{
  for(const u of [-12.5,0,12.5]){
   beam([u,18.86,74.5],[u,23.55,99.5],1.12,'strut');
   slab(u,21.6,96.6,2.4,6,3,'oak')
  }
  beam([18.5,18.5,67.8],[23.15,23.15,96.6],1.52,'strut');
  slab(0,22.3,98.2,46,2.25,2.15,'oak')
 });
 part='Обходная галерея';
 slab(0,0,99.8,50.4,50.4,3.45,'sill','floor');
 slab(0,0,103.2,46,46,1.7,'floor');
 slab(0,0,104.8,26,26,37.4,'slot');
 four(()=>{
  slab(0,21.96,103.3,46.4,.85,25.8,'shade');
  for(let i=-1;i<=1;i++)slab(i*16,23.25,103,15.92,2,25.5,'lime');
  for(const u of [-23.95,-8,8,23.95]){
   slab(u,24.18,102.6,1.84,1.78,26.9,'frame');
   slab(u,24.2,103.1,2.1,1.7,1.5,'oak')
  }
  for(let s of [-1,1]){
   // Гнутые подкосы у углов, свободная центральная секция.
   let last=[s*10.9,24.48,104.1];
   for(let i=1;i<=9;i++){
    const angle=i*PI/18,next=[s*(23.2-12.3*cos(angle)),24.48,104.1+20.6*sin(angle)];
    beam(last,next,.72,'frame');last=next
   }
  }
  slab(0,24.1,126.7,49,1.9,2.2,'oak');
  slab(0,24.46,129,50.4,1.9,2.4,'rail');
  slab(-24,24,130,1.78,1.78,19.4,'post');
  for(let s of [-1,1]){
   beam([s*23.2,22.3,132],[s*17.2,18.8,142.8],.52,'post');
   slab(s*19.8,21,141.9,6.4,2,2,'oak')
  }
 });
 slab(0,0,141.9,50.4,50.4,3,'underside');
 slab(0,0,144.1,50.8,50.8,4.3,'blue');
 slab(0,0,148.4,51.8,51.8,2.5,'oak');
 part='Четырёхскатная крыша';
 const height=d=>199.8-d*1.505;
 four(()=>{
  // Кровля собрана из отдельных скатов и рядов гонта внахлёст.
  board([-29,29,height(29)],[29,29,height(29)],[.31,.31,height(.31)],[-.31,.31,height(.31)],2.35,'roof');
  slab(0,27.5,151.6,55,1.5,3.05,'fascia');
  slab(0,28.9,151.45,58.1,1.08,3.87,'fascia');
  slab(0,28.62,150.38,57,1.2,1.27,'oak');
  for(let n=0;n<8;n++){
   const far=29.55-n*3.6,near=far-3.75,count=2*(8-n);
   for(let i=0;i<count;i++){
    const a=2*i/count-1,b=2*(i+1)/count-1;
    const d=far+.09*sin(i*12+n),h=height(d)+.5+.12*sin(i*4.8+n);
    const x=Math.max(.15,near);
    board([a*d+.058,d,h],[b*d-.058,d,h],[b*x,x,height(x)+.08],[a*x,x,height(x)+.08],.68,'shingle')
   }
  }
  beam([.75,.75,199.87],[29.18,29.18,155.3],.68,'ridge',6);
  beam([.2,.2,199.2],[28.4,28.4,153.7],.84,'fascia')
 });
 slab(0,0,198.4,3.2,3.2,2,'ridge');
 slab(0,0,200,2.1,2.1,1.33,'ridge');
 part='Вход и навес';
 slab(-6.65,19.05,0,16.8,1.55,26.2,'slot');
 for(let i=-3;i<=3;i++)slab(-6.65+1.91*i,20,0,1.8,.61,25,'door');
 for(let s of [-1,1]){
  slab(-6.65+s*7.4,21,0,1.7,5.4,26,'post');
  slab(-6.65+s*7.4,22.95,0,2.3,2.55,3.35,'sill');
  beam([-6.65+s*7.4,20,14.8],[-6.65+s*7.4,26.7,26],.9,'strut')
 }
 for(let z of [5,18.3])slab(-6.65,20.6,z,13.6,.52,1.05,'iron');
 slab(-6.65,22.6,24.1,19.8,6.9,2.65,'oak');
 slab(-7.4,24.1,0,17.6,3.35,1.7,'sill');
 slab(-7.3,26.1,0,17,2.45,.9,'sill');
 slab(-14.6,25.8,0,3.45,2.8,3.4,'sill');
 slab(-.42,24.6,.1,2.4,3.8,2.6,'sill');
 slab(-14.7,24.8,1,2.36,2.2,24,'post');
 for(let j=0;j<7;j++){
  const x=-17.4+3.29*j;
  board([x,26.7,26.8],[x+3.24,26.7,26.8],[x+3.24,18.75,31.6],[x,18.75,31.6],1.65,'canopy')
 }
 slab(-5.87,26.25,24.7,23.1,1.4,1.55,'fascia');
 slab(-6,22,0,17.8,5.5,1.25,'sill');
 part='Плющ';
 let seed=79;
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function vine(u,d,h,r,z0=0){
  for(let i=0;i<55;i++){
   const t=random(),w=r*(1-t*.74),x=u+w*(2*random()-1),y=d+w*.75*(2*random()-1),z=z0+h*t;
   const j=1+1.7*random();
   quad(point(x-j,y,z),point(x,y+j,z-.82),point(x+j,y,z+j),point(x,y-j,z+j*1.64),'ivy');
   quad(point(x-j,y,z),point(x,y+j,z-.82),point(x+j,y,z+j),point(x,y+j,z+2*j),'ivy')
  }
 }
 vine(20,20,61,4.8);vine(16,21,37,4);vine(20,10,37,4);
 vine(22.5,22.6,14,4.1);vine(21.8,17.9,6,4.5);vine(16.8,22.6,8.4,3);
 vine(22,-19,26,4.4);vine(22,-17,11,4.9);vine(21,-10,9,4.4);vine(22,-14,4,3);vine(21,-5,8,3.5);
 vine(20.4,-18.8,20,2.1,68);vine(-18.1,20,7.2,1.6,21.35);
 vine(-20,-18,variant?42:28,3.7);
 return faces
}

// Невидимые скаты получают UV противоположного ската. Для глухих стен берём
// чистые участки кладки, чтобы на обороте не дублировались дверь и плющ.
function towerMaterial(m,x,y,z,n,src){
 const wrap=(v,p)=>((Math.floor(v)%p)+p)%p;
 function read(u,v,backup){
  if(u<0||u>=W||v<0||v>=H)return backup;
  const k=4*((v|0)*W+(u|0));
  return src[k+3]?src[k]<<16|src[k+1]<<8|src[k+2]:backup
 }
 const right=Math.abs(x)>=Math.abs(y);
 const d=right?Math.abs(x):Math.abs(y),u=right?y*Math.sign(x):x*Math.sign(y);
 const k=wrap(u*1.24,12);
 // Развёртка освещённой грани SLP 2652. У стены, галереи и карниза
 // разная глубина. Компенсация наклона даёт горизонтальные ряды в мире.
 const east=(i,h,depth)=>read(i,OY+depth+(OX-i-.5)*.5-h,0x60523e);
 const band=(from,to,t)=>Math.min(to,from+Math.floor(clamp(t,0,1)*(to-from+1)));
 const tone=(rgb,gain)=>{
  const ch=v=>Math.min(255,Math.round((v&255)*gain));
  return ch(rgb>>16)<<16|ch(rgb>>8)<<8|ch(rgb)
 };
 const along=right?-y*Math.sign(x):x*Math.sign(y);
 const lit=(h,i)=>east(i,h,18.7);
 const room=(h,i)=>east(i,h,24.25);
 function masonry(){
  // Чистые участки правее стойки. Не захватываем листву, навес и раскосы.
  const a=clamp((Math.abs(along)-.8)/16.3,0,1);
  const isLeft=along<0;
  const s=isLeft?1-a:a;
  let i,h;
  if(z<30){
   // У основания тёмный ряд за цоколем и светлые блоки под поперечиной.
   if(z<14){
    i=band(82,93,isLeft?a:1-a);
    h=band(30,37,(z-5)/9)
   }else if(z<23){
    i=band(88,94,s);
    h=band(15,22,(z-14)/9)
   }else{
    i=band(80,93,s);
    h=band(43,49,(z-23)/7)
   }
  }else if(z<49.2){
   const lower=z<39;
   i=band(lower?83:80,94,lower?s:1-s);
   h=lower?band(31,37,(z-32)/7):band(53,62,(z-39)/10.2)
  }else if(z<71.7){
   i=band(isLeft?80:79,isLeft?93:94,a);
   h=band(44,65,(z-51.35)/20.35)
  }else{
   i=isLeft?band(65,74,a):band(84,92,s);
   h=band(72,86,(z-74)/17)
  }
  const border=clamp(Math.min(Math.abs(along)-.6,17.6-Math.abs(along))/2.8,0,1);
  const shade=1-.5*clamp((z-78)/16,0,1);
  return tone(lit(h,i),(.77+.23*border)*shade)
 }
 function plaster(){
  // Три отдельных полотна под арками. Обводка и подкосы есть в геометрии.
  const bay=clamp(Math.round(along/16),-1,1);
  const s=clamp((along-16*bay+7.2)/14.4,0,1);
  const h=band(106,125,(z-104)/22.5);
  const i=band(77,89,bay===1?1-s:s);
  const edge=clamp(Math.min(s,1-s)*6,0,1);
  const lintel=clamp((126.7-z)/4,0,1);
  return tone(room(h,i),(.84+.16*edge)*(.83+.17*lintel)*(bay ? .95 : 1))
 }
 // Для продольных балок волокна идут по длине бруса, для стоек — по высоте.
 function wood(){
  const post=Math.abs(n[2])<.2&&(Math.abs(along)>16.95||Math.abs(along)<1.1);
  if(post||m==='post'||m==='strut'){
   const h=30+wrap(z+Math.round(along),34);
   return tone(lit(h,97),m==='strut' ? .89 : .7)
  }
  const i=band(80,94,wrap(along+Math.floor(z),15)/14);
  const h=m==='timber'?24:66;
  return tone(lit(h,i),m==='timber' ? .55 : .72)
 }
 switch(m){
  case 'roof':case 'shingle':case 'ridge':{
   const px=OX+d-u,py=OY+.5*(d+u)-z;
   return read(px,py,read(68+k,28+wrap(z,13),0x70644b))
  }
  case 'lime':return plaster();
  case 'wall':return masonry();
  case 'ivy':return read(54+wrap(u+z,11),189+wrap(x+z,19),0x305d14);
  case 'slot':return 0x0d0b09;
  case 'shade':return 0x32271e;
  case 'iron':return 0x241e19;
  case 'floor':case 'underside':return 0x271e13;
  case 'blue':{
   const i=band(62,106,(along+25.4)/50.8);
   return room(band(142,145,(z-144.1)/4.3),i)
  }
  case 'canopy':return read(22+wrap(x,14),178+wrap(y,4),0x8b816b);
  case 'rail':return room(band(129,131,(z-129)/2.4),band(63,105,(along+25)/50));
  case 'door':return read(28+wrap(u,8),196+wrap(z,10),0x382b1f);
  case 'sill':return tone(room(band(101,103,(z-99.8)/3.45),band(63,105,(along+25)/50)),z<5 ? .61 : .94);
  case 'strut':case 'post':return wood();
  case 'frame':return room(band(107,124,(z-103)/23),along<0?75:91);
  case 'fascia':return 0x483623;
  case 'oak':case 'timber':return z>=148.4?read(97,140+wrap(z*.83+Math.sin(u*.48),15),0x453421):wood();
  default:throw new Error('Неизвестный материал башни '+m)
 }
}
function towerData(variant,rgba){
 if(rgba.length!==W*H*4)throw new Error('Размер текстуры WCTW должен быть 119 × 226');
 const mesh=prepareModel(buildTower(variant),rgba,{ivy:1.1,shingle:.91,oak:.46,timber:.41,sill:.8,strut:.76},towerMaterial);
 const sides=new Set(['lime','wall','timber','oak','sill','strut','post','frame','rail','blue']);
 for(const face of mesh.faces){
  if(!sides.has(face.m)||face.part==='Четырёхскатная крыша'||face.part==='Вход и навес'||
     face.p.every(p=>p[2]>=148.4))continue;
  const [nx,ny,nz]=face.n;
  // Основная тень уже придёт от кровли и реального освещения POV.
  face.albedo=1;
  face.light=clamp(.9+.2*nx-.1*ny+.12*nz,.69,1.04)
 }
 return mesh
}
