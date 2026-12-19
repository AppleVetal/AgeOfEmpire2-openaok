"use strict";
// RTWC. Координаты участка в пикселях изометрии. За начало принят центр тайла.
const W=383,H=227,OX=193,OY=184,PI=Math.PI,sin=Math.sin,cos=Math.cos;
const rad=a=>a*PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,v)=>a.map(x=>x*v);
const lerp=(a,b,t)=>add(mul(a,1-t),mul(b,t));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/(Math.hypot(...a)||1));
// Точка на плоскости заданной высоты, найденная по отметке на спрайте.
function mark(u,v,z=0){
 const d=v-OY+z,r=(u-OX)/2;
 return [d+r,d-r,z]
}
function buildTown(variant,wood=new Map()){
 const faces=[];
 let section='Помост',seed=1306392349;
 const rnd=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 function face(a,b,c,d,m){
  const n=unit(cross(sub(d,a),sub(b,a)));
  faces.push({p:[a,b,c,d],n,m,section})
 }
 function plank(a,b,c,d,h,m,edge=m){
  const lower=[a,b,c,d].map(p=>sub(p,[0,0,h])),upper=[a,b,c,d];
  face(a,b,c,d,m);face(lower[3],lower[2],lower[1],lower[0],edge);
  for(let i=0;i<4;i++){
   let j=(i+1)%4;face(lower[i],lower[j],upper[j],upper[i],edge)
  }
 }
 function box(x,y,z,w,d,h,m,top=m){
  const v=(s,t)=>[x+s*w/2,y+t*d/2,z+h];
  plank(v(-1,1),v(1,1),v(1,-1),v(-1,-1),h,top,m)
 }
 function stem(a,b,r,m='pole',n=6,R=r,cap=null){
  const v=unit(sub(b,a)),p=unit(cross(v,Math.abs(v[2])>.97?[1,0,0]:[0,0,1])),q=cross(p,v);
  const point=(o,i,k)=>add(o,add(mul(p,k*cos(i*PI*2/n)),mul(q,k*sin(i*PI*2/n))));
  // Один образец на всю длину бревна, включая соседние грани и торец.
  const hasGrain=section!=='Бочки и утварь'&&
   ['pole','pale','cut','brace','timber','binding','hemp'].includes(m);
  const index=Math.abs(Math.round(a[0]*13+a[1]*31));
  const length=Math.hypot(...sub(b,a));
  for(let i=0;i<n;i++){
   const u=point(b,i,R),w=point(b,i+1,R);
   face(point(a,i,r),point(a,i+1,r),w,u,m);
   const grain=hasGrain&&{a,v,length,index,turn:(i+.5)/n};
   if(hasGrain)wood.set(faces[faces.length-1].n,grain);
   if(cap){
    face(b,u,w,b,cap);
    if(hasGrain)wood.set(faces[faces.length-1].n,grain)
   }
  }
 }
 function pole(x,y,z,h,r,m='pole',end=null,n=7){
  stem([x,y,z],[x,y,h],r,m,n,r,end)
 }
 function ring(x,y,z,r,m='binding',h=.95){
  pole(x,y,z,z+h,r,m,null,9)
 }
 function tie(x,y,z,r){
  for(let j=0;j<3;j++)ring(x,y,z+j*1.05,r+.36,'binding',.96)
 }
 function support(x,y,z,h,r){
  stem([x,y,z],[x,y,h],r,'pole',8,r*.85,'cut');
  ring(x,y,z+.5,r+.1,'dark',1.35);
  tie(x,y,z+4,r);
 }
 function rope(a,b,width,sag=0){
  const count=sag?6:1;
  let prev=a;
  for(let j=1;j<=count;j++){
   const v=j/count,next=lerp(a,b,v);next[2]-=sag*4*v*(1-v);
   stem(prev,next,width,'hemp',4);prev=next
  }
 }
 // У каждого навеса четыре ската. Карнизы остаются на исходной высоте.
 function canopy(corners,z,center){
  const [a,b,c,d]=corners.map(([u,v])=>mark(u,v,z));
  const short=lerp(a,b,.5),far=lerp(d,c,.5);
  const halfWidth=(Math.hypot(...sub(a,b))+Math.hypot(...sub(d,c)))*.25;
  const inset=halfWidth/Math.hypot(...sub(far,short));
  const rise=halfWidth*.963;
  const end=add(lerp(short,far,inset),[0,0,rise]);
  const start=add(lerp(short,far,1-inset),[0,0,rise]);
  function panel(p,q,low,high,opposite=null){
   const isHip=low===high,w=isHip?8:16,h=8;
   let prev;
   const texture=[];
   for(let j=0;j<=h;j++){
    const t=j/h,row=[];
    for(let i=0;i<=w;i++){
     const u=i/w;
     const v=lerp(lerp(p,q,u),lerp(low,high,u),t);
     // Небольшой провис ткани остаётся внутри ската и сходит на нет у стропил.
     const span=isHip?sin(u*PI):Math.abs(sin(2*u*PI));
     const curve=opposite ? .48 : (isHip ? 1.8 : 2.15);
     v[2]+=span*(curve*(1-t)-1.54*sin(PI*t));
     v[2]+=.33*sin(8*PI*u)*sin(PI*t);
     row.push(v)
    }
    texture.push(row.map(sourcePoint));
    for(let i=0;i<w;i++){
     if(j===0){
      const x=row[i],y=row[i+1],u=sub(x,[0,0,2.75]),v=sub(y,[0,0,2.75]);
      face(x,y,v,u,'blue');
      stem(u,v,.4,'blue',4)
     }else{
      face(prev[i],prev[i+1],row[i+1],row[i],'hide');
      // На дальних скатах один пиксель исходника растянулся бы на всё полотно.
      // Совмещаем швы и вершины с видимым скатом того же навеса.
      if(opposite){
       const f=faces[faces.length-1],k=w-i;
       f.textureUV=[opposite[j-1][k],opposite[j-1][k-1],opposite[j][k-1],opposite[j][k]]
      }
      if(i>0&&i%4===0)stem(prev[i],row[i],.18,'seam',4)
     }
    }
    prev=row
   }
   return texture
  }
  const hip=panel(a,b,end,end);
  const slope=panel(b,c,end,start);
  panel(c,d,start,start,hip);
  panel(d,a,start,end,slope);
  // Коньковый брус, накосные стропила и обвязка под синей каймой.
  function rafter(p,q,offset){
   stem(sub(p,[0,0,offset]),sub(q,[0,0,offset]),1.05,'rafter',7)
  }
  for(const [p,q] of [[a,b],[b,c],[c,d],[d,a],[lerp(a,d,.5),lerp(b,c,.5)]])rafter(p,q,3.2);
  for(const [p,q] of [[a,end],[b,end],[c,start],[d,start],[end,start]]){
   rafter(p,q,1.7);
   stem(p,q,.43,'seam',6)
  }
  const mid=lerp(end,start,.5);
  for(const eave of [lerp(a,d,.5),lerp(b,c,.5)])rafter(eave,mid,1.8)
 }
 // Боковые навесы. Координаты опор измерены отдельно в SLP 3596, 3595, 4612, 4611 и 4610.
 function awning(corners,z,posts){
  canopy(corners,z,false);
  const feet=posts.map(([u,v])=>mark(u,v));
  // Дальняя угловая опора находится под полотном.
  const [x0,y0]=mark(corners[3][0],corners[3][1]+1,z);
  support(x0+2,y0+2,0,z-2,1.88);
  stem([x0+2,y0+2,z-13],[x0+12,y0+2,z-3],.76,'brace');
  stem([x0+2,y0+2,z-13],[x0+2,y0+12,z-3],.76,'brace');
  for(let i=0;i<feet.length;i++){
   const [x,y]=feet[i],top=z-2;
   support(x,y,0,top,[2.02,2.27,2.28,2.06][i]);
   if(i<2||i===3){
    const [u,v]=corners[i===3?2:i];
    const near=mark(u,v,z-.85);
    rope(near,[x,y,i===1?22:3],.4);
   }
   for(const j of [[1],[0,2],[1,3],[2]][i]){
    const target=lerp(feet[i],feet[j],.292);target[2]=top-.1;
    stem([x,y,top-18.5],target,.69,'brace',5)
   }
   if(i>0)stem([x,y,top-3.09],[feet[i-1][0],feet[i-1][1],top-3.09],1.15,'timber');
   ring(x,y,top-4,2.11,'binding',1.15);
   if(i===2)rope([x,y-6.5,top-3.26],[x,y,10],.46);
  }
 }
 section='Левый навес';
 awning([[.75,139.4],[48.7,163.17],[146.6,113.6],[101.1,88.95]],43.8,[[8.2,182.3],[48.62,205.9],[96.1,181.8],[136.3,163.2]]);
 section='Правый навес';
 awning([[241.6,161.71],[289.4,184.03],[382.25,136.25],[341.6,112.17]],44.5,[[248.2,202.5],[289.9,226.45],[330.98,206.3],[374.4,183.9]]);
 section='Настил';
 const z=49;
 for(let i=0;i<17;i++){
  const x=-88.8+(i+.5)*5.16;
  box(x,-44.5,z-2.7,5.17,87.2,2.7,'edge',i%3?'floor':'plank')
 }
 for(const y of [-86.4,-46.4,-3])box(-44.5,y,42,89.5,3.18,4.4,'joist');
 for(const x of [-87,-45,-2.8])box(x,-45,43.2,3.7,90,3.1,'joist');
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
  const shift=i===2?[4.5,3.5,0][j]:0;
  const x=-86.5+i*41.65-shift,y=-86.25+j*41.65-shift;
  support(x,y,0,46,2.18);
  if(shift)stem([x,y,30],[x+shift,y+shift,45],1.1,'brace');
  for(const t of [-1,1]){
   if(i+t>=0&&i+t<=2)stem([x,y,30],[x+t*12.6,y,44],.98,'brace');
   if(j+t>=0&&j+t<=2)stem([x,y,30],[x,y+t*12.6,44],.98,'brace')
  }
 }
 section='Верхний навес';
 canopy([[101.6,43.16],[146.1,64.59],[235.2,21.35],[191.4,.55]],91.6,true);
 for(let x of [-87.5,-48])for(let y of [-88,-45,-3]){
  pole(x,y,48,90,1.85,'pole','cut');tie(x,y,83,1.91);
  stem([x,y,75],[x,y+(y<-40?12:-12),88],.92,'brace');
  stem([x,y,80],[x+(x<-75?9:-9),y,88],.78,'brace')
 }
 section='Частокол';
 function stake(x,y,h,r=1.49,lean=0){
  const top=[x+lean,y-lean,h];
  stem([x,y,46],top,r,'pale',7,r*.83);
  stem(top,add(top,[0,0,2.9]),r*.85,'cut',7,.31,'cut')
 }
 // Положение, высота, радиус и наклон 53 отдельных кольев по краям просветов.
 const fence=[
  [-82,-2,77,1.54,-0.5],[-77,-2,73,1.54,-1.25],[-71,-2,72,1.54,-0.06],[-65.5,-2,76,1.54,-0.53],
  [-63,-2,72,1.54,-0.64],[-58,-2,74,1.54,-0.51],[-53,-2,75,1.54,-0.23],[-46,-2,74,1.54,0],
  [-41,-2,77,1.54,0.62],[-35,-2,74,1.54,0.46],[-31,-2,75,1.54,-0.33],[-24,-2,76,1.54,-0.16],
  [-17,-2,74,1.54,-0.55],[-9,-2,72,1.54,0.18],[-4,-2,77,1.54,0.53],[-1,-2,85,2.2,-0.24],
  [-2,-29,75.81,1.71,0.47],[-2,-34,78.45,1.71,-0.2],[-2,-40,78.07,1.71,0.39],[-2,-47,76.08,1.71,-0.44],
  [-2,-53,77.84,1.71,-0.08],[-2,-59,75.35,1.71,-0.28],[-2,-64.75,79.44,1.71,-1.08],[-2,-72.5,78.76,1.46,1.23],
  [-2,-76,75.66,1.71,-0.03],[-2,-82,75.32,1.71,-0.3],[-2,-85,89.7,2.45,0.18],[-87,-8.25,77.08,1.32,0.2],
  [-87,-14,77.63,1.32,0],[-87,-20,74.14,1.32,-0.2],[-87,-25.25,73.27,1.77,0.2],[-87,-32,72.22,1.87,-0.2],
  [-87,-38.25,74.36,1.32,0],[-87,-46,73.93,1.32,0],[-87,-53,75.64,1.32,0],[-87,-60,72.27,1.87,0],
  [-87,-67,73.47,1.32,0],[-87,-74,73.22,1.32,0],[-87,-81,75.05,1.32,0],[-83,-86,76.38,0.95,0.7],
  [-76,-86,77.15,0.95,0.4],[-71,-86,77.7,0.95,-0.3],[-64,-86,78.47,1.19,0.1],[-58.6,-86,81.06,1.46,0.3],
  [-52,-86,79.29,1.51,-0.5],[-47,-86,79.84,1.86,-0.1],[-41.85,-86,71.83,1.51,0],[-34.7,-86,74.53,1.46,0],
  [-29.95,-86,76.18,1.56,0.2],[-24.25,-86,74.34,1.9,1],[-20,-86,77.49,1.66,0.4],[-13.25,-86,74.66,1.96,0.7],
  [-7.5,-86,77.84,1.76,0]
 ];
 for(const pole of fence)stake(...pole);
 stem([-91,-2,64],[-1,-2,64],.95,'timber');
 stem([-91,-1,52],[-1,-1,52],.85,'timber');
 for(const h of [51,68])stem([-2,-26,h],[-2,-88,h],1,'timber');
 for(let h of [51,69]){
  stem([-87,-2,h],[-87,-88,h],1.08,'timber');
  stem([-87,-87,h],[-1,-87,h],.83,'timber')
 }
 for(const y of [-2,-45])rope([-48,y,89.8],[-3,y,70],.48,.32);
 rope(mark(235.25,22.3,90.5),mark(277,68.5,70),.4,.5);
 stem([-2,-83.5,50],[-2,-90,68.5],.79,'brace');
 section='Лестница';
 const ladder=(u,t)=>lerp([.6,191.7-u,0],[-.74,192.25-u,44.85],t);
 for(let u of [204,215.6]){
  stem(ladder(u,0),ladder(u,1.13),.97,'pole');
  tie(-.75,192.25-u,44,1.08)
 }
 for(let i=0;i<=8;i++){
  const t=.084+i*.113;
  stem(ladder(203.15,t),ladder(216.42,t),.82,'timber')
 }
 section='Бочки и утварь';
 function barrel(x,y,z,r,h,fire=false){
  const shape=[[0,.83],[.16,.92],[.48,1],[.82,.92],[1,.85]];
  for(let j=0;j<4;j++){
   const [a,s]=shape[j],[b,t]=shape[j+1];
   stem([x,y,z+a*h],[x,y,z+b*h],r*s,'staves',12,r*t,j===3?(fire?'embers':'lid'):null)
  }
  for(let a of [.17,.76])ring(x,y,z+a*h,r*.99,'iron',.9);
  if(fire)for(let j=0;j<8;j++){
   const a=j*PI/4;
   pole(x+cos(a)*2,y+sin(a)*2,z+h-.2,z+h+rnd()*2,1.06,'coals','embers',5)
  }
 }
 function basket(u,v,z,r,h,fire=false){
  const [x,y]=mark(u,v,z);barrel(x,y,z,r,h,fire)
 }
 basket(89.4,179.8,0,5.86,10.83,true);
 basket(216.2,159,0,5.6,9.7,true);
 basket(178,106,49,6.5,19);basket(185,109,49,5.9,15);
 basket(167,110,49,5,17);
 basket(150,158,0,7.4,19);basket(165,162,0,6.85,16);
 function stool(x,y,h){
  for(let i of [-1,1])for(let j of [-1,1])box(x+i*3.2,y+j*6.1,0,1.4,1.4,h,'beam');
  box(x,y,h,10.1,15.8,2.25,'staves','bench')
 }
 stool(-15.4,-82.2,7.2);
 for(let i=0;i<4;i++)stem([-41,-90.5,2+i*2.6],[-24,-90.5,2+i*2.6],1.56,'staves',7,1.71,'cut');
 box(-26,-85,.45,19,12.5,3.4,'beam','earth');
 box(-20,-84.4,.25,11.5,12,4.5,'staves','bench');;
 for(let i=0;i<4;i++)box(-63,-17,2+i*3,30,7.1,2.95,'staves','lid');
 for(let i=0;i<12;i++){
  const y=-89+7.33*i,left=i>=11?-66:-86.4,right=i<4?-21:i<7?-18:-11;
  box((left+right)*.5,y,.1,right-left,6.93,.58,'beam','earth');
 }
 // Разложенные шкуры, верёвочная бухта и низкий стол на верхнем ярусе.
 box(-33,-62,49.25,23,35,.85,'parchment');
 box(-33.2,-61.5,50.1,17,27,.2,'cloth');
 for(let i of [-1,1])box(-33,-61+12*i,50.35,17,1,.21,'seam');
 box(-15,-64,49,9,20,7.5,'staves','bench');
 box(-70,-26,49,20,16,11.2,'beam','lid');
 for(let i of [-1,1])box(-70+i*6,-26,49,1.22,16.4,11.6,'iron');
 const coil=mark(207.4,99,50.2);
 for(let i=0;i<76;i++){
  const p=j=>add(coil,[(3+j*.063)*cos(.32*j),(3+j*.063)*sin(.32*j),.05*sin(.5*j)]);
  stem(p(i),p(i+1),.605,'hemp',4)
 }
 section='Задняя сторона';
 if(variant){
  // Плетёные панели занимают только заднюю часть под крышей.
  for(let k=0;k<2;k++){
   const y=-86+k*42;
   box(-86.4,y+20.5,50,1.4,41,28,'reed');
   for(let i=0;i<11;i++)stem([-87.3,y,51+i*2.42],[-87.3,y+41,51+i*2.42],.84,'weave',5);
   for(let i=0;i<5;i++)pole(-88.1,y+1+i*9.83,49,78,1.08,'timber','cut')
  }
  box(-66,-86,50,39,1.5,28,'reed');
  for(let i=0;i<11;i++)stem([-86,-87,51+i*2.42],[-46,-87,51+i*2.42],.85,'weave',5);
  for(let i=0;i<5;i++)pole(-84+i*9,-88,49,78,1.01,'timber','cut')
 }else{
  for(let y of [-86,-44])stem([-88,y,53],[-88,y+41,70],.95,'brace');
  stem([-87,-88,52],[-46,-88,69],.95,'brace')
 }
 section='Зелень';
 function ivy(x,y,h,r,z=0){
  for(let j=0;j<54;j++){
   const t=rnd(),k=r*(1-.72*t),a=x+k*(2*rnd()-1),b=y+k*(2*rnd()-1),v=z+h*t,size=1.25+rnd()*1.74;
   face([a-size,b,v],[a,b+size,v+.4],[a+size,b,v+size],[a,b-size,v+size*1.5],'ivy');
   face([a-size,b,v],[a,b+size,v+.4],[a+size,b,v+size],[a,b+size,v+2*size],'ivy')
  }
 }
 ivy(1,1,27,5);ivy(-4,2,10,4.1);ivy(7.7,8,8.5,5.7);ivy(19.7,9,6,3.3);ivy(12.9,-3,5.8,4.1);ivy(-3.6,15,6.3,4.1);ivy(12.1,7,6,3.3);ivy(2.1,9.5,5.2,3.4);ivy(3.3,16.4,10,3.15);
 ivy(-46.5,1,7.5,4.8);
 return faces
}
// Вертикальные полосы древесины из RTWC. Отмечены чистые участки между
// верёвками и перекладинами, без прозрачных краёв и соседних объектов.
const postStrips=[[47,168,193],[288,188,214],[231,30,49],[231,51,66],[192,96,111],[274,96,114]];
const stakeStrips=[[113,77,88],[120,82,91],[129,81,89],[192,96,111],[274,54,63],[231,51,66]];
const cutFaces=[[113,73],[120,75],[129,78],[193,91],[275,50],[237,46]];
function woodTone(rgb,k){
 const channel=c=>Math.min(255,Math.round((c&255)*k));
 return channel(rgb>>16)<<16|channel(rgb>>8)<<8|channel(rgb)
}
function townWood(m,x,y,z,n,g,sample){
 const {a,v,index,turn,length}=g;
 const distance=(x-a[0])*v[0]+(y-a[1])*v[1]+(z-a[2])*v[2];
 const t=clamp(distance/length,0,1);
 const u=.5+.49*cos(2*PI*(turn+index*.17));
 if(m==='cut'){
  const [sx,sy]=cutFaces[index%cutFaces.length];
  return sample(sx+Math.floor(u*3),sy+(n[2]>.9?0:Math.round(3*(1-t))),0xd9ae7d)
 }
 if(m==='binding'||m==='hemp'){
  // Три витка у ног опор и канат у входа дают разные светлые и тёмные пряди.
  const strand=Math.floor(m==='binding'?turn*15+z*2:distance*1.4+turn*3)%5;
  return index%2?sample(288+strand,219+Math.floor(2*t),0xad946f):
   sample(47+strand,198+Math.floor(2*t),0xc3ac83)
 }
 const strips=m==='pale'?stakeStrips:postStrips;
 const [sx,top,bottom]=strips[index%strips.length];
 // Для раскосов и поперечин волокна идут вдоль оси, независимо от наклона.
 const along=index%2?t:1-t;
 const row=top+Math.round(along*(bottom-top));
 const streak=sin(distance*.34+index+turn*PI*2);
 const grain=sample(sx+clamp(Math.floor(u*3+.36*streak),0,2),row,0x796b59);
 // Тень у перевязи, под поперечинами и в месте врезки раскоса.
 let k=1+.07*streak;
 if(m==='pale'){
  const rail=a[1]===-2?64:a[0]===-2?68:69;
  k*=.76+.24*clamp(Math.min(Math.abs(z-rail),Math.abs(z-51))/2.4,0,1)
 }else if(m==='pole'){
  k*=.76+.24*clamp(Math.min(Math.abs(distance-5),length-distance)/5,0,1)
 }else k*=.74+.26*clamp(Math.min(distance,length-distance)/2,0,1);
 return woodTone(grain,k)
}
function townDeck(m,x,y,z,n,sample){
 // Доски шириной 5,16 идут вдоль Y. Снимаем с исходного настила
 // диагональные полосы вдоль волокон и затемняем только шов у кромки.
 const board=(x+88.8)/5.16,k=Math.floor(board),across=board-k;
 if(m==='joist'||m==='edge'){
  const along=Math.abs(n[1])>.7?x:y;
  const depth=m==='joist'?46.4-z:49-z;
  const u=Math.round(8*(1-cos(PI*along/19)));
  const strip=sample(172+u,128+u*.5+clamp(depth*.62,0,2),0x695138);
  return woodTone(strip,depth<.9?.85:depth>2.5?.39:.57)
 }
 const u=Math.round(5*(1-cos(PI*(y+92+k*3.7)/13)));
 const offset=Math.floor(across*4);
 const strip=sample(196+u,106+u*.5+offset+(k%3===1?10:0),0x897853);
 return woodTone(strip,across<.14?.62:across>.86?1.12:1)
}
function material(m,x,y,z,n,data,wood){
 function sample(a,b,fallback){
  const i=4*((a|0)+(b|0)*W);
  return data[i+3]?data[i]<<16|data[i+1]<<8|data[i+2]:fallback
 }
 const grain=wood.get(n);
 if(grain)return townWood(m,x,y,z,n,grain,sample);
 if(m==='floor'||m==='plank'||m==='edge'||m==='joist')return townDeck(m,x,y,z,n,sample);
 const wrap=(a,b)=>(Math.floor(a)%b+b)%b;
 const v=Math.abs(n[0])>.65?y:x,t=wrap(v,9);
 switch(m){
  case 'hide':return sample(66+wrap(x,21),116-.5*wrap(x,21)+wrap(y,15),0xc5985c);
  case 'seam':return 0x876438;
  case 'blue':return sample(60+t,154-t*.5+wrap(z,3),0x183999);
  case 'cut':return sample(275+wrap(v,3),49+wrap(y,3),0xe9c499);
  case 'rafter':return sample(191+wrap(x+y,4),116+wrap(z+v,15),0x533d28);
  case 'beam':return sample(153+t,114+t*.5+wrap(z,4),0x48341f);
  case 'dark':return 0x312619;
  case 'iron':return 0x352d24;
  case 'earth':return sample(169+t,148+wrap(y,12),0x391d0f);
  case 'hemp':return sample(204+wrap(v,7),96+wrap(z,5),0xc4a777);
  case 'ivy':return sample(186+wrap(x+y,10),177+wrap(z+v,12),0x366822);
  case 'staves':return sample(165+wrap(v,7),98+wrap(z,10),0x855126);
  case 'lid':return sample(175+wrap(x,7),84+wrap(y,4),0xc49e68);
  case 'bench':return sample(257+wrap(x,7),126+wrap(y,3),0x8e581f);
  case 'reed':case 'weave':return sample(70+wrap(v,10),112+wrap(z,9),0xbb9761);
  case 'cloth':case 'parchment':return sample(205+wrap(x,7),74+wrap(y,6),0xd9ce9a);
  case 'coals':case 'embers':return sample(86+wrap(x,6),169+wrap(y,4),0xf34714);
  default:throw Error('Неизвестный материал '+m)
 }
}
function townData(variant,rgba){
 if(rgba.length!==W*H*4)throw Error('Ожидается спрайт RTWC 383 × 227');
 const wood=new Map();
 const paint=(m,x,y,z,n,data)=>material(m,x,y,z,n,data,wood);
 const mesh=prepareModel(buildTown(variant,wood),rgba,{reed:.51,weave:.67,hide:.83,cut:1.23,ivy:1.19,hemp:1.34},paint);
 for(const face of mesh.faces){
  if(!wood.has(face.n)&&face.section!=='Настил')continue;
  const [nx,ny,nz]=face.n;
  // Тень навеса уже рассчитана по геометрии. Сохраняем читаемость стоек под ним.
  face.light=clamp(1.04+.22*nx-.12*ny+.14*nz,.82,1.19);
  face.albedo=face.m==='pale'?1.23:face.m==='brace'?1.14:1
 }
 return mesh
}
