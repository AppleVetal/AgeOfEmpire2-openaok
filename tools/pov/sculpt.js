// Локальные обмеры в пикселях SLP. v задаёт уровень земли под точкой.
function sculpt(o,src,parts={},wireStudy){
 const {id,w:W,h:H}=o,F=[],signs=[-1,1];
 const detailed=[199,562,742,45,609,584,84,743,101,739,606,49,141,715,133,712,103,47,624,598,142,740,446,738,662,626,717,655].includes(id);
 const extras=[];
 let component=0,assembly='';
 function together(name,build){
  const parent=assembly;
  assembly=parent||name+component;
  build();
  assembly=parent
 }
 const at=(u,v,z=0)=>[v-H/2+(u-W/2)/2,v-H/2-(u-W/2)/2,z];
 const shift=([x,y,h],a,b,z=0)=>[x+a,y+b,h+z];
 const spot=(u,v,z)=>at(u,v+z,z);
 let partIndex=0;
 // Подстройка целого корпуса. Крыша, стены и стойки имеют одну систему координат.
 function part(start,type,z=0){
  const key=type+(partIndex++),p=parts[key];
  const group=F.slice(start);
  for(const f of group){f.part=key;f.z0=z}
  if(!p)return;
  const [a,b,c,dx,dy]=p;
  for(const v of new Set(group.flatMap(f=>f.p))){
   v[0]=a*v[0]+dx;v[1]=b*v[1]+dy;v[2]=z+c*(v[2]-z)
  }
 }
 const mat=m=>typeof m==='string'?base[m]:m;
 const wood=0x674125,bronze=0xa27638,oak=0x936036,iron=0x333335;
 const face=(a,b,c,d,m)=>{
  const n=norm(cross(sub(d,a),sub(b,a)));
  F.push({p:[a,b,c,d],m:mat(m),n,solid:component,assembly})
 };
 function solid(low,high,m,top=m){
  component++;
  const n=low.length;
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   face(low[i],low[j],high[j],high[i],m)
  }
  for(let i=1;i<n-1;i++){
   face(high[0],high[i],high[i+1],high[i+1],top);
   face(low[0],low[i+1],low[i],low[i],m)
  }
 }
 function box(p,w,d,h,m,cap=m){
  const a=w/2,b=d/2,r=[[ -a,b],[a,b],[a,-b],[-a,-b]].map(([x,y])=>shift(p,x,y));
  solid(r,r.map(v=>shift(v,0,0,h)),m,cap)
 }
 function beam(a,b,r,m=wood,n=4,R=r){
  if(detailed&&Math.hypot(...sub(a,b))<1e-7){component++;return}
  const t=norm(sub(b,a)),i=norm(cross(t,Math.abs(t[2])<.95?[0,0,1]:[1,0,0])),j=cross(i,t);
  const end=(p,k)=>Array.from({length:n},(_,s)=>{
   const f=(s+.5)*2*PI/n;
   return add(p,mul(add(mul(i,cos(f)),mul(j,sin(f))),k*(n===4?Math.SQRT2:1)))
  });
  solid(end(a,r),end(b,R),m)
 }
 const post=(p,h,r,m,n=8,R=r)=>beam(p,shift(p,0,0,h),r,m,n,R);
 function slab(a,b,c,d,t,m,edge=wood){
  const p=[a,b,c,d];solid(p.map(q=>shift(q,0,0,-t)),p,edge,m)
 }
 function roof(p,w,d,h,m,dir=0,ridge=1,edge=wood,t=2){
  const parent=assembly;
  assembly=parent||'roof'+component;
  const pt=(u,v,z)=>dir?shift(p,-v,u,z):shift(p,u,v,z);
  const a=(dir?d:w)/2,b=(dir?w:d)/2;
  const l=pt(-a*ridge,0,h),r=pt(a*ridge,0,h);
  for(const s of signs){
   const c=pt(-s*a,s*b,0),e=pt(s*a,s*b,0);
   slab(c,e,s>0?r:l,s>0?l:r,t,m,edge);
   if(ridge<1)slab(e,pt(s*a,-s*b,0),s>0?r:l,s>0?r:l,t,m,edge);
   else if(detailed){
    const g=[pt(s*a,s*b,-1.25),pt(s*a,-s*b,-1.25),s>0?r:l];
    solid(g,g.map(q=>shift(q,dir?0:-s*a,dir?-s*a:0)),'wall')
   }else face(e,pt(s*a,-s*b,0),s>0?r:l,s>0?r:l,'wall')
  }
  if(ridge>0)beam(l,r,t*.52,edge,6);
  assembly=parent
 }
 function arch(p,t,w,h,m='glass',trim='ash',b=1.35){
  const a=(x,z,k=0)=>shift(p,x*cos(t)+k*sin(t),-x*sin(t)+k*cos(t),z);
  const r=w/2,y=h-r,q=(i,R,k)=>a(cos(i*PI/10)*R,y+sin(i*PI/10)*R,k);
  const parent=assembly;
  assembly=parent||'arch'+component;
  if(detailed){
   const profile=k=>[a(-r,0,k),a(r,0,k),...Array.from({length:11},(_,i)=>q(i,r,k))];
   solid(profile(-.34),profile(.28),m)
  }else face(a(-r,0,.28),a(r,0,.28),a(r,y,.28),a(-r,y,.28),m);
  for(const s of signs)beam(a(s*r,0),a(s*r,y),b,trim);
  for(let i=0;i<10;i++){
   if(!detailed)face(a(0,y,.28),q(i+1,r,.28),q(i,r,.28),a(0,y,.28),m);
   beam(q(i,r,0),q(i+1,r,0),b,trim)
  }
  assembly=parent
 }
 function stairs(a,b,n,w,t=0){
  const p=(k,s=0,h=0)=>shift(add(a,mul(sub(b,a),k/n)),cos(t)*s,-sin(t)*s,h);
  for(const s of signs)beam(p(0,s*w/2),p(n,s*w/2),w*.073,wood);
  for(let j=1;j<=n;j++)beam(p(j,-w*.53),p(j,w*.53),w*.048,oak)
 }
 function cask(u,v,r,h){
  const start=F.length;
  const p=at(u,v);
  post(p,h*.5,r*.83,'wood',10,r);post(shift(p,0,0,h*.5),h*.5,r,'wood',10,r*.83);
  for(const k of [.18,.74])post(shift(p,0,0,h*k),1.4,r*.975,iron,10);
  part(start,'barrel')
 }
 const rnd=rng(id);
 function stones(u,v,w,d,r,count,m){
  const start=F.length;
  for(let i=0;i<count;i++){
   const a=rnd()*2*PI,k=Math.sqrt(rnd());
   post(at(u+w*k*cos(a),v+d*k*sin(a)),r*(.4+rnd()),r*(.6+rnd()*.6),m,6,r*.4)
  }
  part(start,'pile')
 }
 if(id===598){
  const p=at(39.5,120.4);
  const q=(x,y,z)=>shift(p,x,y,z);
  for(const s of signs){
   for(const t of signs){
    box(q(13.3*s-.19,12.26*t+.19,0),3.516,3.688,67,'wood');
    box(q(14*s,14*t,68),5.2,5,32,'wood');
    beam(q(13*s,13*t,34.24),q(-13*s,13*t,64), .9,wood);
    beam(q(13*s,13*t,33.8),q(13*s,-13*t,64),.78,wood)
   }
   box(q(0,s*14,35),33,1.2,1.3,oak);
   box(q(s*14,0,35),1.3,33,1.3,oak);
   box(q(0,s*16,70),33,2,13,'plank');
   box(q(-16,s*8,70),2,16,28,'plank');
   box(q(0,s*16,96),34,2,5,'plank');
   box(q(s*16,0,96),2,34,5,wood)
  }
  for(const s of signs)box(q(16*s,0,81),2,33,2.7,oak);
  box(q(0,0,64),35,35,6,'wood','plank');
  box(q(0,0,65),36.5,36.5,2,'blue');
  roof(q(0,0,100),39,39,8.63,'straw',0,.93,'blue',2);
  together('ladder',()=>stairs(q(19.93,-.2,0),q(17.45,-.1,70),10,11,PI/2));
  for(const s of signs)beam(q(14,5.5*s,63),q(18,5.5*s,63),1,wood);
  stones(64,124,6,3,2.5,21,'sand');
  stones(40,138,8,2,2.8,29,'sand')
 }
 if(id===72){
  const heads=[[14,26],[19,15],[23,19],[27,24],[30,14],[34,19],[37,15],[41,9],[46,14],[49,3],[53,10],[57,6],[62,0],[66,7]];
  for(let i=0;i<heads.length;i++){
   const start=F.length;
   const [u,v]=heads[i],x=u+1.5-(i/13)*5.1,y=85-u*.5;
   const p=at(x,y),t=spot(u,v+8,y-v-8);
   beam(p,t,2.17,'wood',7,1.90);beam(t,shift(t,0,0,8),2.12,oak,7,.13);part(start,'stake')
  }
  for(const v of [9,31])beam(at(15,77,v),at(65,52,v),1.6,'wood');
  stones(11,65,10,3,2.8,40,'sand');
  for(let i=0;i<50;i++){const x=19+rnd()*47;stones(x,88-x/2,9,5,3.4,4,'sand')}
 }
 if(id===199){
  // Сетка собрана из трёх полукруглых обручей. Продольные нити и обручи
  // используют общие узлы, включая точки крепления к нижним распоркам.
  const net=parts.net||{},rings=[],ties=[],lines=[];
  const knots=new Map();
  const knot=(p,base=false)=>{
   const i=ties.length;
   ties.push({p,base});
   const [u,v]=net.nodes?.[i]||[0,0];
   const point=shift(p,u/2+(base?v:0),-u/2+(base?v:0),base?0:-v);
   knots.set(point,i);return point
  };
  let count=0;
  function cord(a,b,r,m,n=6){lines.push({a,b,r,m,n})}
  function link(a,b,r,m,n=6){
   const j=count++,key=net.widths?.[j]??r;
   if(wireStudy)wireStudy.edges.push({a:knots.get(a),b:knots.get(b),r,n});
   const start=F.length;
   beam(a,b,key,m,n);
   for(let i=start;i<F.length;i++)F[i].strand=j
  }
  const steps=12;
  for(let k=0;k<3;k++){
   const x=[11.4,27.3,43][k],v=[29.8,23,14][k],r=[9.1,7.7,8.8][k];
   const h=[10.85,9.4,11.05][k],ring=[];
   for(let i=0;i<=steps;i++){
    const t=PI*i/steps;
    ring.push(knot(at(x-r*cos(t),v-.5*r*cos(t),h*sin(t)),!i||i===steps))
   }
   rings.push(ring);
   for(let i=0;i<steps;i++)cord(ring[i],ring[i+1],k===1?1.25:1.78,k===1?wood:'blue',8);
   if(k!==1)cord(ring[0],ring[steps],.71,wood)
  }
  for(let i=0;i<=steps;i++)for(let j=0;j<2;j++){
   const a=rings[j][i],b=rings[j+1][i];
   const A=ties[knots.get(a)].p,B=ties[knots.get(b)].p;
   const mid=knot(shift(mul(add(A,B),.5),0,0,i>0&&i<steps?-.4:0),i===0||i===steps);
   cord(a,mid,.29,oak);cord(mid,b,.29,oak)
  }
  // Придонный шнур и диагональные перевязи между обручами.
  for(let i=0;i<3;i++){
   const a=rings[i][0],b=rings[i][steps];
   const c=knot(mul(add(ties[knots.get(a)].p,ties[knots.get(b)].p),.5),true);
   if(i===1){cord(a,c,.47,wood);cord(c,b,.47,wood)}
   if(i>0)cord(rings[i-1][5],c,.22,oak);
   if(i<2)cord(c,rings[i+1][8],.24,oak)
  }
  const extra=[];
  for(const {a,b,r,m,n} of lines){
   if(r<1){
    const A=ties[knots.get(a)],B=ties[knots.get(b)];
    const join=knot(mul(add(A.p,B.p),.5),A.base&&B.base);
    link(a,join,r,m,n);extra.push({join,b,r,m,n})
   }else link(a,b,r,m,n)
  }
  for(const {join,b,r,m,n} of extra)link(join,b,r,m,n);
  if(wireStudy){
   wireStudy.ties=ties;
   wireStudy.segment=(a,b,r,n)=>{
    const index=F.length;
    beam(a,b,r,wood,n);
    return F.splice(index)
   }
  }
 }
 if(o.name.startsWith('BG')){
  const flip=o.name[2]==='B',state=o.name[3];
  const [cx,cy,a,b,h]=({
   605:[132,106,61,49,42],606:[132,106,61,49,42],607:[116,95,60,49,31],
   608:[114,106,61,49,42],609:[114,106,61,49,42],610:[116,95,60,49,31],
   738:[131,106,61,49,42],739:[131,106,61,49,42],740:[126,106,61,49,42],
   741:[114,106,61,49,42],742:[114,106,61,49,42],743:[116,106,61,49,42]
  })[id];
  const p=(x,y,z)=>flip?shift(at(cx,cy,z),y,x):shift(at(cx,cy,z),x,y);
  const block=(x,y,z,w,d,t,m,top=m)=>box(p(x,y,z),flip?d:w,flip?w:d,t,m,top);
  const stone=tx(606,[181,113,199,104,199,92,181,101],.31,.22),deck=tx(605,[100,50,145,74],.87,.46);
  const split=state==='D',left=state==='E',right=state==='F';
  // Крайние устои соединяют оба фасада. Оба прохода остаются сквозными.
  if(detailed&&!split){
   const span=({606:117,609:118,739:115,740:115,742:116,743:115})[id];
   const end=({606:51,609:52,739:47,740:47,742:48,743:48})[id];
   for(const s of signs){
    block(0,s*(end+40)/2,0,span,end-40,h-6,'dark',stone);
    block(0,s*(end-2),0,span+2,4,3,stone)
   }
  }
  for(const s of signs){
   const x=s*a;
   for(const [lo,hi] of split?[[-b,-8],[10,b]]:[[-b,b]]){
    const c=(lo+hi)/2;
    // Арочные своды идут под настилом от одного парапета до другого.
    if(s===1){
     const depth=split||state==='C'?5:state==='A'?8:11;
     if(id===738&&lo>0){
      block(5,c,h-3,2*a-10,hi-lo,3,stone,deck);
      block(-a+7,40,h,6,16,7,stone);
      block(0,14,0,115,7,h-2,'dark');
     }else block(0,c,h-depth,2*a,hi-lo,depth,stone,deck);
     if(!split&&state!=='C'){
      if(state!=='A')block(0,c,0,2*a,26,h-depth,'dark');
      else {
       // У въездного пролёта опора расширяется клином до уровня берега.
       const side=x=>[p(x,b,0),p(x,b,h-depth),p(x,-b,h-depth)];
       solid(side(-a),side(a),'dark');
      }
      if(state!=='A')for(const t of signs){
       for(let i=0;i<16;i++){
        const y=(i-7.5)*1.75,rise=Math.sqrt(196-y*y);
        block(0,t*27+y,15+rise,2*a,1.75,h-depth-15-rise,'dark')
       }
      }
     }
    }
    if(id!==738||s>0||lo<0)block(x,c,h-3,8,hi-lo,6,stone);
    for(let y=lo;y<hi;y+=10){
     const len=Math.min(10,hi-y);
     if((left&&s===-1||right&&s===1)&&rnd()<.52)continue;
     if(id===738&&s<0&&y>7)continue;
     block(x,y+len/2,h+3,7,len-.17,5,stone,'deck')
    }
    if(split&&s===1){
     if(id===738){
      if(lo>0)block(-4,47,2,124,5,h-14,'dark');
      const extent=lo>0?101:115;
      block(a-extent/2,c,0,extent,hi-lo-4,h-(lo>0?14:4),'dark')
     }else block(0,c,0,2*a-7,hi-lo-3,h-4,'dark')
    }
   }
   if(state==='C'){
    const t=s===1?31:9;
    block(x,0,h-t,6,2*b,t-3,stone)
   }
   else if(state==='A'){
    for(let j=0;j<10;j++){
     const z=s>0?h*(.1+.1*j):h*(1-.1*j);
     block(x,-b+(j+.5)*2*b/10,h-z,6,b/5,z,stone)
    }
   }else{
    for(const t of signs){
     const y=27*t;
     const ruin=detailed&&(left||right)&&s===-1;
     if(id===738&&s<0&&t>0)continue;
     if(!ruin)block(x,45*t,0,10,9,h,stone);
     else block(x,t*44,0,5,7,h-2,stone);
     if(!split)block(x,t*7,0,10,15,h,stone);
     for(let i=0;i<18;i++){
      const height=h-16-Math.sqrt(Math.max(0,144-(i-8.5)**2*1.78));
      block(x,y+(i-8.5)*1.4,h-height,10,1.4,height,stone)
     }
    }
   }
  }
 }
 // Размеры стен и уклон задаются отдельно для каждого корпуса.
 const clay='clay',thatch='straw',slate='slate';
 // Привязка деталей к стене. Внешняя нормаль задаётся четвертью оборота.
 function wallPoint(p,i,d){
  const a=i*PI/2;
  return (u,z,k=0)=>shift(p,(d+k)*sin(a)+u*cos(a),(d+k)*cos(a)-u*sin(a),z)
 }
 function framed(p,i,d,u,z,w,h,trim,round=true){
  const q=wallPoint(p,i,d),r=w/2;
  if(round)arch(q(u,z),i*PI/2,w,h,0x211914,trim,1.23);
  else{
   const panel=[q(u-r,z),q(u+r,z),q(u+r,z+h),q(u-r,z+h)];
   solid(panel,panel.map(v=>shift(v,.4*sin(i*PI/2),.4*cos(i*PI/2))),0x35271b);
   for(const s of signs)beam(q(u+s*r,z),q(u+s*r,z+h),1.1,trim);
   beam(q(u-r,z+h),q(u+r,z+h),1,trim)
  }
  beam(q(u-r-1,z,1),q(u+r+1,z,1),1.2,trim);
  beam(q(u,z,1),q(u,z+h,1),.61,oak);
  beam(q(u-r,z+h*.45,1),q(u+r,z+h*.45,1),.57,oak)
 }
 function dormer(p,i,d,w,depth,h,peak,tile,trim){
  const q=wallPoint(p,i,d);
  box(q(0,0,-depth/2),i%2?depth:w,i%2?w:depth,h,trim);
  roof(q(0,h,-depth/2),i%2?depth+3:w+4,i%2?w+4:depth+3,peak,tile,1-i%2,1,'blue',1.3);
  framed(p,i,d+.32,0,1.5,w*.61,h-1.9,wood)
 }
 function house(u,v,w,d,h,r,dir,tile=clay,m='wall',baseZ=0,open=false,e=3){
  const start=F.length;
  const q=(i,j,z)=>shift(at(u,v,z),i,j);
  if(id===129&&start===0){
   // Верх мельницы просматривается сквозь стойки под коньком.
   box(q(0,0,0),w,d,73,m);
   for(const s of signs)for(const t of signs)
    post(q(s*(w/2-.6),t*(d/2-.6),61),h-60,1.6,wood,4);
   box(q(0,0,93),w+1,d+1,2.6,wood);
   roof(q(0,0,h+1),w+2*e,d+2*e,24,tile,1,1,wood,2.2);
   part(start,'house');
   return
  }
  if(!open){
   box(q(0,0,baseZ),w,d,h-baseZ,m);
   box(q(0,0,baseZ),w+1.5,d+1.5,Math.min(5,h-baseZ),'block');
  }
  for(const s of signs){
   for(const t of signs){
    const x=s*(w/2-.6),y=t*(d/2-.6);
    box(q(x,y,baseZ),3,3,h-baseZ,wood);
    if(open){
     beam(q(x,y,h-10),q(x-s*10,y,h),1.3,wood);
     beam(q(x,y,h-10),q(x,y-t*10,h),1.3,wood)
    }
   }
   if(!open){
    for(const z of [h-4,baseZ+(h-baseZ)*.46]){
     box(q(0,s*d/2,z),w,1.6,2,wood);
     box(q(s*w/2,0,z),1.6,d,2,wood)
    }
    for(const a of [0,1]){
     const L=a?d:w,n=Math.floor(L/22);
     for(let i=1;i<n;i++){
      const c=L*(i/n-.5);
      box(q(a?s*w/2:c,a?c:s*d/2,baseZ),2,2,h-baseZ,wood);
      if(h-baseZ>38&&i%2){
       const k=c-L/n*.46;
       box(q(a?s*(w/2+.5):k,a?k:s*(d/2+.5),h-20),a?1.5:8,a?8:1.5,12,'glass');
       box(q(a?s*(w/2+.8):k,a?k:s*(d/2+.8),h-21),a?3:11,a?11:3,2,oak)
      }
     }
    }
   }
  }
  roof(q(0,0,h+1),w+2*e,d+2*e,r,tile,dir,1,wood,2.2);
  if(baseZ>0&&baseZ<48&&!open)for(const s of signs)for(const t of signs)box(q(s*(w/2-2),t*(d/2-2),0),4,4,baseZ+1,wood);
  part(start,open?'awning':'house',baseZ)
 }
 function barrelPile(points,r=6,h=14){
  for(const [x,y] of points)cask(x,y,r,h)
 }
 if(id===562){
  const q=(u,v,z)=>spot(u,v,z);
  // Металлическая скоба и связка распиленных досок на земле.
  beam(at(97,109,3),at(119,115,3),1.15,wood);
  beam(at(50,75,2),at(73,65,2),1.25,wood);
  beam(at(42,81,3),at(67,69,3),1.35,oak);
  for(let j=0;j<5;j++){
   const v=88.5-j*4,u=4+j*5;
   beam(q(u,v,4),q(u+(j===4?28:55.8),v+(j===4?14:29),4),4,'wood',8);
   if(j>0&&j<3)beam(q(u+1,v-6,11),q(u+51,v+20,11),3.5,'wood',8)
  }
  for(let i=0;i<6;i++)beam(q(99+4.3*i,85-i*3,8),q(127+5.63*i,109-i*1.7,4),2.9,'plank');
  for(const j of [0,1])beam(at(91+21*j,95+10*j,3),at(121+21*j,80+10*j,3),3,wood);
  // Подкосы лебёдки, козлы с распиленной колодой и рукоятью.
  for(const s of signs){
   const t=at(84,126,28);
   beam(at(83+13*s,128),t,2.35,wood);
   beam(at(72+3*s,107),at(73,104,27),1.62,wood)
  }
  beam(at(66,104,26),at(88,127,26),4,'wood',8);
  beam(at(86,127,26),at(119,130,17),1,wood);
  beam(at(47,95,24),at(77,78,24),1.65,wood);
  beam(at(47,95,17),at(77,78,17),1.85,oak);
  beam(at(48,95,3),at(48,95,25),.95,wood);
  box(at(81,90),12,8.6,18,'plank');
  for(let j=0;j<7;j++)box(at(81.8,92.6,18+j*6),17.2,8.6,6.05,'wood');
  beam(q(97,4,78),q(100,20,62),1.8,'wood');
  beam(q(81,47,44),q(71,58,33),1.75,'wood');
  for(const [u,v,z] of [[36,24,77],[95,6,76],[92,49,42]])post(q(u,v,z),5,3,wood);
  beam(q(36,24.7,77),q(98,5.2,77),2.2,'wood');
  beam(q(36,24,77),q(92,49,42),1.45,wood);
  beam(q(35.4,25,76),q(35.4,78,23),.36,iron);
  beam(q(82,12,77),q(80,38,51),1.3,wood);
  beam(q(89,29,65),q(91,44,42),2.45,wood);
  beam(q(77,35,55),q(98,46,45),3,wood);
  beam(q(90,27,65),q(80,31,58),2.1,wood);
  beam(q(96,5,76),q(95,20,64),1.7,iron);
  beam(q(36,78,23),q(38,78,23),2.35,iron,8);
  for(let i=0;i<4;i++)beam(q(55+i*7,25-i*2,76),q(74+i*3,35,58),1.03,'blue');
  beam(at(67,103,27),at(86,126,28),1.8,wood);
  beam(at(78,127,5),at(88,133,5),5,'wood',9);
  beam(at(60,125,4),at(71,119,4),3,wood);
  beam(at(57,90,24),at(69,86,24),2.5,wood);
  beam(at(82,92,56),at(94,83,67),1.54,'wood');
  for(const s of signs)beam(at(82,89+s*4,53),at(94,89+s*4,54),1.48,'wood');
  beam(at(63,106,5),at(94,114,5),1.7,wood);
  barrelPile([[21,107],[157,96]],3.6,12)
 }
 if([87,10].includes(id)){
  const early=id===87,roofMat=early?slate:clay;
  house(early?219:222.75,early?159:169.65,early?112:118,48,early?37:73.25,early?18:23,0,roofMat);
  for(let j=0;j<12;j++)beam(at(80+j*3.75,153+j*.3,56+j*4.1),at(80+j*3.75,153+j*.3,66+j*4.1),.8,wood);
  for(const t of signs)beam(at(81+8*t,150,67),at(125+8*t,157,116),1.3,wood);
  box(at(early?166:177,early?220:231),46,82,10,'block');
  house(early?166:177,early?220:231,46,82,40,12,1,roofMat,wood,0,true);
  if(!early)for(let j=0;j<3;j++)house(221+34*j,151+j*17,13,16,80,9,1,clay,'wall',61);
  const p=at(145,167);
  post(p,111,23,'wood',8);
  post(shift(p,0,0,104),32,30,'plank',8);
  for(const h of [104,128])post(shift(p,0,0,h),4,32,'blue',8);
  post(shift(p,0,0,136),30,35,roofMat,8,.1);
  for(let i=0;i<8;i++){
   const a=i*PI/4;
   post(shift(p,28*cos(a),28*sin(a),104),33,2,wood,4)
  }
  box(at(early?51:52,early?168:170.5),6,84,early?34:28.2,'plank');
  for(let i=0;i<4;i++){
   const q=at(34+24*i,(early?190:198.8)-i*11);
   post(q,20,2.5,wood);
   beam(shift(q,0,1,14),shift(q,2,1,14),9,bronze,14);
   beam(shift(q,2,1,14),shift(q,3,1,14),4,'gold',12)
  }
  box(at(81,150,52),19,18,4,'wood');
  for(const s of signs)post(at(81+8*s,150),54,2,wood);
  stairs(at(130,166),at(83,153,56),12,13,PI/2);
  for(const s of signs){
   beam(at(130+s*6,166,11),at(83+s*6,153,67),1.1,wood);
   beam(at(130+s*6,166),at(83+s*6,153,56),2.8,wood)
  }
  for(let i=0;i<3;i++)post(at(103+i*8,159),38-i*8,1.85,wood);
  stairs(at(83,153,56),at(126,157,105),10,13);
  for(let i=0;i<5;i++)post(at(236+i*6,(early?205:213)-i*3),18+rnd()*21,4,'ivy',6)
 }
 if(id===209||id===210){
  const advanced=id===210;
  house(advanced?176:179,advanced?150:143,68,advanced?162:180,advanced?66:76,18,1,clay,advanced?'stone':'wall');
  house(advanced?93:100,advanced?207:180,108,49,advanced?60:60,5,0,clay);
  house(advanced?258:269,advanced?167:146,95,47,66,17,0,clay,'block');
  const mat=advanced?'stone':'wall';
  for(const [x,y,w,h,r] of advanced?[[158,233,50,123,58],[337,189,50,125,61]]:[[163,209,52,98,30],[349,160,54,99,31]]){
   const p=at(x,y);
   box(p,w,w,h,mat);
   for(const z of [3,53,h-4])box(shift(p,0,0,z),w+3,w+3,4,'line');
   for(const l of signs)for(const j of [-1,1]){
    arch(shift(p,j*10,l*w/2,62),l>0?0:PI,9,26);
    arch(shift(p,l*w/2,j*10,62),l*PI/2,9,26)
   }
   roof(shift(p,0,0,h),w+8,w+8,r,clay,0,0,wood);
   if(advanced)post(shift(p,0,0,h+r-2),7,2,'gold')
  }
  const p=at(advanced?282:278,advanced?234:222);
  box(p,29,29,6,'stone');box(shift(p,0,0,6),22,22,18,'ash');
  box(shift(p,0,0,23),25,25,4,'stone');
  // Фигура учёного. Кисти лежат под краями наклонного свитка.
  together('scholar',()=>{
   const q=(u,d,z)=>shift(p,(d+u)*.707,(d-u)*.707,z);
   const marble=advanced?0xe4d8bc:0x928e85,fold=advanced?0xb7aa98:0x686762;
   for(const s of signs){
    beam(q(s*5,-3,28),q(s*5,5,28),2.35,fold,7);
    beam(q(s*5,0,28),q(s*4,0,41),3.1,fold,7,4)
   }
   beam(q(0,0,31),q(0,-1,51),10,fold,10,6);
   beam(q(0,-1,46),q(0,-2,62),6.7,marble,10,9);
   for(let j=-2;j<=2;j++)beam(q(j*4,4,33),q(j*2.5,4,51),1.3,marble,5,.7);
   beam(q(0,-2,61),q(0,1,68),3.7,marble,8);
   beam(q(0,1,65),q(0,1,73),4.5,marble,9,5.3);
   beam(q(0,0,71),q(0,0,75),5.9,fold,10,3);
   beam(q(0,5,70),q(0,6.8,68),1.1,marble);
   for(const s of signs){
    beam(q(s*7,-2,60),q(s*11,3,49),3.9,marble,8,2.8);
    beam(q(s*11,3,49),q(s*9,13,51+s*3),2.55,marble,8,1.85)
   }
   const paper=(x,y)=>q(x,14-y*.42,51+x*.32+y);
   const sheet=[paper(-10,-4),paper(10,-4),paper(10,9),paper(-10,9)];
   solid(sheet,sheet.map(v=>shift(v,.68,.68)),advanced?0xffefce:0xb2a996);
   for(const s of signs)beam(paper(10*s,-4),paper(10*s,9),1,marble,7);
   for(let j=0;j<4;j++)beam(shift(paper(-7,j*2.4-1),.8,.8),shift(paper(6-j%2*4,j*2.4-1),.8,.8),.28,fold)
  });
  if(advanced)box(at(258,237),66,79,2,'deck');
  box(at(225,advanced?190:165),38,44,24,'stone');
  stairs(at(217,advanced?222:200),at(220,advanced?189:165,24),10,32,PI/2);
  for(const [x,y] of [[193,advanced?248:222],[212,advanced?239:218],[378,advanced?191:175],[128,advanced?239:209],[53,179],[379,178]])stones(x,y,11,5,7,10,'ivy')
 }
 if([45,47,133,446].includes(id)){
  const port=id===446,old=id===45,stage=id===133;
  const cx=port?208:old?124:114,cy=port?181:old?218.6:222;
  const p=at(cx,cy);
  const w=port?170.9:113,d=port?148:old?95:112;
  for(let i=-3;i<=3;i++){
   const depth=d-(Math.abs(i)===3?d*.31:0);
   box(shift(p,w*i/7,0,10),w/7,depth,7,wood,'plank');
   for(const s of signs)if(i%2)post(shift(p,w*i/7,s*(depth/2-2)),24,4,wood)
  }
  for(const s of signs)for(const t of signs){
   const q=shift(p,s*(w*.45),t*d*.32);
   post(q,34,3,'wood');post(shift(q,0,0,29),4,3.2,'line');
   post(shift(p,s*(w*.32),t*d*.47),33,3,'wood')
  }
  if(port){
   house(190.8,182,86,72.5,93,25,1,'clay','wall',17);
   for(const [u,v,h,side] of [[59,173,155,-1],[264,147,144,1]]){
    const a=at(u,v);
    post(a,h,1.7,wood);
    beam(shift(a,0,0,h-7),shift(a,side>0?32:0,side<0?32:0,h-7),1,wood);
    beam(shift(a,0,0,14),shift(p,side*51,-side*33,14),4,wood);
    post(a,35,4,'wood');
    box(shift(a,side>0?16:0,side<0?16:0,h-29),side>0?16:1,side<0?16:1,22,'blue')
   }
   for(const s of signs){
    const a=at(s>0?326:78,196,43),b=at(s>0?401:2,194,12),c=at(s>0?342:51,216,5);
    if(s<0)beam(at(4,195,13),at(76,193,41),2,wood);
    beam(a,b,1.2,wood);beam(a,c,1.2,wood);beam(b,c,1.1,wood);
    beam(a,shift(p,s*67,-s*50,14),3.3,wood);post(shift(a,0,0,-43),45,3,'wood');
    for(let j=0;j<18;j++){
     const t=j/18,lerp=(x,y)=>add(mul(x,1-t),mul(y,t));
     beam(lerp(a,b),lerp(c,b),.7,iron);
     beam(lerp(a,b),lerp(a,c),.7,'blue')
    }
   }
  }else if(old){
   house(139,208.5,86,68,84.7,20.6,0,thatch,wood,17);
   box(at(127,260),36,24,10,'plank');
   box(at(27,224),23,16,17,'wood');
   box(at(215,203),16,33,17,'wood');
   box(at(203,235),16,14,14,'wood');
   post(at(163,193),18,3,bronze);
   for(const [x,y] of [[-7,232],[36,250],[102,303],[143,306],[197,275],[226,256],[245,229],[250,218]]){
    const a=at(x,y);
    post(a,37,2.45,wood);
    beam(shift(a,0,0,26),at(x<115?x+18:x-17,y-13,21),1.7,wood)
   }
   for(const [u,v,x,y] of [[-9,226,52,197],[97,273,143,260],[186,224,244,202]]){
    beam(at(u,v,22),at(x,y,22),4,'wood');
    for(const a of [at(u,v),at(x,y)])post(a,29,3.25,'wood')
   }
   for(const [u,v,a,b] of [[52,217,36,218],[141,234,120,251],[212,215,237,212]])beam(at(u,v,99),at(a,b,24),.63,wood);
   beam(at(52,207,92),at(43,217,24),1,oak);
   for(const s of signs){
    box(shift(p,s*52,-s*9,10),23,40,7,'wood');
    for(const t of signs)post(shift(p,s*65,t*19),28,2.5,wood)
   }
  }else if(stage){
   house(97.3,211,59.5,72.8,76,29.5,1,slate,'plank',17);
   house(55,229,66,19,60,12,0,slate,'wood',17,true);
   stairs(at(94,216,16),at(127,187,51),11,20,0);
  }else{
   house(115,231,73,68,83,27,1,clay,'wall',16);
   stairs(at(139,258,14),at(154,226,34),9,31,PI/2)
  }
  const points=port?[[83,188],[131,220],[248,212],[269,192],[105,206],[267,222],[296,183],[207,202],[155,214]]:old?[[49,210],[168,247],[205,182],[216,186],[110,205]]:[[12,224],[102,266],[122,262],[205,218],[215,210],[22,212]];
  for(const [x,y] of points)cask(x,y,7.4,21);
  if(stage){box(at(187,221),42,33,43,'wood');house(53,196,34,34,65,13,1,slate,wood,18,true);barrelPile([[179,195],[199,183],[185,191],[172,183],[209,187]],7,24)}
  if(port){box(at(184,245),74,84,16,'dark','deck');beam(at(145,268,4),at(181,286,4),3.2,'wood');barrelPile([[81,152],[96,151],[108,146],[312,151],[325,139],[315,154],[321,191],[80,206],[93,207],[105,206]],8,23)}
  if(stage||id===47){
   const piles=stage?[[4,247],[37,262],[62,269],[115,276],[158,279],[219,247]]:[[2,237],[21,239],[81,268],[111,278],[142,277],[205,247],[224,231]];
   for(const [x,y] of piles){
    const a=at(x,y);post(a,38,stage?1.64:2.35,wood);
    beam(shift(a,0,0,25),at(x+(x>110?-10:10),y-16,20),2.05,wood)
   }
   if(stage){
    post(at(165,181),54,2,bronze);post(at(191,187),52,2.2,wood);
    box(at(181,189),22,26,24,'plank');
    post(at(213,181),45,1.75,'wood');post(at(167,181),56,2,bronze)
   }else{
    post(at(6,213),34,2,'blue');post(at(224,221),40,2,'blue');
    box(at(150,177,56),14,15,12,'blue')
   }
  }
  if(stage)barrelPile([[129,190],[145,187],[155,197],[184,236],[164,241],[144,244],[67,236]],8,21);
  if(!port)for(const [x,y] of [[31,17],[118,8],[69,57],[93,85],[135,43],[160,62],[212,39],[142,89],[72,42]]){
   together('bird',()=>{for(const s of signs)beam(spot(x,y,151),spot(x+3*s,y-2,153),.8,0xfff9ea,4,.28)})
  }
 }
 if([624,625,626].includes(id)||id>=712&&id<=719){
  const [u,v,r,h,peak]=({
   624:[74.55,126.3,37.6,45.8,31.4],625:[49,65,24,40,23],626:[43.4,66.2,23,43,19.9],
   712:[96,107,55,46,60],713:[78,69,32,36,33],714:[58.4,70.5,32,34.5,36.2],
   715:[54,71,30,36,34],716:[51,63,30,31,29],717:[47,63,30,31,29],
   718:[61,65,30,33,29],719:[69,77,47,14,61]
  })[id],p=at(u,v),tent=id<700,straw=id>=712&&id<716;
  const material=tent?0xe3e5ea:straw?'straw':0xae7839;
  const r1=tent?r*.55:r;
  post(p,h,r,material,24,r1);
  post(shift(p,0,0,h-3),4,r1+1,'line',24);
  if(id===719){
   for(let i=0;i<8;i++)post(shift(p,0,0,h+peak*i/8),peak/8,r*(1-.82*(i/8)**1.15),'sand',32,r*(1-.82*((i+1)/8)**1.15))
  }else{
   if(id===624)post(shift(p,0,0,h),10,r,'canvas',28);
   post(shift(p,0,0,h+(id===624?9:0)),peak,(id===625||id===626?.66:1.03)*r,material,24,1)
  }
  for(let i=0;i<16;i++){
   const a=2*PI*i/16,q=(s,z)=>shift(p,s*cos(a),s*sin(a),z);
   beam(q(r+1,0),q(r1+.4,h),tent?1.15:.7,tent?'flag':wood);
   if(!straw&&id!==719)beam(q((id===625||id===626?.65:1.025)*r,h+(id===624?9:0)),q(.5,h+peak+(id===624?9:0)),.72,tent?'blue':oak);
   if((straw||id===624)&&i%2===0)beam(q(r*.94,h),q(r*(id===714?1.26:1.27),0),1.05,wood)
  }
  if(!tent)post(shift(p,0,0,9),3,r+.72,'line',24);
  if(id===624){
   beam(at(130,128),at(124,130,72),2,'canvas');
   beam(at(103,120,53),at(112,116,63),1.1,bronze);
   for(const s of signs)beam(at(74+60.5*s,130),at(71+43*s,131,45),5,'canvas');
   post(shift(p,0,0,84),54,1.1,bronze);
   for(let i=0;i<3;i++)beam(shift(p,0,0,134-7*i),spot(45,15+8*i,110-8*i),1.14,i===1?'blue':'gold')
  }
  if(!tent)extras.push(()=>together('binding',()=>{
   // Обручи проходят по всей окружности, в том числе со стороны входа.
   for(const z of [h*.29,h-5]){
    post(shift(p,0,0,z),3.8,r+1.38,'blue',24);
    post(shift(p,0,0,z+3.8),.85,r+1.5,0xc6aa78,24)
   }
   if(straw)for(let j=1;j<4;j++){
    const k=j/4;
    post(shift(p,0,0,h+k*peak-1.4),2.3,r*1.03*(1-k)+2.1,0x775532,24,r*1.03*(1-k)-1)
   }
  }));
  if(id===719)for(const l of signs)box(at(84+l*22,124),4,4,36,wood);
  if(id===712||id===719)box(at(id===712?121:86,id===712?134:104),23,22,29,wood);
  if(id===713)barrelPile([[51,94],[60,98],[72,91]],5,10);
  if(id===626)box(at(81,63),7.2,4,29.6,'canvas');
  if(id===625)cask(12,73,5,17);
  if(id===712||id===719)house(id===712?121:86,id===712?144:112,26,28,39,14,1,material,'wood',0,true);
  if(id===712){
   for(let i=0;i<9;i++)box(at(94+4*i,152+i*.45),4,12,5,wood);
   beam(at(2,103),at(28,102,41),1.45,wood);
   beam(at(180,114),at(155,113,49),1.7,wood)
  }
  if(id===715){
   for(const t of signs)post(at(112+t*9,77),29,1.45,wood);
   beam(at(103,77,29),at(121,77,29),1.2,wood);
   post(at(111,79),12,6,iron,9)
  }
  if(id===626){
   beam(at(72,62),at(71,62,36),1,wood);
   box(at(79,55,18),12,2,14,'flag');
   post(at(48,80),12,3.7,'ash');post(at(39,82),12,3,'stone')
  }
  if(id===713||id===715)box(at(id===713?23:108,81),22,14,21,'plank');
  if(id===717){
   for(let j=0;j<3;j++)beam(at(62,98.2-j*4,3+j*2),at(106,76.4-j*4,3+j*2),3,wood,8);
   for(const x of [73,94])beam(at(x,132-x/2,2),at(x-5,124-x/2,2),1.5,wood)
  }
  if(id===714){
   for(let j=0;j<3;j++)beam(at(67+j*4,98+j*2,3),at(108+j*4,76+j*2,3),3,wood,8);
   for(let j=0;j<2;j++)beam(at(69+j*4,99+j*2,8),at(110+j*4,77+j*2,8),3,wood,8)
  }
  if(id===716||id===718)barrelPile([[46,90],[53,94],[62,91]],4,9)
 }
 // У ворот A и B оси совпадают с осями карты, C и D повернуты на 45°.
 if(o.name.startsWith('GT')&&id!==85){
  const a=o.name[2],open=o.name[3]==='B',tall=o.name[4]==='3';
  const t={A:PI/2,B:0,C:-PI/4,D:PI/4}[a],diag=a==='C'||a==='D',d=diag?101.82:72;
  const v=H-(tall?26:24)-(a==='D'?72:diag?0:36),w=id===660?50.1:tall?50:45,h=id===660?129.25:tall?130:123;
  const p=(x,y,z)=>shift(at(W/2,v,z),x*cos(t)-y*sin(t),x*sin(t)+y*cos(t));
  for(const s of signs){
   const q=p(d*s,0,0);
   box(q,w,w,h,'block','deck');
   for(const z of [1,6,h-46,h-42,h-13,h-3])box(shift(q,0,0,z),w+2,w+2,3.4,z===6?'line':'stone');
   for(const k of signs)for(const j of signs){
    box(shift(q,k*(w/2-2),j*(w/2-2),0),5.4,5.4,h,'ash');
    for(const b of [0,1])arch(shift(q,b?k*w/2:j*10,b?j*10:k*w/2,h-38),b?k*PI/2:k>0?0:PI,7,20,'void','stone',1)
   }
   for(const k of signs)for(const b of [0,1]){
    const side=(u,z)=>shift(q,b?k*w/2:u,b?u:k*w/2,z);
    box(side(0,h-1),b?3:w+4,b?w+4:3,8,'stone');
    if(tall)for(let j=-1;j<=1;j++)box(side(j*(w/2-1),h+6),7,7,8,'ash')
   }
  }
  const bar=(u,z,l,r,m)=>beam(p(-l,u,z),p(l,u,z),r,m);
  const z=tall?82:91,l=d-w*.43;
  for(let j=0;j<4;j++)bar(0,z+(id===662?10+j*6:4+j*7),l,4,'stone');
  for(const s of signs)bar(s*6,z+21,l,2.2,'ash');
  if(id===662)for(let j=-3;j<=3;j++)for(const s of signs){
   const a=(j*20+201.5-W/2)/Math.SQRT2;
   beam(p(a+1.4*s,0,121),p(a+5*s,0,129),1.45,iron)
  }
  const step=a==='C'?(tall?14:7.2):tall?14:15,n=a==='C'?(tall?4:8):3;
  const grate=[112,122,132,144,154,164,173,183,193,204,215,225,235,245,255,265,277];
  for(let i=-n;i<=n;i++){
   const x=a==='C'?((tall?(open?200.9+i*20:200.6+i*20):grate[i+8])-W/2)/Math.SQRT2:i*step,bottom=open?47:1;
   if(id===662){
    beam(p(x,0,59),p(x,0,134),1.57,iron);
    beam(p(x,0,48),p(x,0,60),.72,iron);
    beam(p(x,0,47),p(x,0,54),.18,iron,4,1.09)
   }else beam(p(x,0,bottom),p(x,0,open?z+(tall?49:37):z+4),a==='C'?(tall?(open?1.694:1.554):.69):tall?1.6:1.18,iron);
   const len=id===662?10*(i/n)**4:24*(i/n)**6;
   if(len>1)beam(p(x,0,z-len),p(x,0,z+(id===662?9:1)),step*.55,'block')
  }
  if(a==='C'){
   const rows=tall?(open?[34,37,46,56,59,89,96,108]:[92,104,109,121,126,138,143,156]):(open?[26,71,92,101]:[70,95,116,136]);
   for(const y of rows)bar(0,v-y-.5,l,id===662?(y===46?.96:1.5):tall?1.39:.9,iron)
  }else for(let i=open?50:9;i<(open?z+37:z);i+=tall?17:16.5)bar(0,i,l,tall?1.34:.98,iron);
  if(tall)for(let j=-5;j<=5;j++)box(p(l*j/5,0,z+27),7,7,7,'ash')
 }
 if([117,155,208].includes(id)){
  const fort=id===208,tall=id===155;
  const w=tall?43:fort?16:26,d=tall?47:fort?50:46,h=tall?68:fort?99:55;
  const p=at(W/2,H-(w+d)/4);
  box(p,w,d,h,'block');
  for(const z of [3,7,h-6])box(shift(p,0,0,z),w+1.4,d+1,3,z===7?'line':'ash');
  if(fort){
   const a=shift(p,0,0,67);
   roof(a,w+3,d+3,12,'slate',1,.98,'blue');
   for(const s of signs)box(shift(p,12*s,0,71),4,d,27,'slate')
  }
  for(const s of signs){
   const a=shift(p,s*(w/2-1.5),0,h);
   box(a,4,d,14,'stone');
   for(let j=-2;j<=2;j++)arch(shift(a,2*s,9*j,1),s*PI/2,4,8,'void','ash',.6);
   box(shift(a,0,0,13),5,d,3,'ash');
   if(tall)for(let j=-1;j<=1;j++)box(shift(a,j*0,j*17,15),7,12,6,'ash')
  }
 }
 if([234,235,236,684].includes(id)){
  const woodTop=id===234||id===684,watch=id===684;
  const u=watch?74:id===236?52:55,v=watch?185:id===234?208:230;
  const p=at(u,v),w=watch?45:id===234?41:40,z=watch?92:id===234?107:111;
  box(p,w,w,z,'block');
  for(const h of [3,z-7,z-3])box(shift(p,0,0,h),w+3,w+3,3,h===z-7?'blue':'ash');
  const t=shift(p,0,0,z),H1=watch?39:woodTop?57:68;
  box(t,w+9,w+9,H1,woodTop?'wood':'stone');
  for(const s of signs)for(const j of signs){
   box(shift(t,s*(w/2+2),j*(w/2+2),0),4,4,H1,woodTop?wood:'ash');
   arch(shift(t,j*11,s*(w/2+4.55),13),s>0?0:PI,13,H1-20);
   arch(shift(t,s*(w/2+4.55),j*11,13),s*PI/2,13,H1-20);
   if(!woodTop)post(shift(p,s*(w/2+1),j*(w/2+1),65),58,4,'stone',8,6)
  }
  box(shift(t,0,0,2),w+8,w+8,8,'line');
  const roofBase=shift(t,0,0,H1);
  if(woodTop)post(roofBase,watch?52:27,watch?42:42,watch?'slate':'clay',8,2);
  else{
   roof(roofBase,51,50,37,'clay',0,0);
   for(const s of signs)for(const j of signs)roof(shift(roofBase,s*13,j*13,1),25,25,36,'clay',0,0)
  }
  together('masonry',()=>{
   for(let i=0;i<4;i++){
    const q=wallPoint(p,i,w/2);
    for(let j=1;j<Math.floor((z-7)/5);j++){
     const length=(j+i)%2?7:4;
     box(q(w/2-length/2,5*j,.19),i%2?1:length,i%2?length:1,4.6,j%2?0xbbaa8c:0x938776);
     box(q(-w/2+length/2,5*j,.19),i%2?1:length,i%2?length:1,4.6,j%2?0xbbaa8c:0x938776)
    }
    framed(p,i,w/2+.54,0,z*.56,8,z*.18,0xb7aa90);
    const upper=wallPoint(t,i,w/2+4.7);
    for(const u of [-11,11]){
     beam(upper(u-10,6,.68),upper(u+10,6,.68),3.44,'blue');
     beam(upper(u-9,8,4.14),upper(u+9,8,4.14),.47,0x4474db)
    }
    beam(upper(-w/2-4,1),upper(w/2+4,1),1.7,'blue');
    beam(upper(-w/2-4,11),upper(w/2+4,11),1.4,wood);
    for(const u of [-22,0,22])beam(upper(u,0),upper(u,H1),1.5,woodTop?wood:0xab997b)
   }
  });
  if(id===234){
   post(shift(roofBase,0,0,27),12,1.4,'iron');
   for(let i=0;i<4;i++)dormer(shift(roofBase,0,0,1),i,36,14,18,10,7,clay,0x97896e)
  }
  if(id!==236){
   stones(u+3,v+15,22,7,6,32,'ivy');
   const x=watch?28:id===235?26:33,y=watch?201:id===235?235:221;
   house(x,y,21,17,watch?40:30,9,1,watch?'slate':'clay','wood',0,true);
   arch(shift(p,0,w/2,0),0,12,31,'void');
   for(let j=0;j<15;j++)stones(u+(watch?32:14)+rnd()*12,v+5-rnd()*13,5,7,4,7,'ivy')
  }
 }
 if(id===445)box(at(195,126),195,195,28,'sand');
 if([71,141,142].includes(id)){
  const late=id===142,mid=id===141,mat=id===71?'slate':'clay',x=W/2,y=late?177:mid?164.4:165;
  const p=at(x,y),w=late?90:mid?78.1:91;
  // Новые детали добавляются после обмера корпуса, чтобы не сместить номера его опор.
  const addWindows=()=>together('gallery',()=>{
   for(let i=0;i<4;i++){
    const q=wallPoint(p,i,w/2+1);
    const count=late?3:2;
    for(let j=0;j<count;j++){
     const u=w*((j+.5)/count-.5);
     framed(p,i,w/2+1.3,u,late?68:65,late?16:mid?14:24,late?31:mid?17:27,late?0xd9caaf:wood,!mid);
     if(!late)for(const s of signs)beam(q(u+s*(mid?11:17),60),q(u+s*(mid?11:17),102),1.45,wood)
    }
    beam(q(-w/2,60),q(w/2,60),1.6,'blue');
    beam(q(-w/2,101),q(w/2,101),1.7,wood)
   }
  });
  extras.push(addWindows);
  box(shift(p,0,0,52),w,w,62,late?'stone':'wall');
  for(const h of [51,56,109])box(shift(p,0,0,h),w+2,w+2,3,h===51?'blue':'wood');
  for(const s of signs)for(const t of signs)box(shift(p,s*(w/2-1),t*(w/2-1),0),5,5,115,'wood');
  for(let i=0;i<2;i++){
   roof(shift(p,0,0,115),w+5,w+5,late?39:mid?26:25,mat,i,1,'blue');
   const sign=i?1:-1;
   for(const [u,v] of [[-46,-21],[0,1],[46,-21]]){
    const foot=at(x+sign*(96+u),y+(late?70:60)+v);
    const t=late?3:1.92;
    box(foot,t*2,t*2,late?53:48,late?'stone':wood);
    for(const s of signs)beam(shift(foot,0,0,32),shift(foot,s*14,0,49),1.6,wood)
   }
   house(x+sign*96,late?215.5:203,i?90:88,i?88:90,late?47:49,late?19:mid?23:18,1-i,mat,wood,0,true,2);
   for(const j of signs)for(const k of signs){
    const q=shift(at(x+sign*96,late?215:203),j*43,k*43,0);
    post(q,47,late?3.3:2.45,late?'stone':'wood',6);
    box(q,late?8:5,late?8:5,7,late?'ash':wood)
   }
  }
  stairs(at(x+14,y+26),at(x+12,y,48),12,19,PI/2);
  for(const s of signs)for(const t of signs){
   const a=at(x+96*s,late?215:203);
   const b=shift(a,43*t,43*t,30);
   beam(b,shift(b,-t*14,0,17),1.85,wood);
   beam(b,shift(b,0,-t*14,17),1.85,wood)
  }

  if(mid||late){
   // Подкосы щипцовых навесов и опорные тумбы.
   for(const s of signs)for(const j of signs){
    const foot=at(x+s*(96+44*j),late?218:207);
    box(foot,late?9:5,late?9:5,8,late?'ash':wood);
    beam(shift(foot,0,0,28),shift(foot,0,-16*j,48),1.9,wood);
    beam(shift(foot,0,0,28),shift(foot,16*j,0,48),1.9,wood)
   }
   if(mid){
    // Колесо телеги и бочка у левых стоек.
    beam(at(232,212,5),at(235,212,5),8.6,oak,12);
    post(at(64,219),12,4.8,'wood');
    post(at(314,214),15,5.4,'wood');
    for(const s of signs)box(at(190+161*s,179),12,14,44,'plank');
    for(const s of signs)beam(at(x+96*s,204,46),at(x+144*s,183,58),2.2,wood)
   }
  }
  if(late)box(at(193,234),25,26,17,'stone','blue');
  else if(mid){
   for(const x of [102,278])stones(x,231,6,6,6,16,'ivy')
  }else barrelPile([[50,212],[105,239],[278,240],[354,210]],5,14);
  if(!late)for(const dx of [-48,48])stones(x+dx,y+58,3,2,3,8,'ivy');
  if(mid)for(const s of signs){
   const q=at(x+96*s,205);
   beam(shift(q,-43,0,48),shift(q,43,0,48),1.7,wood);
   for(const t of signs)beam(shift(q,41*t,41*t,32),shift(q,20*t,41*t,48),1.75,wood)
  }
 }
 if([12,498,20].includes(id)){
  const early=id===12,late=id===20;
  const p=at(W/2,early?135:182),a=early?68:67,h=early?47:62;
  box(p,2*a,2*a,3,'deck');
  for(const s of signs){
   box(shift(p,0,-a*s),137,8,h,'block','deck');
   if(s<0)box(shift(p,a*s,0),8,136,h,'block');
   else{
    for(const j of signs)box(shift(p,a*s,j*42),9,52,h,'block');
    box(shift(p,a*s,0,h-13),9,38,13,'block');
   }
   for(let i=-8;i<=8;i++){
    const x=i*8;
    for(const q of [shift(p,x,s*a,h),shift(p,s*a,x,h)]){
     if(early){
      post(q,23,1.8,'wood',5);post(shift(q,0,0,23),5,1.83,'wood',5,0)
     }else post(q,16,1.15,wood,4)
    }
   }
   for(const z of [h+3,h+14]){
    box(shift(p,0,s*a,z),135,2,2,wood);
    box(shift(p,s*a,0,z),2,135,2,wood)
   }
  }
  if(early)house(164,137,86,44,61,17,0,thatch,'wood',0,true);
  else{
   house(195,163,153,65,99,24,0,late?clay:slate,'wall',48);
   house(68,201,90,23,65,13,0,late?clay:slate,'wood',49,true);
   for(const x of [134,183,233])house(x,125+.5*(x-134),20,22,87,11,1,late?clay:slate,'wall',62);
   for(const [x,y] of [[34,178],[58,205],[130,230],[266,186]])stones(x,y,15,6,6,16,'ivy')
  }
 }
 if([70,463,68,584].includes(id)){
  if(id===70){
   const p=at(83,87);
   box(p,68,53,45,0x392d27);
   together('logs',()=>{
    for(let i=0;i<4;i++){
     const w=i%2?55:70,q=wallPoint(p,i,i%2?35:27.5);
     for(let j=0;j<w/5;j++){
      const u=j*5-w/2+2.5;
      beam(q(u,0),q(u,45),2.68,[0x79624a,0x998572,0x645747,0x826d5a][(j+3*i)%4],8)
     }
     beam(q(-w/2,43,2),q(w/2,43,2),1.7,wood);
     beam(q(-w/2,45,3),q(w/2,45,3),1.3,'blue')
    }
    roof(shift(p,0,0,46),80,65,14,thatch,1,1,'blue')
   });
   partIndex++;
   house(126,89,31,26,49,6,1,thatch,'wood',0,true);
   barrelPile([[16,78],[30,88],[44,95],[65,108],[110,96]],6,13);
   for(const s of signs)beam(at(45+s*38,110),at(40+s*19,83,47),.65,oak)
  }
  if(id===463){
   house(89,130.8,62.6,71,61,24,1,slate);
   // Продолжение переднего ската, включая два закрытых треугольных торца.
   const p0=at(89,130.8),q=(x,y,z)=>shift(p0,x+5,y,z);
   together('extension',()=>{
    box(q(39,21,0),19,24,39,'wall');
    for(const s of signs){
     const end=[q(30,21+12*s,38),q(49,21+12*s,38),q(30,21+12*s,64)];
     solid(end,end.map(v=>shift(v,0,-s,0)),'wall');
     post(q(48,21+12*s,0),39,1.5,wood,4)
    }
    slab(q(26,7,69.3),q(51,7,38),q(51,35,38),q(26,35,69.3),2.2,slate);
    beam(q(49,9,5),q(49,33,5),1.5,'blue');
    const chimney=q(3,-40,0);
    box(chimney,14,13,108,'ash');
    box(shift(chimney,0,0,105),16,15,6,'block',0x241d18)
   });
   partIndex+=2;
   stones(114,151,20,8,5,26,'ivy');
   const p=at(186.5,142);post(p,18,12.3,'block',18);
   for(const s of signs)post(shift(p,s*13,0),36,1.3,wood,4);
   beam(shift(p,-16,0,32),shift(p,16,0,32),1.15,wood);
   beam(shift(p,16,0,32),shift(p,21,-9,37),1,iron);
   barrelPile([[13,137],[25,138],[68,163],[77,167]],6,16);
   stones(49,151,21,8,6,23,'ash');
   for(let i=0;i<9;i++)stones(117+i*6,169-i*3,3,2,2,3,'sand')
  }
  if(id===68){
   const p=at(115,100);
   together('poles',()=>{
    roof(shift(p,0,0,48),131,68,12.5,thatch,0,1,'blue');
    for(let i=0;i<4;i++){
     const w=i%2?62:125,q=wallPoint(p,i,i%2?62:31);
     const count=Math.round(w/4.6);
     for(let j=0;j<count;j++){
      const u=w*((j+.5)/count-.5);
      if(i===1&&Math.abs(u)<16)continue;
      const h=48+(i%2?14*(1-Math.abs(u)/31):0);
      beam(q(u,0),q(u,h),2.27,[0x524538,0x837364,0x635345,0x756553][j%4],7)
     }
     for(const z of [8,40])beam(q(-w/2,z,2),q(w/2,z,2),1.4,wood)
    }
    for(let j=0;j<26;j++)beam(shift(p,j*4-52,29,47),shift(p,j*4-52,60,42),1.95,oak,6);
    for(let j=0;j<20;j++)if(j<2||j>5)post(shift(p,j*5-49,58),43,2.35,j%2?0x605040:0x443932,7);
    for(const s of signs){
     for(let k=0;k<7;k++)post(shift(p,s*49,31+k*4.35),45-k*.6,2.34,k%2?0x6c5c4d:0x43382e,7);
     for(let j=0;j<3;j++)post(shift(p,-31+s*(5+j*3),58),38,1.68,j%2?'blue':0x375abc,6);
    }
    beam(shift(p,-50,59,39),shift(p,49,59,39),1.46,oak);
    beam(shift(p,62,0,19),shift(p,62,0,43),1.8,wood);
    box(shift(p,43,0,0),24,33,14,0x906a36);
    post(shift(p,45,-6,14),9,8,0xd29e43,9,2)
   });
   // Листья сушатся на решётке. У каждого листа есть черешок и две половины.
   together('leaves',()=>{
    const random=rng(68);
    for(let j=0;j<115;j++){
     const x=80*random()-46,y=24*random()+31,z=49-(y-31)*.16+random()*5;
     const a=random()*2*PI,l=4+random()*5;
     const q=(u,v,d)=>shift(p,x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a),z+d);
     const leaf=[q(-l,0,0),q(0,2.7,1),q(l*.65,0,3),q(0,-2.7,1)];
     solid(leaf,leaf.map(v=>shift(v,0,0,.53)),[0xad6312,0xe9ad1d,0x885215,0xc7850d,0xd6a039][j%5])
    }
   });
   const pivot=at(115,100);
   for(const v of new Set(F.flatMap(f=>f.p))){
    v[0]=pivot[0]+.94*(v[0]-pivot[0]);
    v[1]=pivot[1]+.966*(v[1]-pivot[1]);
    v[2]*=.951
   }
   barrelPile([[60,130],[66,132],[79,138]],5,8);
   stones(18,119,9,4,3,16,'sand');stones(181,123,14,5,4,18,'sand');
   post(at(126,145),12,4,'wood');
  }
  if(id===584){
   // Первые 25 тел и первый обмер отведены под навес. Сохраняем
   // номера отдельных камней в таблице обмеров исходного спрайта.
   component=25;
   partIndex++;
   extras.push(()=>together('mine',()=>{
    const q=(x,y,z=0)=>[64.45+x,13.85+y,z];
    const a=-41,b=-29.5,h=44;
    // Три бревенчатые стены и открытый передний пролёт.
    box(q(a/2-3.1,b/2),-a-6.2,-b,1.8,0x463423);
    box(q(a/2,b),-a,2,h,'wood');
    for(const x of [a,0]){
     box(q(x,b/2,2),2,-b,h-2,'wood');
     beam(q(x,b,1.25),q(x,0,1.25),1.25,wood);
     // Нижняя кромка фронтона входит в стену. Плечи входят в оба ската.
     const end=[q(x-1,b,h-1),q(x-1,0,h-1),q(x-1,0,46.5),
      q(x-1,-17,61.2),q(x-1,b,48.25)];
     solid(end,end.map(p=>shift(p,2,0)),'wood');
     for(const y of [b,-17,0])post(q(x,y),y===-17?60:h,1.35,wood,4);
     for(const z of [6,23,42])beam(q(x,b,z),q(x,0,z),1.14,z===23?'blue':wood);
     beam(q(x,0,h-8),q(x,-9,h),1.12,oak)
    }
    box(q(a/2,0,41),-a,1.9,5.6,wood);
    box(q(a/2,b,43),-a,1.6,5,wood);
    for(const x of [a,0])beam(q(x,0,30),q(x+(x?11:-11),0,h-2),1.22,wood);
    box(q(a+7,0),14,1.5,41,'plank');
    beam(q(a,1,24),q(a+14,1,24),1,'blue');
    const left=q(-45.45,-17,62.05),right=q(4,-17,62.05);
    slab(q(-51,3,44.8),q(4,3,44.8),right,left,1.55,'plank');
    slab(q(-46,-34,44.3),q(3,-34,44.3),right,left,1.55,'plank');
    beam(left,right,.72,oak,6);
    beam(q(3.3,-32,42),q(5,-36,.6),.66,wood,6);
    // Ящик с рудой и стойка для инструментов слева от входа.
    box(q(-37,2),9,7,15,'plank');
    box(q(-38,3,14),11,8,2,oak);
    for(const x of [-43,-39,-36])post(q(x,6,15),4,2.6,0x827463,6,2);
    beam(q(-42,4,1),q(-43,5,32),1.15,wood);
    beam(q(-47,5,31),q(-38,5,31),1.3,iron);
   }));
   for(const [x,y] of [[21,65],[43,85],[111,94]]){
    // После снятия прежней кучи под телегой сохраняем нумерацию и
    // раскладку камней на дальнем краю площадки.
    if(x===111){component+=15;for(let j=0;j<60;j++)rnd()}
    if(x===111)partIndex++;
    stones(x,y,x===43?9:15,x===43?4:7,8,15,'ash')
   }
   for(const [x,y] of [[28,79],[40,86],[56,87],[121,95],[46,90],[128,93],[35,73]])post(at(x,y),8,5,'ash',6,3);
   together('cart',()=>{
    // Ось колёс поперёк оглобель. Ширина кузова по днищу меньше
    // просвета между ободами. Координаты учитывают масштаб пикселя SLP.
    const q=(u,v,z=0)=>[-5.35+.764*(u+v),16.7+.7103*(v-u),z];
    const r=10,hub=11.218055;
    beam(q(0,-14,hub),q(0,14,hub),1.6,wood,8);
    for(const s of signs){
     const w=(a,d)=>q(cos(a)*d,s*12,hub+sin(a)*d);
     for(let j=0;j<16;j++){
      const a=PI*j/8;
      beam(w(a,r),w(a+PI/8,r),1.24,j%2?0x996136:0xbb8640,6);
      if(j%2===0)beam(w(0,0),w(a,r),.82,0xd09a52,6)
     }
     beam(q(0,s*10,hub),q(0,s*14.8,hub),2.53,oak,8);
     beam(q(-12,5*s,14),q(24,5*s,12),1.15,wood);
     post(q(9,s*5),13,1,wood,6);
     for(let j=0;j<3;j++){
      const u=10.4+j*1.15,v=6+j*.8,z=16+j*3.55;
      beam(q(-u,s*v,z),q(u,s*v,z),1.55,j===1?oak:wood);
      beam(q(s*u,-v,z),q(s*u,v,z),1.55,oak)
     }
     for(const t of signs)beam(q(s*10,t*5,14),q(s*13,t*7,24),.98,wood)
    }
    // Поперечины под кузовом оставляют обод и спицы видимыми.
    beam(q(-10,0,10),q(12,0,10),1.8,wood);
    // Руда за ближним колесом, закреплённая на заднем борту лопата.
    post(q(-12,-4,0),9,4,0x746859,6,3.7);
    beam(q(-18,-6,9),q(-7,-6,13),.82,wood,6);
    beam(q(-18,-6,9),q(-14,-6,10),2.32,iron,6);
    post(q(12,0,0),14,1.5,wood,7);
    beam(q(-13,-7,23),q(-4,-7,23),1.66,oak);
    for(const s of signs)beam(q(-13,6*s,12),q(12,6*s,12),1.65,oak);
    for(let j=-3;j<=3;j++)beam(q(j*3,-6,15),q(j*3,6,15),1.52,wood);
    const ore=rng(584);
    for(let j=-2;j<=2;j++)for(let k=-1;k<=1;k++){
     const base=q(j*4.5+ore()-.5,k*4.3+ore()-.5,17);
     const top=12.8-j*.83+1.6*ore();
     post(base,top-2,3.5,'ash',6,3.2);
     beam(shift(base,0,0,top-2),shift(base,ore()*2-1,ore()*2-1,top),3.2,'ash',6,1.9)
    }
   });
   together('barrow',()=>{
    for(const s of signs)beam(at(43,87+s*3,7),at(74,85+s*3,7),.82,wood);
    box(at(50,86,6),16,15,4,oak);
    post(at(48,86,10),3,5.6,0xa69c88,7,5);
    beam(at(42,89,4),at(47,91,4),4,wood,9)
   });
   // Ведро, опора рукоятки и кирка рядом с колесом.
   extras.push(()=>{
    cask(69,62,5.5,8);
    // Невысокий ящик за спицами ближнего колеса.
    box(at(73,65),5.2,4.8,6,wood);
    beam(at(39,55,10),at(56,55,9),1.6,oak);
    post(at(45,58),10,3,wood,6)
   });
   beam(at(59,87,2),at(79,86,3),.95,oak);
   beam(at(75,90,1.5),at(75,85,2),1.35,iron);
   cask(78,102,8,15)
  }
 }
 if(id===129||id===130){
  const late=id===130,tile=late?clay:slate,u=late?148:124,v=late?188:177;
  house(u,v,late?63:40,late?43:44,late?137:128,late?27:30,0,tile);
  house(u,late?180:179,94,83,51,24,1,tile,'block');
  for(const s of signs){
   const x=u+s*(late?57:51);
   house(x,late?173:166,42,51,46,20,1,tile,wood,0,true);
   if(late)barrelPile([[x-8,180],[x+4,181]],7,17);
   else partIndex+=2
  }
  if(!late){
   // Бочки стояли внутри цоколя. Выносим их к двум боковым стенам.
   for(const [x,y,r,h] of [[27,109,4.8,16],[37,109,5,14],[47,109,4.9,16],
     [118.7,28,4.8,15],[118.7,38,5,16],[118.7,48,4.8,15],[34,12,6,14]]){
    together('keg',()=>{
     post([x,y,0],h/2,r*.86,0x965022,10,r);
     post([x,y,h/2],h/2,r,0x965022,10,r*.86);
     for(const t of [.17,.77])post([x,y,h*t],1.45,r*.98,0x51321c,10)
    })
   }
   // Синий вымпел с белой диагональной полосой на каждой стороне.
   for(let i=0;i<4;i++){
    const center=i%2?[i===1?115.6:19.5,69,0]:[63,i===0?106:18.9,0];
    const q=wallPoint(center,i,2.2);
    together('pennant',()=>{
     beam(q(-9,42),q(9,42),1.1,oak);
     const border=[q(-7,41),q(7,41),q(7,23,.4),q(0,17,1),q(-7,23,.4)];
     const inset=wallPoint(center,i,1.5);
     solid([inset(-7,41),inset(7,41),inset(7,23,.4),inset(0,17,1),inset(-7,23,.4)],border,'flag');
     const band=[q(-6.8,28,1),q(6.8,40,1),q(6.8,34,1),q(-6.8,22,1)];
     solid(band,band.map(v=>shift(v,.4*sin(i*PI/2),.4*cos(i*PI/2))),0xe6efff)
    })
   }
   const leaves=rng(129);
   for(const [x,y,h] of [[103,106,23],[116,19,34],[17,55,26],[73,17,16]]){
    together('vine',()=>{
     for(let j=0;j<18;j++){
      const a=j*2.4,t=j/18,r=4-2*t;
      const p=[x+r*cos(a),y+r*sin(a),t*h];
      post(p,4+leaves()*4,2.4+leaves()*1.4,0x296224,6,1)
     }
    })
   }
   // Центральная опора под валом. Ригели и диагонали вокруг верхней рамы.
   together('frame',()=>{
    post([54.66,70.94,94],39,3.4,wood,8);
    beam([48,74,128],[79,42,128],2,wood);
    for(let i=0;i<4;i++){
     const q=wallPoint([65.65,56.45,0],i,i%2?20:23.2);
     const a=i%2?22:19;
     for(const z of [76,99,126])beam(q(-a,z),q(a,z),1.35,wood);
     beam(q(-a,95),q(a,95),1.15,'blue');
     for(const s of signs)beam(q(s*a,77),q(-s*a,98),.9,0x86755c)
    }
   })
  }
  // Ось перпендикулярна плоскости крыльев. Вынос измеряем после
  // подгонки всех навесов. Вал и ступица могут пересекаться друг с другом.
  const center=at(u,v),edge=Math.max(...F.flatMap(f=>f.p.map(p=>p[0]+p[1])));
  const depth=(edge-center[0]-center[1])/2+8;
  const hub=shift(center,depth-(late?12:10),depth+(late?12:10),late?125:130);
  const root=shift(hub,-depth,-depth);
  together('shaft',()=>beam(root,hub,3.5,wood,10));
  together('rotor',()=>{
   beam(shift(hub,-4,-4),shift(hub,5,5),6,bronze,12);
   for(let j=0;j<4;j++){
    const a=PI*j/2+(late?-.09:j%2?.164:.016),L=late?87:73;
    const q=(r,b,k=0)=>{
     const d=(r*cos(a)-b*sin(a))*.70710678;
     return shift(hub,d+k,-d+k,1.224745*(r*sin(a)+b*cos(a)))
    };
    const width=r=>late?6:2+r*.117;
    const panel=[q(10,-width(10)),q(L,-width(L)),q(L,width(L)),q(10,width(10))];
    const front=panel.map(p=>shift(p,.7,.7)),start=F.length;
    solid(panel,front,late?0x95643b:0xc3a483);
    if(!late){
     // Координаты парусины двигаются вместе с крылом при вращении.
     const cloth=[[135,105,0],[196,88,0],[196,117,0],[135,108,0]];
     const corners=[...panel,...front];
     for(const f of F.slice(start))f.textureUV=f.p.map(p=>cloth[corners.indexOf(p)%4])
    }
    beam(hub,q(L,0),1.3,wood);
    for(const s of signs)beam(q(10,s*width(10)),q(L+1,s*width(L)),.98,wood);
    for(let r=10;r<=L;r+=late?9:15)beam(q(r,-width(r),.8),q(r,width(r),.8),late?1:.57,wood);
    beam(q(L,-width(L)),q(L,width(L)),1.1,wood)
   }
  });
  F.find(f=>f.assembly.startsWith('rotor')).hub=hub
 }
 if([101,86,18,103,110,49].includes(id)){
  const [u,v,w,d,h,r,dir,tile]=({
   101:[118,137,68,118,72,21,1,slate],86:[145.2,156,70.75,134,90.6,24.2,1,clay],
   18:[194.6,146.1,161.3,64,81.2,18,0,clay],103:[194,148,119,59,57,20,0,slate],
   110:[133,146,61,111,89,19,1,'wood'],49:[143,133,80.3,102,88,22.4,1,clay]
  })[id];
  house(u,v,w,d,h,r,dir,tile,'wall',id===86||id===18||id===49?38:0);
  if(id===86||id===101){
   if(id===86){box(at(75,167),55,64,37,'plank');box(at(139,194),44,39,32,'block')}
   else box(at(166,170),40,43,12,'deck');
   house(id===86?198:192,id===86?180:164,63,110,54,14,1,id===86?tile:'plank',wood,0,true);
   for(let i=0;i<4;i++){
    const p=at((id===86?169.4:151)+i*29,(id===86?211.5:183)-14*i);
    box(shift(p,-8,0,12),26,10,14,'wood');
    for(const j of signs)for(const s of signs)box(shift(p,j*10-8,s*4),2,2,14,wood);
    post(shift(p,2,0,12),22,5,oak,6);
    beam(shift(p,0,0,30),shift(p,10,0,26),5,oak,7);
    for(const s of signs)post(shift(p,s*8,0),14,2,wood)
   }
   if(id===86){
    stairs(at(68,185),at(84,127,50),11,19);
    for(const k of [0,1,2])house(80+37*k,146-k*18.5,13.7,17,80,10,0,clay,'wall',61);
    box(at(136,198),47,47,15,'block');
   }
   else{
    box(at(74,127),13,13,100,'block');stones(284,125,19,6,10,18,bronze);
    stones(10,135,14,8,7,24,'sand');
    box(at(205,155),40,34,13,'wood');
    for(const s of signs)post(at(219+s*7,158),31,3.5,oak);
    box(at(167,103,70),23,18,18,'plank')
   }
  }else if(id===103||id===18){
   house(id===18?90:105,163,54,76,47,15,1,tile,'wood',0,true);
   const x=id===18?79:52,p=at(x,166);
   post(p,62,7,'block',10);post(shift(p,0,0,59),6,8,'stone');
   box(at(62,166),45,40,15,'deck');box(at(111,163),43,41,31,'plank');
   if(id===18){box(at(240,153),90,49,48,'block');box(at(193,145),41,49,55,'plank')}
   if(id===18){
    box(at(129,153),14,14,116,'block');
    box(at(129,153,113),17,17,5,'stone');
    box(at(258,170),39,38,14,'sand');
    box(at(65,188),47,19,7,'deck');
    box(at(209,179),18,18,31,'plank');
    together('smoke',()=>{
     let last;
     for(const [z,drift,r] of [[64,0,4],[74,1,6],[84,4,8],[96,8,10],[106,15,12],[115,22,12],[123,29,10],[131,37,8],[138,45,5],[143,48,1]]){
      const ring=Array.from({length:13},(_,j)=>{
       const a=j*2*PI/13,s=r*(1+.16*sin(7*j+z));
       return shift(p,drift*.58+s*cos(a),-drift*.42+s*sin(a),z)
      });
      if(last)solid(last,ring,z>110?0x847a70:0xab998a);
      last=ring
     }
    });
   }
   barrelPile([[17,173],[34,177],[88,191],[179,177],[210,189],[W-14,161]],7,16);
   for(const a of signs)post(shift(p,10*a,0),17,9,bronze,8);
   if(id===103){
    for(const s of signs)beam(at(137+s*5,199),at(145+s*5,176,54),.9,wood);
    box(at(119,150),14,14,96,'stone');
    box(at(119,150,93),16,16,5,'block');
    box(at(103,175),24,17,12,'deck');
    post(at(157,170),19,7,wood);
    box(at(202,189),18,15,14,'ivy');
    beam(at(264,160,10),at(280,163,13),5,'plank');
    beam(at(82,160,18),at(116,129,58),1.6,wood);
    house(98,152,34,50,49,15,1,slate,'wood');
    // Наклонный шлейф из трубы. Радиусы и смещение по высоте обмерены
    // отдельно от крыши. Дым остаётся отдельной частью модели галереи.
    together('smoke',()=>{
     let last;
     for(const [x,z,r] of [[52,62,5],[54,72,5],[57,82,6.4],[62,95,9],[70,104,12],[79,113,13.1],[85,122,14.4],[88,128,11],[93,134,9],[97,139,6],[102,144,3.5],[105,148,1.4]]){
      const center=at(x+1,165-(x-52)*.26,z);
      const section=Array.from({length:14},(_,i)=>{
       const a=i*PI/7,k=r*(1+.115*sin(i*5+z));
       return shift(center,k*cos(a),k*sin(a))
      });
      if(last)solid(last,section,z>120?0x807266:0x9a8d7d);
      last=section
     }
    });
    post(at(225,186),23,5,wood)
   }
   if(id===18)for(let j=0;j<3;j++)
    dormer(shift(at(194.6,146.1),40*j-40,0,77),2,33,14,23,11,8,clay,0xad8d6b);
  }else if(id===110){
   house(214,167,81,45,57,18,0,'wood','block');
   box(at(176,144),15,14,100,'block');
   for(const x of [63,134,220,288])barrelPile([[x,184],[x+13,175]],8,14);
   box(at(54,152),35,49,22,'plank');box(at(276,152),35,43,3,'deck');
   box(at(151,192),66,56,5,'deck');post(at(158,220),25,6,'stone')
  }else{
   house(269,150,55,84,55,17,1,clay,'block');
   // Станина, ось и колёса осадной мастерской.
   for(const s of signs){
    const q=at(177+32*s,205);
    beam(shift(q,-6,0,16),shift(q,5,0,16),13,wood,12);
    beam(shift(q,0,0,15),at(177,182,25),3.7,oak)
   }
   beam(at(137,213,14),at(203,180,14),4,wood);
   box(at(336,149),18,26,16,'wood');
   box(at(210,107,71),15,13,23,'blue');
   house(74,139,16,17,87,18,0,clay,'wall',64);
   house(159,104,18,18,82,14,0,clay,'wall',62);
   box(at(71,159),80,34,37,'plank');box(at(143,131),45,46,40,'block');
   house(68,155,70,32,39,13,0,'wood','wood',0,true);
   for(const s of signs){
    const p=at(173+44*s,215);
    beam(shift(p,-6,0,10),shift(p,6,0,10),12,wood,12);
    beam(p,at(179-s*22,214,17),3,oak)
   }
   box(at(181,219),31,31,5,'wood');
   barrelPile([[17,151],[125,183],[300,164],[325,155]],7,16)
  }
 }
 if([84,116,137].includes(id)){
  const old=id===84,late=id===137,tile=old?slate:clay;
  const x=late?190:old?138.3:112,y=late?197:old?177:160;
  house(x,y,late?102:72,late?148:old?124:144,late?116:old?114.6:83,late?31:old?29:20,1,tile,late?'stone':'wall',late?0:40);
  house(late?102:old?71.25:48,late?218:211,64,44,late?79:55,late?18:15,1,tile,late?'stone':'plank');
  const p=at(x+43,y+26);
  box(p,old?67:117,old?67:116,late?34:13,late?'stone':'deck');
  if(old){
   box(at(223,162),19,26,65,'plank');
   box(at(182,175),47,49,11,'wood');
   beam(at(270,163,29),at(215,119,102),1.6,wood);
   for(let j=0;j<=12;j++)post(at(271-4*j,163-3*j,15+5*j),13,1.3,wood);
   post(at(368,213),24,9,bronze);post(at(231,287),23,11,'wood');
   post(at(20,206),59,1.3,wood);beam(at(20,206,58),at(52,190,58),1.1,wood)
  }
  if(!late){
   post(at(x+81,y-46),117,3,'wood');
   if(!old){
    box(at(208,146),14,19,58,'plank');
    beam(at(194,111,110),at(194,111,97),4,'gold',10,6);
    beam(at(182,109,116),at(205,116,116),1.8,wood);
    for(const s of signs)beam(at(239+s*9,158,26),at(189+s*9,120,103),1.25,wood)
   }
   house(x+81,y-47,12,16,108,6,1,tile,wood,93,true);
   stairs(at(x+126,y-2,13),at(x+74,y-41,99),15,20,PI/2);
  }else{
   for(const dx of [-51,51]){
    const q=at(x+dx,y-dx/2);
    arch(shift(q,48,0,32),PI/2,19,46,'wood');
    arch(shift(q,49,0,93),PI/2,12,23,'glass')
   }
  }
  const a=old?170:late?205:155,b=old?300:late?341:265;
  if(id===116){
   box(at(231,161),23,28,14,'deck');
   box(at(96,245),17,18,16,'plank');
   for(let k=0;k<3;k++){
    const q=at(34+46*k,184-k*23,66);
    box(q,19,16,34,'wall');
    roof(shift(q,0,0,34),21,19,10,clay)
   }
  }
  if(late){
   // Врезанные в скат фронтоны выходят за линию карниза.
   together('market',()=>{
    for(const t of [-51,0,51]){
     const mid=t===0;
     dormer(shift(at(x,y),0,t,96),1,54,mid?46:24,37,mid?29:24,mid?21:13,clay,0xd2c3a7)
    }
    const portal=at(x,y);
    for(const t of [-51,0,51]){
     const q=wallPoint(shift(portal,0,t),1,56);
     const h=t===0?125:120,r=t===0?25:14,peak=t===0?21:13;
     for(const s of signs)beam(q(s*r,h),q(0,h+peak),1.65,'blue');
     if(!t)continue;
     beam(q(0,h+7,-2),q(0,h+7,1),7,0xd8cdb9,16);
     beam(q(0,h+7,1),q(0,h+7,1.5),5,0x28221a,16)
    }
    framed(portal,1,51,0,34,29,49,0xc5ad87);
    const door=wallPoint(portal,1,52.5);
    for(let j=-4;j<=4;j++){
     const u=j*3;
     beam(door(u,34),door(u,68+Math.sqrt(182-u*u)),1.5,j%2?0x885221:0xa76d34)
    }
    for(const z of [39,61])beam(door(-13,z,2),door(13,z,2),.86,iron);
    for(const s of signs)post(door(s*17,34),49,2,0xd1be9c,4);
    roof(door(0,82,-1),16,41,9,clay,0,1,0xb9a07a);
    const stand=(p,turn)=>{
     const q=(u,v,z)=>shift(p,u,v*turn,z);
     // Два прямых крыла сходятся на диагонали угла.
     for(const axis of [0,1]){
      const len=turn===1?(axis?43:72):(axis?56:78);
      const r=(u,v,z)=>axis?q(v,u,z):q(u,v,z);
      for(const s of signs){
       const low=11*s;
       slab(r(-len,low,48),r(low,low,48),r(0,0,56),r(-len,0,56),1.9,clay);
       for(let j=0;j<4;j++){
        const u=-len+(len-11)*j/3;
        post(r(u,low*.9,0),48,1.42,wood,6);
        beam(r(u,low*.9,39),r(u+6,low*.9,48),.91,oak)
       }
       beam(r(-len,low,47),r(low,low,47),1,wood)
      }
      beam(r(-len,0,56),r(0,0,56),1,oak);
      for(let j=0;j<Math.floor(len/13);j++){
       const u=-len+7+j*13;
       box(r(u,5,0),14,14,9,wood);
       post(r(u,6,0),13,6.6,oak,9);
       post(r(u,6,12),2.5,7,'blue',9);
       for(let k=0;k<6;k++)post(r(u+3*cos(k),6+3*sin(k),14),3.7,2.3,[0x83aa17,0xc73a11,0xffac23][j%3],6,1.2)
      }
     }
     post(q(10,10,0),48,1.75,wood)
    };
    assembly='stallLeft';
    stand(at(242,292),1);
    assembly='stallRight';
    stand(at(392,220),-1);
    assembly='bell';
    for(const s of signs)post(at(274+10*s,153+5*s,93),47,1.5,wood,4);
    beam(at(261,147,140),at(287,160,140),1.5,wood);
    post(at(274,153,122),14,5,bronze,10,2);
    post(at(274,153,121),2,6,bronze,10);
    beam(at(274,153,136),at(274,153,140),1.22,iron);
   })
  }else{
  house(a,late?270:267,90,47,late?56:34,15,0,tile,wood,0,true);
  house(b,late?227:217,49,78,late?58:36,14,1,tile,wood,0,true);
  for(const [u,v] of [[a+43,274],[b-(old?9:35),240],[b-5,232],[b+29,209],[b+51,202]]){
   post(at(u,v),34,15,'wood',6);
   post(at(u,v,34),old?17:21,old?19:23,tile,8,4)
  }
  for(let i=0;i<10;i++){
   cask(a-46+i*10,(late?275:268)+i*3.3,7,19);
   cask(b-30+i*9,(late?267:old?264:268)-i*4,old?7:8,18)
  }
  }
 }
 if(id===345){
  box(at(140,113),101,119,4,'deck');
  for(let i=0;i<11;i++){
   const x=92+i*9,y=85-i*4;
   box(at(x,y),9,9,12+i*2.5,'stone')
  }
  box(at(130,80),24,26,60,'block');
  house(207,109,87,29,64,18,0,'clay','block');
  house(217,145,48,39,41,8,1,'clay','block',0,true);
  // Груды обломков и осыпавшийся край стены.

  for(const [x,y,w,h] of [[78,119,66,13],[84,155,58,23],[160,164,55,28],[237,147,51,24],[73,89,42,13],[174,89,58,22]]){
   stones(x,y,w,h,10,53,'stone');stones(x,y,w,h,6,15,'ivy')
  }
  for(const [x,y,w,d] of [[80,174,24,9],[235,163,25,11],[126,184,14,7],[278,122,15,10]])stones(x,y,w,d,4,23,'sand');
  for(let i=0;i<6;i++){
   box(at(148-i*6,61+i*3),6.4,9,59-i*1.5,'stone')
  }
 }
 function dome(p,r,h,m,n=24){
  for(let i=0;i<9;i++){
   const a=i*PI/18,b=(i+1)*PI/18;
   post(shift(p,0,0,h*sin(a)),h*(sin(b)-sin(a)),r*cos(a),m,n,Math.max(.01,r*cos(b)))
  }
 }
 function arcade(p,r,z,n,w,h,trim){
  for(let j=0;j<n;j++){
   const t=j*2*PI/n,s=sin(t),c=cos(t);
   arch(shift(p,r*s,r*c,z),t,w,h,'glass',trim,2);
   const a=t+PI/n;
   post(shift(p,r*sin(a),r*cos(a),z-4),h+8,3,trim,6)
  }
 }
 if(id===690){
  const p=at(231,304);
  box(p,231,231,2,'sand');
  post(p,95,128,'block',8);
  post(shift(p,0,0,94),10,132,'line',8);
  post(shift(p,0,0,103),12,132,'ash',8,124);
  arcade(p,119,17,16,19,58,'gold');
  post(shift(p,0,0,115),50,59,'line',32);
  post(shift(p,0,0,161),5,62,'gold',32);
  dome(shift(p,0,0,166),58,97,0xd29635,32);
  for(let j=0;j<24;j++){
   const a=j*PI/12;
   post(shift(p,59*sin(a),59*cos(a),118),43,1.45,'gold',5)
  }
  post(shift(p,0,0,262),41,1.45,'gold');
  for(const s of signs){
   house(231+s*166,321,29,23,67,10,0,'slate','stone',0,true)
  }
  arch(at(231,387),PI/4,34,53,'wood','ash',4)
 }
 if(id===655){
  const p=at(361,554);
  box(p,206,208,12,'stone');
  box(at(353,561),211,200,6,'sand');
  for(const x of [170,214,260])stones(x,559+(x-165)*.5,26,11,10,17,'ivy');
  box(shift(p,0,0,10),178,168,113,'block');
  box(shift(p,0,0,122),147,156,42,'slate');
  post(shift(p,0,0,150),44,55,'block',16);
  dome(shift(p,0,0,194),56,71,'slate');
  for(const [x,y,peak] of [[198,559,66],[338,489,1],[399,639,161],[539,565,93]]){
   const a=at(x,y),h=y-peak;
   post(a,66,25,'stone',8,18);
   post(shift(a,0,0,62),h-130,13,'block',12,3.3);
   for(const k of [.43,.57,.72]){
    const r=k>.5?7.9:11.5,b=shift(a,0,0,k*h);post(b,11,r,'ash',12,r+1.2);post(shift(b,0,0,11),4,r+1.2,'dark',12)
   }
   post(shift(a,0,0,h-70),50,5,'slate',12,.9);post(shift(a,0,0,h-21),21,1,'gold')
  }
  for(let i=0;i<5;i++){
   const x=166+i*46,y=563+i*23;
   const q=at(x,y);
   box(q,46,46,82,'stone');arch(shift(q,0,23,0),0,25,53,'void');
   dome(shift(q,0,0,82),21,24,'slate',14)
  }
  for(const s of signs)for(const t of signs){
   const q=shift(p,s*49,t*43,154);
   post(q,69,11,'block',8);dome(shift(q,0,0,69),11,26,'slate',12)
  }
 }
 if(id===276||id===599){
  const grand=id===599,dx=grand?0:4,dy=grand?0:187;
  const baseP=at(grand?419:284,grand?406:577);
  const dim=grand?398:270;
  box(baseP,dim,dim,8,'deck');
  for(const s of signs){
   const z=grand?58:76;
   box(shift(baseP,s*dim/2,0),9,dim,z,'block');
   box(shift(baseP,0,s*dim/2),dim,9,z,'block');
   for(let j=-3;j<=3;j++){
    box(shift(baseP,j*dim/7,s*dim/2),9,14,z+3,'stone');
    box(shift(baseP,s*dim/2,j*dim/7),14,9,z+3,'stone')
   }
  }
  const nave=at(231+dx,378+dy);
  box(nave,137,192,198,'block');
  roof(shift(nave,0,0,198),149,196,57,'slate',1,1,'stone',4);
  for(const j of [-1,1])for(let k=-2;k<=2;k++){
   arch(shift(nave,j*69,k*38,48),j*PI/2,25,120,'glass','ash',3);
   box(shift(nave,j*70,k*38-17),9,9,201,'stone')
  }
  const apse=at(139+dx,425+dy);
  post(apse,181,59,'block',10);arcade(apse,57,51,10,22,117,'ash');
  post(shift(apse,0,0,181),70,63,'slate',10,5);
  post(shift(apse,0,0,250),41,10,'stone',8);
  post(shift(apse,0,0,291),18,9,'slate',8,0);
  const dp=at(grand?436:400,grand?408:552),dz=grand?227:169;
  post(dp,dz,57,'stone',8);arcade(dp,53,dz-78,8,20,57,'ash');
  post(shift(dp,0,0,dz-19),6,59,'blue',8);
  dome(shift(dp,0,0,dz),53,65,'slate');
  post(shift(dp,0,0,dz+65),35,9,'stone',8);
  dome(shift(dp,0,0,dz+100),10,14,'slate');
  const u=grand?590:190,v=grand?520:458,sp=at(u,v),shaft=v-196;
  box(sp,60,60,shaft,'block');
  for(let i=0;i<3;i++){
   const h=shaft-i*91;
   box(shift(sp,0,0,h-6),64,64,6,'ash');
   for(const s of signs)for(const a of [-17,0,17]){
    arch(shift(sp,a,s*30,h-83),s>0?0:PI,10,67);
    arch(shift(sp,s*30,a,h-83),s*PI/2,10,67)
   }
  }
  if(!grand){post(at(123,466),129,19,'block',8);post(at(123,466,129),80,19,'slate',8,1)}
  roof(shift(sp,0,0,shaft),51,51,180,'slate',0,0);
  post(shift(sp,0,0,v-18),18,1.4,'gold');
  for(const s of signs)for(const t of signs){
   const b=shift(sp,23*s,23*t,shaft-18);
   box(b,13,13,49,'stone');post(shift(b,0,0,48),76,10,'slate',8,.2)
  }
  if(grand){
   const b=at(522,531);post(b,174,22,'block',8);post(shift(b,0,0,174),104,24,'slate',8,.3)
  }
 }

 if(detailed){
  const moved=new Set();
  for(const f of F){
   f.unit=(id===584&&f.part?.startsWith('pile')?null:f.part)||f.assembly||'solid'+f.solid;
   if(f.assembly.startsWith('bird'))continue;
   if(id===45&&[19,20].includes(f.solid)||id===84&&[98,99].includes(f.solid))continue;
   if((id===141||id===142)&&[21,22,54,55,57,58].includes(f.solid))continue;
   if(id===562&&f.solid>=29&&f.solid<=35)continue;
   if(id===738&&f.solid>=27&&f.solid<=32)continue;
   if(id===446&&[67,68,69,70,71,197].includes(f.solid))continue;
   if(id===584&&(f.assembly||f.solid>96&&!f.part))continue;
   if(id>=712&&id<=719&&f.solid<=3)continue;
   const tr=parts.details?.[f.unit];
   if(!tr)continue;
   const [sx,sy,sz,dx,dy,dz]=tr;
   for(const v of f.p)if(!moved.has(v)){
    moved.add(v);v[0]=sx*v[0]+dx;v[1]=sy*v[1]+dy;v[2]=sz*v[2]+dz
   }
  }
 }
 // Соединения после обмера. Фиксируются на фактических отметках
 // верхних площадок, независимо от ширины остальных частей.
 if(detailed){
  const pieces=new Map();
  for(const f of F){
   if(!pieces.has(f.solid))pieces.set(f.solid,new Set());
   for(const p of f.p)pieces.get(f.solid).add(p)
  }
  function center(index){
   const ps=[...pieces.get(index)];
   return mul(ps.reduce(add),1/ps.length)
  }
  function foot(index,dz=0){
   const points=[...pieces.get(index)],z=Math.min(...points.map(p=>p[2]));
   const ends=points.filter(p=>p[2]<z+.65);
   return shift(mul(ends.reduce(add),1/ends.length),0,0,dz)
  }
  function rest(index){
   const points=[...pieces.get(index)],z=Math.min(...points.map(p=>p[2]));
   for(const p of points)p[2]-=z
  }
  const joinStart=F.length;
  if(id===141||id===142){
   for(const index of [109,112,115,118]){
    const a=center(index),b=foot(index+1,2);
    beam(a,b,id===141?1.85:2.45,id===141?wood:'stone')
   }
   // Верх стойки входит в нижнюю плоскость ската, не пробивая кровлю.
   const mid=id===141;
   for(const n of [14,17,20,40,42,44,46,53,56,59,79,81,83,85]){
    const height=n<50?49.5:mid?50.5:47.5;
    for(const p of pieces.get(n))if(p[2]>40)p[2]=height
   }
   // Площадка лестницы стыкует обе тетивы с полом.
   for(const n of [87,88]){
    const ps=[...pieces.get(n)].filter(v=>v[2]>45);
    const q=mul(ps.reduce(add),1/ps.length);
    box([q[0],q[1],47],7,7,5,wood)
   }
   if(mid){
    beam(foot(180,1),shift(foot(180),0,0,-31),1.65,wood);
    box([103,-4,39],5,4,12,wood);
    box([-17,135,43],21,9,6,wood);
    box([135,-16,45],9,21,5,wood);
    box([45,85,48],76,5,4,wood)
   }else{
    box([36,92,46],89,10,4,wood);
    beam(foot(112,6),[18,157,51],2.4,'stone')
   }
  }
  if(id===626){
   beam(shift(center(37),0,0,5),center(38),.55,wood);
   beam(at(2,62),at(13,64,14),1.4,bronze)
  }
  if(id===715)beam(shift(center(30),0,0,12),center(31),1.12,wood);
  if(id===45){
   const anchor=foot(99);
   beam(anchor,shift(anchor,0,0,-25),1.45,wood)
  }
  if(id===446)rest(197);
  if(id===562){
   for(const k of [1,2,3])rest(k);
   // Станина, ригель, серьга и блок на конце стрелы.
   box([21,21,16.5],12,8,3,'wood');
   beam([10,54,77],center(38),2,wood);
   beam([11,57,75],center(38),.75,iron);
   beam([11,57,23],center(49),.84,iron);
   beam([18,9,76],center(39),1.82,wood);
   beam([9,27,16],[9,27,25],1.85,wood);
   beam([9,27,16],[16,21,15],1.55,wood);
   beam([11,48,10],[11,48,3],1.2,wood);
   beam(foot(50,1),center(35),.7,wood);
   beam(center(59),center(58),.86,wood);
   // Подкладка штабеля и торцы распиленных досок.
   post(at(30,114),11,3.35,wood,8);
   beam(at(96,127,7),at(117,126,7),1.38,oak);
   post(at(117,125),7,2.2,wood);
   post(at(99,105),9,3.1,wood,8);
   const tarp=[spot(61,29,71),spot(77,19,76),spot(75,34,57)];
   solid(tarp,tarp.map(v=>shift(v,.7,.7)),'blue');
   beam(spot(63,39,58),spot(85,43,47),2.2,wood);
   beam(spot(92,44,45),spot(96,41,44),6.3,wood,10);
   beam(spot(97,47,43),spot(92,57,37),3.3,wood);
   beam(at(40,77,2),at(52,76,2),2,wood);
  }
  if(id===47||id===49){
   const flag=center(id===47?118:85);
   beam([flag[0],flag[1],0],shift(flag,0,0,12),1.32,wood)
  }
  for(let i=joinStart;i<F.length;i++)F[i].unit='connector'+F[i].solid;
  if(id===562&&parts.finish){
   const done=new Set();
   for(const f of F){
    if(f.solid===49||f.solid===73)continue;
    const tr=parts.finish[f.unit];
    if(!tr)continue;
    for(const v of f.p)if(!done.has(v)){
     done.add(v);
     for(let j=0;j<3;j++)v[j]=v[j]*tr[j]+tr[j+3]
    }
   }
  }
 }
 for(const build of extras)build();
 // Общие привязки независимых узлов к пикселям эскиза.
 const adjustment={
  715:{tent:[1.16106,.87851,1.01039,-.418,2.874]},
  68:{mill:[.9923,1.0052,1,.706,-2.903],barrel0:[1.136,1.128,1,-8.638,-6.464],barrel1:[1.092,.98,1,4.939,5.725],barrel2:[.916,.816,.88,1.502,16.706],pile3:[1.192,1.192,1.2,-1.992,-24.097],pile4:[.956,1.184,1.12,10.04,-3.916]},
  129:{house0:[1,1.0232,1,0,-1.31],house1:[1,1.018,.9536,0,-1.128],awning2:[1,1,1.01,.32,.32],awning5:[1.08,1,1.0026,-2.314,1.92],rotor:[1.0072,.96,1.0208,-3.657,4.32]},
  137:{hall:[1.0026,1.0568,1.0026,.077,-2.882],annex:[.99484,1.01032,.83,.212,-1.387],stallLeft:[1.1187,1.0077,1.129,-16.65,.72],stallRight:[1.0774,1.0413,1.129,-10.469,-4.96]},
  584:{barrow:[.977,1.036,1.01,6.582,-.184]}
 }[id];
 if(adjustment){
  const group=f=>{
   if(id===715)return f.solid<=3||f.assembly.startsWith('binding')?'tent':'frame';
   if(id===68)return f.part||'mill';
   if(id===129)return /^(rotor|shaft)/.test(f.assembly)?'rotor':f.part;
   if(id===137)return f.assembly.startsWith('stall')?f.assembly:(f.part==='house1'?'annex':'hall');
   if(id===584)return f.part||f.assembly.replace(/[0-9]+$/,'')
  };
  const moved=new Set();
  for(const f of F){
   const tr=adjustment[group(f)];
   if(!tr)continue;
   for(const p of f.hub?[...f.p,f.hub]:f.p)if(!moved.has(p)){
    moved.add(p);
    p[0]=p[0]*tr[0]+tr[3];p[1]=p[1]*tr[1]+tr[4];p[2]*=tr[2]
   }
  }
 }
 return F.length?F:null
}
