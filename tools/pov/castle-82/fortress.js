"use strict";
// Замок CSTL, SLP 302. Оси x и y измерены в горизонтальных пикселях изометрии.
// Центр тайла (187,356). Высота задана в вертикальных пикселях спрайта.
const W=379,H=442,OX=187,OY=356,PI=Math.PI,cos=Math.cos,sin=Math.sin;
const rad=a=>a*PI/180;
const delta=(p,q)=>[p[0]-q[0],p[1]-q[1],p[2]-q[2]];
const cross=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
const plus=(p,q)=>p.map((v,i)=>v+q[i]);
const mul=(p,s)=>p.map(v=>v*s);
const unit=p=>mul(p,1/(Math.hypot(...p)||1));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function buildCastle(court=0){
 const faces=[],signs=[-1,1];

 let section='Крепостные стены';
 function face(a,b,c,d,m='stone'){
  const n=unit(cross(delta(d,a),delta(b,a)));
  faces.push({p:[a,b,c,d],n,m,section});
 }
 function cub(x0,y0,x1,y1,z0,z1,m='stone',top=m){
  const a=[x0,y1,z0],b=[x1,y1,z0],c=[x1,y0,z0],d=[x0,y0,z0],p=[x0,y1,z1],q=[x1,y1,z1],r=[x1,y0,z1],s=[x0,y0,z1];
  face(a,b,q,p,m);face(b,c,r,q,m);face(c,d,s,r,m);face(d,a,p,s,m);
  face(p,q,r,s,top);face(d,c,b,a,m)
 }
 function box(x,y,z,w,d,h,m='stone',top=m){cub(x-w/2,y-d/2,x+w/2,y+d/2,z,z+h,m,top)}
 function slope(x,y,z,w,d,W,D,h,m='stone'){
  const p=(s,t,top)=>[x+s*(top?W:w)/2,y+t*(top?D:d)/2,top?z+h:z];
  for(let s of signs){
   face(p(-s,s),p(s,s),p(s,s,1),p(-s,s,1),m);
   face(p(s,s),p(s,-s),p(s,-s,1),p(s,s,1),m)
  }
  face(p(-1,1,1),p(1,1,1),p(1,-1,1),p(-1,-1,1),m)
 }
 function pole(a,b,r,m='timber',sides=6){
  let l=unit(delta(b,a)),i=unit(cross(l,Math.abs(l[2])>.9?[0,1,0]:[0,0,1])),j=cross(i,l);
  function v(p,t){const u=t*PI*2/sides;return plus(p,plus(mul(i,cos(u)*r),mul(j,sin(u)*r)))}
  for(let t=0;t<sides;t++)face(v(a,t),v(a,t+1),v(b,t+1),v(b,t),m)
 }
 function hatch(x,y,z,w,d){
  box(x,y,z,w+2,d+2,1,'recess');
  for(let i=-1;i<=1;i++)box(x+i*w/3,y,z+.8,w/3-.4,d,1.1,'wood');
  for(let s of signs)box(x,y+s*d*.31,z+1.9,w+1,1.45,.8,'iron')
 }
 function merlon(x,y,z,w,d,h=10.4){
  box(x,y,z,w,d,h-1.9,'parapet','coping');
  box(x,y,z+h-2.4,w+.43,d+.43,2.4,'coping');
 }
 // Парапет с раздельными зубцами, полом и каменными консолями.
 function parapet(x0,y0,x1,y1,z,blue){
  const w=x1-x0,d=y1-y0,x=(x0+x1)/2,y=(y0+y1)/2;
  const rim=blue?'blue':'frieze';
  box(x,y,z-17,w-7,d-7,4,'dark','floor');
  box(x,y,z-15,w,d,3,'coping','floor');
  for(let s of signs){
   const u=x+s*(w-6)/2,v=y+s*(d-6)/2;
   box(u,y,z-13,6,d,12,rim,'coping');
   box(x,v,z-13,w,6,12,rim,'coping');
   box(u,y,z-1,6.6,d+.35,1.5,'coping');
   box(x,v,z-1,w+.3,6.6,1.5,'coping');
   for(let j=0;j<5;j++){
    const mx=x+(j-2)*(w-9)/4,my=y+(j-2)*(d-9)/4;
    slope(mx,v-s*3.6,z-30,4.6,3.8,5.1,12.4,17,'corbel');
    if(j>0&&j<4)slope(u-s*3.6,my,z-30,3.8,4.6,12.4,5.1,17,'corbel');
   }
   for(let i=0;i<3;i++){
    const xx=x+(i-1)*(w-9)/2;
    merlon(xx,v,z,9,5.8,i===1?5.45:10.9)
   }
   merlon(u,y+(blue?4:0),z,6,9,blue?7.5:5.6);
   if(blue){
    merlon(x+(w*.25)*s,y+d*.5-3,z,8,5.6,7.2);
    merlon(u,y-d*.22,z,5.9,9,6.2)
   }
  }
 }
 // Окна прорисованы в глубине каменных откосов. Поворот локальной стены по сторонам света.
 function detail(x,y,z,side,w,h,m){
  const dx=[1,0,-1,0][side],dy=[0,-1,0,1][side],q=(u,v,d)=>[x+dx*u-dy*d,y+dy*u+dx*d,z+v];
  const band=(a,b,c,f,p,mat)=>face(q(a,c,p),q(b,c,p),q(b,f,p),q(a,f,p),mat);
  band(-w*.5,w*.5,0,h,.18,'recess');
  band(-w*.308,w*.308,.042*h,.824*h,.29,m);
  band(-w*.59,w*.59,-1.3,0,.67,'sill');
  face(q(-w*.63,h,.1),q(w*.63,h,.1),q(w*.55,h+1.7,.85),q(-w*.55,h+1.7,.85),'corbel');
  for(let s of signs)face(q(w*.31*s,.6,.36),q(w*.44*s,.6,1),q(w*.44*s,h-.5,1),q(w*.31*s,h-.5,.36),'dark')
 }
 function turret(x,y,z){
  box(x,y,0,46,46,z-14,'tower','floor');
  slope(x,y,0,53.8,53.8,46,46,25,'foot');
  parapet(x-27.3,y-27,x+27.3,y+27,z,false);
  for(let i=0;i<4;i++){
   const p=[[x,y+23],[x+23,y],[x,y-23],[x-23,y]][i];
   for(let k of [67,144,198])detail(...p,k,i,5.6,17,k===67?'slit':'light')
  }
  hatch(x+6,y-4,z-11,11,14);
  // Проёмы верхнего яруса выходят на боевой ход.
  for(let s of signs){
   if(y<0)box(x+s*8.2,y+23.3,185,1.8,1.15,32,'corbel');
   if(x<0)box(x+23.3,y+s*8.2,185,1.15,1.8,32,'corbel')
  }
  if(y<0){
   box(x,y+23.45,185,14.5,.7,30,'door');
   box(x,y+24,215,16.5,1.9,2,'coping')
  }
  if(x<0){
   box(x+23.45,y,185,.7,14.5,30,'door');
   box(x+24,y,215,1.9,16.5,2,'coping')
  }
 }
 // Крепостная стена. Каждый участок имеет собственную толщину, парапет и обход.
 function curtain(axis,a,b,v,side,z,slots,bottom=0){
  function part(x0,x1,y0,y1,h0,h1,m,t){
   const lo=Math.min(v+side*y0,v+side*y1),hi=Math.max(v+side*y0,v+side*y1);
   if(axis)cub(lo,x0,hi,x1,h0,h1,m,t);else cub(x0,lo,x1,hi,h0,h1,m,t)
  }
  part(a,b,-21,0,bottom,z-16,'wall','floor');
  part(a,b,-21,-8,z-16,z-13,'floor','floor');
  part(a,b,-8,2,z-16,z-13,'dark');
  part(a,b,-7,2,z-13,z-2,'blue');
  part(a,b,-7,2.4,z-2,z,'coping');
  const n=Math.max(2,Math.round((b-a)/21));
  for(let i=0;i<n;i++){
   const t=a+(i+.5)*(b-a)/n;
   part(t-5.1,t+5.1,-5,1.5,z,z+9,'parapet','coping');
   part(t-5.6,t+5.6,-5.4,1.8,z+9,z+11,'coping');
   part(t-2.1,t+2.1,-3,2,z-22,z-13,'corbel');
   if(slots&&i%2===0){
    const x=axis?v:t,y=axis?t:v,s=axis?(side>0?1:3):(side>0?0:2);
    detail(x,y,126,s,6,18,'light');detail(x,y,77,s,5.7,16,'slit')
   }
  }
 }
 // Три высокие квадратные башни и стены основного объёма.
 curtain(0,-70,63,-91,-1,197.2,true);
 curtain(1,-71,20,-92,-1,196,true);
 curtain(1,-70,14,88,1,202,true);
 curtain(0,-72,-19,40,1,198,false);
 curtain(0,19,62,40,1,198,false);
 curtain(0,-20,20,40,1,198,false,79);
 // Между двумя пилонами оставляем проезд вплоть до двора.
 // Основание стены над воротами завершается на высоте арки.
 section='Высокие башни';
 turret(-72,-71,246.8);
 turret(-72,18.6,249);
 turret(64.7,-71,250.8);
 section='Круглая башня';
 const cx=59,cy=9,segments=56;
 function arc(t,r,z){return [cx+sin(t)*r,cy+cos(t)*r,z]}
 function drum(r,R,z,h,m,inside=false){
  for(let i=0;i<segments;i++){
   const a=2*PI*i/segments,t=2*PI*(i+1)/segments;
   const p=arc(a,r,z),q=arc(t,r,z),l=arc(t,R,h),k=arc(a,R,h);
   if(inside)face(q,p,k,l,m);else face(p,q,l,k,m)
  }
 }
 drum(35.7,31.6,-1.4,23,'foot');
 drum(31.6,31.6,23,219.5,'drum');
 drum(31.6,33.5,218,232,'dark');
 drum(33.5,35.8,230.8,232,'corbel');
 drum(35.7,36,232,234.8,'sill');
 drum(36,36,234.8,244.2,'frieze');
 drum(36.15,36.15,244,246,'coping');
 drum(36.15,29.7,246,246,'coping');
 drum(29.7,29.7,231,246,'dark',true);
 drum(29.7,0,231,231,'floor');
 function wedge(angle,wide,lo,hi,depth,outer,m){
  const a=angle-wide,b=angle+wide;
  const p=arc(a,outer,lo),q=arc(b,outer,lo),r=arc(b,depth,lo),s=arc(a,depth,lo);
  const u=arc(a,outer,hi),v=arc(b,outer,hi),w=arc(b,depth,hi),k=arc(a,depth,hi);
  face(p,q,v,u,m);face(q,r,w,v,m);face(r,s,k,w,m);face(s,p,u,k,m);face(u,v,w,k,'coping')
 }
 for(let i=0;i<20;i++){
  const a=PI/4+i*PI/10;
  wedge(a,.058,218.5,232.2,30.5,35.15,'corbel');
  if(i%2===1)wedge(a,.133,245.8,258.2,29.5,35.98,'parapet')
 }
 for(let j=0;j<8;j++){
  const a=j*PI/4;
  for(let z of j%2?[115]:[70,165]){
   wedge(a,.081,z,z+17,31.3,31.91,'recess');
   wedge(a,.046,z+1.8,z+14,31.4,32.2,'light')
  }
 }
 hatch(cx+7,cy-12,231.2,11,11);
 section='Ворота и боковой вход';
 // Левый пилон имеет глухую наружную стену и арку со стороны моста.
 cub(-85,39,-24,93,0,135,'gate','floor');
 cub(-87,39,-21.8,94.7,0,13,'foot');
 parapet(-91.5,39,-22.5,95,149.1,true);
 for(const u of [-63,-42])detail(u,93,42,0,5.5,18,'slit');
 // Правый пилон. Лестница уходит в нишу под каменным сводом.
 cub(29,39,61,90,0,102,'gate','floor');
 cub(61,39,74,45,0,102,'tower');
 cub(61,84,74,90,0,102,'tower');
 cub(61,45,74,84,51,102,'gate');
 slope(42,64.6,-.5,39,58.9,33,52,24.5,'foot');
 for(const y of [42,87])slope(68,y,-.8,16,14.8,13,7,24.8,'foot');
 parapet(23.5,30,77,94,116,true);
 for(let i=0;i<7;i++)cub(74.5-i*2.16,45.4,76.7-i*2.16,83.8,0,(i+1)*2.65,'step','stair');
 face([61.2,84,16],[61.2,45,16],[61.2,45,66],[61.2,84,66],'alcove');
 for(let j=0;j<14;j++){
  const limb=(i,x,r)=>[x,64.5+r*cos(i*PI/14),39+sin(i*PI/14)*r*.51];
  const a=limb(j,75,19.9),c=limb(j+1,75,19.9),q=limb(j+1,75,23.4),t=limb(j,75,23.4);
  face(a,c,q,t,'sill');
  face(a,limb(j,61,19.9),limb(j+1,61,19.9),c,'dark');
  face(a,c,[74,limb(j+1,74,19.9)[1],52],[74,limb(j,74,19.9)[1],52],'gate')
 }
 for(let j of [43.5,85.5])box(75,j,0,3.3,3.7,40,'sill');
 for(let x of [39,59])detail(x,90,37,0,5,16,'slit');
 // Настоящий проход по оси y. Свет ложится на тёмные боковые стены.
 for(let s of signs){
  box(s*22.2,59,1.7,5,43,96.3,'dark');
  box(s*23.2,80,0,5.1,5.1,97,'gate');
  box(s*22.6,62,90,6,44,5,'timber');
  pole([s*18,81,24],[s*18,65,85],.95,'chain');
  box(s*18.6,54,26,2.7,3.8,6,'light');
  for(let i=0;i<3;i++)box(s*18.6,54,24+3*i,3,4,.8,'iron')
 }
 cub(-20,21,20,43,62,82,'gate','floor');
 cub(-20,15,20,21,0,63,'door');
 // Доски створок, петли, решётка и отдельные клинья арки.
 for(let i=-4;i<=4;i++)box(i*4.25,22,1,3.93,2.1,59,'plank');
 for(let k of [9,33,53])box(0,24,k,39,2,2.2,'iron');
 for(let j=0;j<18;j++){
  const arch=(k,y,r)=>[r*cos(k*PI/18),y,61+sin(k*PI/18)*r];
  const a=arch(j,81,19.65),b=arch(j+1,81,19.65);
  face(a,b,arch(j+1,81,23.3),arch(j,81,23.3),j%2?'stone':'sill');
  face(a,arch(j,43,19.65),arch(j+1,43,19.65),b,'dark');
  face(arch(j,81,23.3),arch(j+1,81,23.3),[b[0],81,90],[a[0],81,90],'gate')
 }
 cub(-20,42,20,81,88,97,'dark','floor');
 for(let s of signs)box(s*21.4,81,2,3.2,3,59,'sill');
 for(let j=0;j<9;j++)box(0,42+j*3.4,18,39,3.3,1.6,'plank');
 cub(-21,19,21,48,.1,1.8,'plank');
 for(let j=0;j<6;j++)box(0,22+j*4.8,1.8,40,4.65,.8,'wood');
 box(6,52,107,51,3.75,3.5,'timber');
 box(0,85,106,49,3.6,3.6,'timber');
 for(let s of signs)box(s*22,84,88,3,4,19,'timber');
 for(let s of signs)box(s*22,52,95,3,4,14,'timber');
 for(let k=-4;k<=4;k++){
  pole([k*4.12,76,86],[k*4.12,76,53],.88,'iron',4);
 }
 for(let z of [56,65,74])box(0,76,z,39,1.6,1.4,'iron');
 section='Внутренний двор';
 // За пределами видимости исходного художника две реконструкции отличаются внутренним двором.
 cub(-80,-85,80,31,0,2,'floor');
 cub(-75,-70,75,-41,3,184,'wall','floor');
 cub(-73,-41,-42,29,2,184,'wall','floor');
 // Настил слева точно следует диагональному краю верхней галереи спрайта.
 cub(-52,-48,-16,24,195,205,'dark','floor');
 for(let i=0;i<6;i++){
  box(-18,-42+i*12,158,4.8,5.3,37,'dark','corbel');
  box(-18,-42+i*12,191,6,8.6,6,'corbel')
 }
 cub(42,-41,73,22,2,184,'wall','floor');
 cub(-45,-35,45,21,2,159,'dark','floor');
 cub(-45,-41,45,-35,3,181,'stone','coping');
 for(let s of signs)for(let a=-1;a<=1;a++)box(s*40,a*16-8,159,5,9,26,'dark','coping');
 if(court){
  for(let i=-3;i<=3;i++){
   box(i*10,-9,159,9.25,50,3.7,'wood');
   box(i*10,-9,162,1.35,49,2.87,'timber')
  }
  for(let t of [-27,9])box(0,t,164,74,1.6,2,'timber');
  for(let i=0;i<6;i++)box(-3,-33+3.1*i,164.8,14,3,15.2-i*2.5,'timber','wood');
  for(let s of signs){
   box(s*37,-9,167,1.9,43,1.7,'timber');
   for(let i=0;i<5;i++)box(s*37,-29+10*i,161,1.6,1.6,7,'wood');
   for(let i=0;i<5;i++)box(s*33,-29+10*i,162,8,1.5,1.7,'timber')
  }
 }else{
  for(let i=0;i<10;i++)box(1,-33+4.1*i,159,21,4.14,23-i*2.25,'step','tread');
  for(let x of [-10,12]){
   pole([x,-34,187],[x,5,165],1.16,'timber');
   for(let j=0;j<3;j++)box(x,-34+19.4*j,159,2,2,28-11*j,'stone')
  }
  hatch(23,-9,159.1,13,16)
 }
 for(let x=-32;x<40;x+=8)box(x,-53,184.3,6.95,19,1.3,'floor');
 section='Плющ';
 // Небольшие массы растительности у основания, видимые со всех сторон.
 let seed=82;
 function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
 function ivy(x,y,h,r){
  for(let i=0;i<36;i++){
   const t=rand(),f=r*(1-t*.77),a=x+(rand()-.5)*f,d=y+(rand()-.5)*f;
   slope(a,d,t*h,3+f*.38,4+f*.27,1.2,1.8,4+rand()*8,'ivy')
  }
 }
 ivy(-81,94,49,8);ivy(-74,95,17,10);ivy(-52,96,12,14);ivy(-39,96,7,11);ivy(89,-44,65,12);ivy(90,-39,34,10);ivy(87,-24,20,10);ivy(85,-16,14,8);
 ivy(-51,-91,47,15);ivy(-92,-12,31,15);
 return faces
}

// Обратная развёртка SLP 302. В каждом ряду камня высота отсчитывается от земли.
// Прямо видимый на исходнике пиксель по-прежнему имеет приоритет в drawModel и экспорте.
function finishCastle(mesh){
 const {material,rgba,faces}=mesh;
 const walls=new Set(['wall','tower','gate','stone','foot','drum']);
 const trim=new Set(['blue','frieze','corbel','coping','parapet','sill']);
 const details=new Map();
 for(const f of faces){
  const m=f.m;
  if(!walls.has(m)&&!trim.has(m)&&m!=='light'&&m!=='slit')continue;
  const [nx,ny,nz]=f.n;
  const lo=Math.min(...f.p.map(p=>p[2])),hi=Math.max(...f.p.map(p=>p[2]));
  const isRound=f.section==='Круглая башня';
  const isVertical=Math.abs(nz)<.88;
  details.set(f.n,{lo,hi,isRound,isVertical});
  if(!isVertical)continue;
  // В исходных камнях уже есть перепад освещённости от карниза до цоколя.
  // Для боковины оставляем отражённый свет даже на обращённых от солнца гранях.
  const daylight=clamp(.69+.23*nx-.17*ny+.14*nz,.51,1);
  if(m==='light'||m==='slit')f.light=.96;
  else if(m==='blue')f.light=1;
  else f.light=daylight;
  f.albedo=1;
 }
 const wrap=(a,b)=>((Math.floor(a)%b)+b)%b;
 const pixel=(u,v)=>{
  const i=4*(Math.floor(v)*W+Math.floor(u));
  return (rgba[i]<<16)|(rgba[i+1]<<8)|rgba[i+2]
 };
 // Плоскость освещённой стены x=87,7. В развёртке швы проходят на одной высоте.
 const east=(i,z)=>pixel(i,537-i*.5-Math.floor(z));
 function ashlar(u,z){
  // Для цоколя берём чистую правую часть наклонного основания, без плюща.
  if(z<25){
   const i=351+wrap(u+7*Math.floor(z/8),18);
   return east(i,Math.max(0,z))
  }
  // Один вертикальный разрез башни сохраняет потемнение под бойницами.
  // Пропускаем саму бойницу и участки с листвой, чтобы не дублировать их в кладке.
  const h=Math.min(218,Math.floor(z));
  let i=325+wrap(u+Math.floor(h/34)*9,43);
  if((h<66&&i<342)||(i>=343&&i<=350&&
      ((h>=105&&h<=128)||(h>=150&&h<=174)||h>=199)))i=351+wrap(u,16);
  return east(i,h)
 }
 mesh.material=(m,x,y,z,n,src)=>{
  const detail=details.get(n);
  if(!detail||!detail.isVertical)return material(m,x,y,z,n,src);
  const {lo,hi,isRound}=detail;
  const u=isRound?31.6*Math.atan2(x-59,y-9):Math.abs(n[0])>.65?y:x;
  const t=clamp((z-lo)/Math.max(.001,hi-lo),0,.9999);
  if(walls.has(m)){
   // В соседних ярусах сдвинуты вертикальные стыки. Ряд не сбрасывается на границе секций.
   const along=u+((Math.abs(n[0])>.65)?11:0);
   // По обеим сторонам башни есть узкие полосы тени от выступов.
   // Верхние ряды берём с куртины, минуя прямоугольники окон и зелень у земли.
   if(m==='wall'&&z>=45&&z<181){
    const start=z<66?281:282;
    let i=start+wrap(along+Math.floor(z/37)*11,z<66?21:29);
    if((z>112&&z<134||z>157)&&((i>=283&&i<=289)||(i>=297&&i<=304)))
     i=291+wrap(along,6);
    return east(i,z)
   }
   return ashlar(along,z)
  }
  if(m==='blue'){
   // Два пояса SLP с одинаковым шагом, на свету и в тени.
   const offset=wrap(u,10);
   if(n[0]-n[1]<0){
    const i=25+offset;
    return pixel(i,356+i*.5-134-Math.floor(t*10))
   }
   return east(292+offset,197+t*10)
  }
  if(m==='frieze')return east(334+wrap(u,11),232+t*11);
  if(m==='corbel')return east(335+wrap(u,5),220+t*11);
  if(m==='sill')return east(352+wrap(u,15),105+3*t);
  if(m==='coping')return east(334+wrap(u,23),242+t*2);
  if(m==='parapet')return east(325+wrap(u,7),245+t*6);
  if(m==='slit')return 0x100e0c;
  if(m==='light'){
   const i=284+wrap(u,4);
   return east(i,117+Math.floor(t*10))
  }
  return material(m,x,y,z,n,src)
 };
 return mesh
}
