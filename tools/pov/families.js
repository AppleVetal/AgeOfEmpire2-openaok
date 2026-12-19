// Привязка общей геометрии к конкретному SLP. Смещения сохраняются в пространстве здания.
function family(o,src,maps,fit){
 const W=o.w,H=o.h,OX=W/2,OY=H/2;
 /* PROJECT */
 const finish=mesh=>{
  dressRoof(mesh,o.id,maps,roofPatch,coverSlope);
  if(o.name.startsWith('BG')){
   // Две полосы мощения с целого пролёта. На разрушенных мостах
   // используем те же камни, не затрагивая проёмы и остатки парапета.
   const paving=[roofPatch(maps[605],[84,55,43,-21,51,26]),
    roofPatch(maps[606],[120,91,49,-24,31,15])];
   const flip=o.name[2]==='B';
   for(const face of mesh.faces){
    if(face.m.id!==605||Math.abs(face.n[2])<.99)continue;
    face.replaceProjection=true;
    face.cover=(x,y)=>{
     const {key,along,joint,gain}=bond(flip?y:x,flip?x:y,4.8,o.id);
     const patch=paving[key&1];
     const c=patch(((key>>>4)%5+along)/5,((key>>>10)%8+joint)/8);
     return shadePiece(c,gain)
    }
   }
  }
  dressSides(mesh,o,bond);
  const id=o.id;
  // Вырезаем посторонние объекты до переноса цвета на задний план.
  if(id===209||id===210){
   const x=id===209?290:285,y=id===209?104:125;
   mesh.mask=(u,v)=>v>=y-3&&v<y+84&&Math.abs(u-x-4)<(v<y+13?13:v<y+52?30:18)
  }
  if(id===18||id===103){
   mesh.mask=(u,v)=>id===18?v<105&&Math.abs(u-76-Math.max(0,90-v)*.54)<Math.min(28,10+(105-v)*.27):
    v<108&&Math.abs(u-52-Math.max(0,95-v)*.52)<23;
  }
  for(const f of mesh.faces){
   if([68,70,129,130,137,234,235,236,684].includes(id)||id>=712&&id<=719||
    /^(scholar|smoke|gallery|extension|cart)/.test(f.assembly)||id===463&&f.part==='house0'||
    [71,141,142].includes(id)&&f.solid===1)f.replaceProjection=true;
   // Оставляем живую зелень, камни и ткани вне перестроенных узлов.
   if((id===234||id===235||id===236||id===684)&&
    (f.m===base.ivy||f.part||f.solid===1||f.m===base.line))f.replaceProjection=false;
   if([68,70].includes(id)&&(f.part||f.m===base.sand))f.replaceProjection=false;
   if(id===463&&f.part==='house0'&&f.n[0]>.8&&!f.cover)f.replaceProjection=false;
   if(id===137&&f.part==='house1'&&!f.cover)f.replaceProjection=false;
   if(id===137&&f.m===base.wall&&f.assembly?.startsWith('market'))f.cover=()=>0x998669;
   if(f.assembly?.startsWith('scholar'))f.light=clamp(.98+.21*f.n[0]-.17*f.n[1]+.16*f.n[2],.76,1.22);
   if([68,70].includes(id)&&/^(poles|logs)/.test(f.assembly)&&typeof f.m==='number'&&f.m!==base.blue){
    const angle=f.solid*4.19;
    f.cover=(x,y,z)=>shadePiece(f.m,.95+.125*sin(angle+x*5+y*3+.25*sin(z*.42))+.055*sin(z*2+x*13+y*17))
   }
   if([68,70].includes(id)&&f.m===base.wall)f.cover=()=>0x645442;
   if(!f.cover&&[129,130,137,234,235,236,584].includes(id)&&f.m===base.wall&&f.assembly)
    f.cover=()=>id===584?0x694c30:id===137?0xc7b998:0x9c8a73;
   if(id>=712&&id<=719&&f.solid===1&&Math.abs(f.n[2])<.5){
    f.cover=(x,y,z)=>{
     const a=Math.atan2(y,x),warp=sin(42*a+.11*sin(z*.7)),weft=cos(z*2.5+.3*sin(31*a));
     const c=id===719?0xe2be8e:id>=716?0xbf904a:id===712?0x695540:0x978567;
     return shadePiece(c,.97+.15*warp+.11*weft+.12*sin(a*164+z*.12))
    }
   }
   if(id>=712&&id<=719&&f.m===base.line){
    f.cover=(x,y,z)=>shadePiece(0x2849b3,.9+.16*sin(Math.atan2(y,x)*39))
   }
  }
  if(id===129)dressMill(mesh,maps[129],roofPatch,shadePiece,pieceSeed);
  return mesh
 };
 const manual=sculpt(o,src,fit?.[6]);
 if(manual){
  if(fit?.length>=6){
   const [sx,sy,sz,x0,y0,z0]=fit;
   for(const p of new Set(manual.flatMap(f=>f.p))){
    p[0]=p[0]*sx+x0;p[1]=p[1]*sy+y0;p[2]*=sz+z0
   }
   for(const f of manual)f.n=norm(cross(sub(f.p[3],f.p[0]),sub(f.p[1],f.p[0])))
  }
  const rotor=manual.find(f=>f.hub);
  if(rotor){
   const [sx,sy,sz,x0,y0,z0]=fit;
   const [x,y,z]=rotor.hub;
   rotor.hub=[x*sx+x0,y*sy+y0,z*(sz+z0)]
  }
  const get=()=>finish(prepareModel(manual,src,{},(m,x,y,z,n)=>{
   const u=Math.abs(n[0])>.65?y:x,v=Math.abs(n[2])>.75?y:-z;
   return pigment(m,u/(52*m.w||1),v/(52*m.h||1),maps)
  }));
  // В кузнице шлейф привязан к трубе. Для обхода подмешиваем фон
  // и кровлю за дымом. Исходный ракурс и режим формы используют полную сетку.
  let clear;
  function drawForge(mesh,w,h,opts={}){
   const rgba=drawModel(mesh,w,h,opts);
   if(opts.exact||opts.clay)return rgba;
   clear??=finish(prepareModel(manual.filter(f=>!f.assembly.startsWith('smoke')).map(f=>({...f})),src,{},mesh.material));
   // Единые габариты нужны для совпадения проекций двух проходов.
   const background=drawModel(clear,w,h,{...opts,bounds:mesh.faces});
   for(let i=0;i<rgba.length;i+=4){
    if(rgba[i]===background[i]&&rgba[i+1]===background[i+1]&&rgba[i+2]===background[i+2]&&rgba[i+3]===background[i+3])continue;
    const a=.45+.12*Math.sin(i*1.409),b=background[i+3]/255*(1-a);
    for(let k=0;k<3;k++)rgba[i+k]=((rgba[i+k]*.58+58)*a+background[i+k]*b)/(a+b);
    rgba[i+3]=255*(a+b)
   }
   return rgba
  }
  function drawMill(mesh,w,h,opts={}){
   if(!opts.phase||opts.exact)return drawModel(mesh,w,h,opts);
   const [cx,cy,cz]=rotor.hub;
   const a=opts.phase,s=sin(a),c=cos(a),k=Math.sqrt(1.5);
   const points=new Map();
   function rotate(p){
    if(!points.has(p)){
     const [x,y,z]=sub(p,rotor.hub),u=(x-y)/S,v=z/k,t=(x+y)*.5;
     const r=(c*u-s*v)/S;
     points.set(p,[cx+t+r,cy+t-r,cz+k*(s*u+c*v)])
    }
    return points.get(p)
   }
   const faces=mesh.faces.map(f=>f.assembly.startsWith('rotor')?{...f,p:f.p.map(rotate)}:f);
   return drawModel({...mesh,faces},w,h,{...opts,frame:mesh.faces})
  }
  return {fit:fit?.length>=6?fit:[1,1,1,0,0,0],get,draw:rotor?drawMill:[18,103].includes(o.id)?drawForge:drawModel}
 }
 const original=geometry(o,1);
 const points=[...new Set(original.flatMap(f=>f.p))];
 const ext=a=>[Math.min(...a),Math.max(...a)];
 const [lo,hi]=ext(points.map(([x,y])=>x-y));
 const scale=W/(hi-lo);
 const [bottom,top]=ext(points.map(p=>p[2]));
 const depth=ext(points.map(([x,y])=>(x+y)*.5*scale));
 const zscale=Math.max(.24*scale,(H-.79*(depth[1]-depth[0]))/(top-bottom||1));
 function transform([sx,sy,sz,u,v]){
  const a=points.map(([x,y,z])=>[x*sx*scale,y*sy*scale,z*sz*zscale]);
  const [l,r]=ext(a.map(([x,y])=>x-y)),[t,b]=ext(a.map(([x,y,z])=>(x+y)/2-z));
  const dx=u*W-(l+r)/2,dy=v*H-(t+b)/2;
  return new Map(points.map((p,i)=>[p,[a[i][0]+dy+dx/2,a[i][1]+dy-dx/2,a[i][2]]]))
 }
 if(!fit){
  const k=72/Math.max(W,H),w=Math.ceil(W*k),h=Math.ceil(H*k);
  const mask=new Uint8Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const p=4*(Math.floor(j/k)*W+Math.floor(i/k));
   mask[j*w+i]=src[p+3]&&src[p]+src[p+1]+src[p+2]>18?1:0
  }
  const count=mask.reduce((a,b)=>a+b);
  let best=-1;
  fit=[1,1,1,0,0];
  function test(params){
   const map=transform(params),data=new Uint8Array(w*h);
   for(const [p,q] of map){const [x,y,z]=sourcePoint(q);map.set(p,[x*k,y*k,z])}
   let extra=0,both=0;
   function hit(i){if(!data[i]){data[i]=1;if(mask[i])both++;else extra++}}
   for(const f of original)scanTri(...f.p.map(p=>map.get(p)),w,h,hit);
   let penalty=0;
   for(const p of map.values())if(p[0]<-1||p[0]>w+1||p[1]<-1||p[1]>h+1)penalty++;
   const score=both/(count+extra)-penalty/map.size*.6;
   if(score>best){best=score;fit=params}
  }
  test(fit);
  for(const step of [.12,.075,.04,.02])for(const i of [3,4,2,0,1,4]){
   const before=fit;
   for(const s of [-1,1]){
    const params=before.slice();params[i]+=s*step*(i>2?.53:1);
    test(params)
   }
  }
 }
 const coords=transform(fit);
 const faces=original.map(f=>{
  const [a,b,c]=f.p.map(p=>coords.get(p));
  let n=norm(cross(sub(c,a),sub(b,a)));if(n[2]<0)n=mul(n,-1);
  return {p:[a,b,c,c],n,m:f.m}
 });
 function get(){
  const mesh=prepareModel(faces,src,{},(m,x,y,z,n)=>{
   const u=Math.abs(n[0])>.65?y:x,v=n[2]>.7?y:-z;
   const unit=scale<5?scale*52:scale;
   return pigment(m,u/(unit*m.w||1),v/(unit*m.h||1),maps)
  });
  return finish(mesh)
 }
 return {fit,get,draw:drawModel}
}

// Ручные обмеры поверхностей SLP на сетке 260 × 200.
// Полоса = [левый верхний X, Y, ширина, перепад по Y, высота].
// Два конца полосы лежат на одном ряду кладки или одной балке.
// Порядок для зданий: стена, древесина, цоколь, проём. Отсутствующие
// материалы используют ближайшую по назначению полосу того же спрайта.
const facadeBands={
 // Стрельбища, казармы, мастерская, конюшни.
 10:[[211,117,31,-17,14],[63,95,20,9,6],[233,140,10,-6,10],[225,111,7,-4,9]],
 12:[[169,151,32,-16,17],[67,65,23,12,6],[187,143,28,-14,23]],
 20:[[202,94,37,-21,17],[136,140,32,-17,10],[88,93,12,-5,10],[119,70,10,5,9]],
 49:[[178,123,48,-13,10],[55,68,27,14,5],[177,139,23,-7,8],[116,71,9,-4,9]],
 86:[[110,103,35,-17,12],[102,141,5,0,26],[109,110,28,-14,6],[126,100,9,-5,7]],
 87:[[139,158,28,-13,9],[58,88,23,12,6],[112,40,18,0,9]],
 101:[[32,111,40,22,19],[91,117,28,14,7],[76,139,5,1,24],[42,123,8,4,16]],
 498:[[111,73,37,19,14],[123,132,35,-17,9],[130,166,31,-15,10],[125,78,12,5,11]],
 // Хозяйство. Для мельниц выбираем участки вне лопастей.
 18:[[204,116,24,-16,15],[89,159,9,-5,19],[86,80,9,-4,23],[223,96,7,-4,8]],
 50:[[64,93,72,-37,36]],
 68:[[86,126,34,16,29],[93,130,27,14,23],[45,133,21,11,20],[124,151,9,4,14]],
 84:[[42,111,28,-14,26],[41,138,32,-14,5],[23,145,27,12,6],[54,109,8,-5,17]],
 103:[[91,145,16,-7,20],[117,158,31,-15,5],[42,129,12,-5,16],[92,150,8,-4,13]],
 110:[[103,96,27,-14,11],[34,88,28,15,7],[170,127,23,-12,13],[166,55,9,-5,12]],
 116:[[58,99,42,-20,12],[59,115,46,-21,5],[8,124,35,16,9],[77,96,8,-3,7]],
 129:[[162,166,25,-11,11],[102,65,26,13,6],[183,162,12,-6,10],[121,66,9,4,11]],
 130:[[146,76,21,9,9],[157,154,25,-13,8],[166,182,26,-14,6],[160,148,10,-5,10]],
 137:[[103,96,22,-15,37],[127,146,44,15,8],[72,113,22,-13,10],[114,81,5,-3,16]],
 562:[[169,122,26,24,11],[173,110,40,35,7],[28,125,49,25,9]],
 584:[[202,90,39,-20,14],[211,78,25,-12,20],[144,157,33,14,12],[208,95,6,-3,13]],
 // Причалы, помосты, снасти.
 45:[[179,104,38,-12,17],[81,133,52,14,9],[69,142,9,5,9],[125,106,13,6,13]],
 47:[[107,132,24,11,15],[146,159,31,-10,6],[144,152,32,-11,7],[151,135,10,-5,8]],
 133:[[126,117,22,-9,13],[29,126,58,15,7],[105,137,23,-10,10],[82,110,12,-4,12]],
 199:[[116,103,41,-31,36],[133,77,25,30,10]],
 446:[[131,88,29,-17,13],[94,73,32,19,10],[112,105,26,-14,8],[138,88,8,-5,9]],
 // Каменные устои. Вторая полоса идёт вдоль верхней грани парапета.
 605:[[158,162,27,-15,15],[151,143,57,-31,6]],
 606:[[182,148,21,-11,16],[143,146,72,-39,6]],
 607:[[198,162,30,-19,14],[156,175,64,-40,6]],
 608:[[62,149,30,17,16],[9,78,71,39,6]],
 609:[[44,138,24,14,19],[16,81,72,40,6]],
 610:[[42,147,43,25,14],[8,104,71,43,6]],
 738:[[230,111,18,-12,25],[198,109,42,-23,6]],
 739:[[193,139,20,-11,15],[161,137,50,-26,6]],
 740:[[190,139,22,-12,18],[158,140,72,-39,6]],
 741:[[12,96,19,9,9],[68,132,26,15,6]],
 742:[[46,135,20,12,16],[12,91,55,31,6]],
 743:[[46,132,23,13,16],[14,95,56,31,6]],
 // Ворота и стены. Для обеих ориентаций отдельно выделены простенки,
 // аркада и светлая кромка камня, исключены решётки и сквозные отверстия.
 63:[[62,160,14,-7,24],[58,147,41,-21,10],[60,183,37,-19,4]],
 64:[[61,147,12,-6,29],[58,139,34,-17,6],[59,179,37,-19,5]],
 67:[[210,107,15,-8,24],[205,93,41,-21,11],[206,133,40,-20,4]],
 72:[[132,65,16,-12,58],[177,45,15,9,63],[135,32,12,10,12]],
 78:[[214,86,12,-7,32],[206,78,38,-19,7],[212,120,31,-15,4]],
 85:[[210,163,13,-7,23],[205,147,42,-21,11],[205,184,40,-20,5]],
 88:[[216,147,10,-5,30],[208,139,36,-19,6],[208,179,37,-18,4]],
 90:[[62,105,13,-6,24],[57,93,42,-21,10],[56,133,41,-20,4]],
 91:[[60,86,12,-7,33],[55,78,37,-18,7],[57,121,35,-18,4]],
 117:[[110,124,27,-9,29],[101,86,88,-28,12],[106,167,93,-30,6]],
 155:[[139,148,32,-11,17],[137,105,97,-34,14],[144,169,28,-10,5]],
 208:[[154,132,48,-10,15],[78,112,69,-14,9],[72,176,103,-20,9]],
 234:[[174,137,31,-9,30],[59,78,40,9,11],[172,115,35,-9,5],[168,122,14,-4,10]],
 235:[[158,119,38,-10,34],[76,81,31,2,12],[163,108,37,-8,5],[77,78,21,2,14]],
 236:[[158,121,37,-11,31],[73,84,34,2,9],[164,108,36,-9,5],[172,81,20,-4,12]],
 598:[[33,63,70,15,10],[133,148,9,1,34],[30,39,56,11,3]],
 659:[[40,119,12,-14,43],[36,106,25,-26,10],[38,172,23,-24,5]],
 660:[[231,153,9,-11,23],[223,140,27,-30,12],[224,183,25,-28,6]],
 661:[[231,117,11,-12,44],[225,106,26,-27,10],[227,172,21,-23,6]],
 662:[[40,153,9,-10,22],[35,140,26,-29,12],[37,183,24,-26,6]],
 667:[[158,152,17,-2,31],[149,148,90,-10,5],[157,185,77,-9,3]],
 668:[[155,171,19,-3,16],[143,159,100,-11,7],[150,188,83,-10,3]],
 669:[[157,62,19,-3,28],[149,56,90,-11,5],[154,92,78,-9,3]],
 670:[[156,78,18,-2,14],[144,66,100,-10,6],[152,94,79,-8,3]],
 684:[[116,101,32,1,49],[117,64,51,0,7],[121,87,32,0,6],[74,94,11,2,16]],
 // Городские дома, центры, университеты.
 70:[[111,109,35,-16,28],[115,105,22,-10,33],[110,152,31,-13,5],[215,111,15,-6,21]],
 71:[[137,78,38,-24,17],[88,75,39,28,6],[131,105,27,-15,5]],
 141:[[136,92,40,-30,13],[84,74,32,22,5],[142,101,32,-24,5]],
 142:[[134,99,27,-15,18],[166,69,20,-11,5],[132,105,5,-3,21],[140,104,7,-4,15]],
 209:[[106,124,30,-18,14],[106,145,27,-16,5],[64,157,13,6,12],[119,120,6,-3,13]],
 210:[[111,120,24,-14,14],[117,141,25,-13,5],[213,122,13,7,11],[123,104,7,-4,15]],
 463:[[111,164,21,-10,8],[53,136,31,15,5],[205,159,21,2,9],[65,132,10,6,10]],
 // Памятники, руины, пирамиды и плита Church 4.
 276:[[169,165,31,0,10],[92,64,6,-2,20],[174,159,21,0,5],[83,140,8,-2,18]],
 345:[[116,76,18,9,18],[149,64,39,20,6],[48,101,35,17,17],[168,112,12,-5,12]],
 445:[[143,179,91,-59,11],[144,165,89,-57,10]],
 599:[[116,125,31,6,9],[82,92,7,-4,24],[119,108,25,6,6],[59,102,7,-2,18]],
 655:[[98,136,24,10,12],[84,99,8,0,24],[161,133,22,-6,9],[151,115,8,0,10]],
 689:[[139,68,48,0,79],[82,82,43,0,49]],
 690:[[170,147,37,-16,20],[104,87,48,0,7],[168,173,33,-16,6],[173,151,8,-4,11]],
 696:[[136,79,64,0,67],[64,92,56,0,52]],
 // Шатры и юрты: боковое полотно, обвязка, синяя тесьма.
 624:[[82,137,39,3,39],[73,113,52,14,5],[86,124,42,8,5]],
 625:[[123,90,36,-1,65],[111,72,51,2,6],[119,72,54,0,5]],
 626:[[89,105,52,1,44],[92,79,54,0,6],[85,73,52,1,5]],
 712:[[58,113,22,7,12],[137,150,47,-4,5],[63,129,31,11,6]],
 713:[[144,121,44,0,19],[28,134,35,0,9],[140,146,52,-2,5]],
 714:[[102,115,28,1,17],[156,171,50,-29,7],[106,141,38,-2,5]],
 715:[[108,128,43,0,20],[113,168,32,-2,9],[104,151,43,0,6]],
 716:[[113,124,44,-1,24],[131,122,39,-4,5],[111,147,43,-1,5]],
 717:[[77,111,58,2,29],[122,131,45,-1,5],[104,147,42,1,5]],
 718:[[108,124,46,-1,30],[169,169,26,-7,8],[117,160,36,-1,5]],
 719:[[61,121,47,10,19],[117,68,49,0,8],[77,142,33,6,5]]
};

// Снимаем наклон изометрии один раз. Прозрачные края заполняем
// древесиной, камнем или тканью из той же полосы.
function readBand(o,src,[x,y,w,dy,h]){
 const width=Math.max(2,Math.round(w*o.w/260)),height=Math.max(2,Math.round(h*o.h/200));
 const pixels=new Int32Array(width*height).fill(-1);
 let total=0,count=0;
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const u=(i+.5)/width,px=Math.floor((x+w*u)*o.w/260);
  const py=Math.floor((y+dy*u+h*(j+.5)/height)*o.h/200);
  const p=4*(py*o.w+px);
  if(!src[p+3])continue;
  pixels[j*width+i]=src[p]<<16|src[p+1]<<8|src[p+2];
  total+=(src[p]+2*src[p+1]+src[p+2])/4;count++
 }
 if(!count)throw Error('Пустой участок текстуры № '+o.id+' ('+x+', '+y+')');
 const first=pixels.find(v=>v!==-1);
 for(let k=0;k<pixels.length;k++)if(pixels[k]===-1)
  pixels[k]=k>=width?pixels[k-width]:k?pixels[k-1]:first;
 return {width,height,mean:total/count,at(u,v){
  const i=Math.round(repeat(u)*(width-1)),j=Math.round(repeat(v)*(height-1));
  return pixels[j*width+i]
 }}
}
// Первый образец идёт вдоль конька, второй взят на противоположном краю
// видимого ската. Размеры элемента заданы в координатах модели.
function dressRoof(mesh,id,maps,roofPatch,coverSlope){
 const sheets={
  tile:[464,[7,4.25,.94],[51,64,64,-32,18,26],[79,54,53,-26,19,28]],
  mill:[129,[4.8,4.1,1.21],[116,39,21,-22,25,19],[153,145,35,-36,20,13]],
  shingle:[79,[5.6,6.8,1.03],[63,13,37,28,-2,14],[14,43,33,-26,-1,19]],
  shake:[110,[5.8,4.3,1],[83,67,72,-34,19,23],[110,54,45,-22,18,20]],
  tent:[624,[13,24,1,.1],[46,76,37,3,-3,10],[84,70,22,-3,2,12]],
  thatch:[712,[2.4,10,1.04,.44],[62,43,42,-8,-14,34],[99,20,22,9,14,25]],
  hide:[109,[14,22,1,.28],[121,35,58,-28,19,14],[51,126,50,-24,16,16]],
  felt:[717,[11,19,1.08,.22],[25,29,26,-7,-6,10],[53,19,13,3,11,10]],
  plaster:[719,[13,13,1,.2],[17,55,26,9,-2,10],[102,54,16,-7,4,9]],
  canvas:[584,[14,23,1,.17],[103,11,28,16,-12,12],[110,14,28,16,-8,14]],
  dark:[id,[5,5.6,1.26],...(id===276?[[174,359,77,-39,33,65],[217,347,52,-26,30,63]]:
   [[155,176,80,-39,28,65],[227,148,69,-35,28,56]])],
  zinc:[655,[9,6,.92,.38],[368,324,40,0,-12,37],[363,356,60,0,-7,19]],
  gold:[690,[9.4,8.9,.91,.43],[187,99,64,0,-4,38],[229,82,40,0,13,45]]
 };
 const cache=new Map();
 for(const face of mesh.faces){
  const {m,n,assembly}=face;
  const slope=Math.abs(n[2]);
  if(slope<.012||slope>.99999)continue;
  let kind;
  if(m===base.clay)kind='tile';
  else if(m===base.slate)kind=id===129?'mill':id===276||id===599?'dark':id===655?'zinc':'shingle';
  else if(m===base.straw)kind=id>=712?'thatch':'hide';
  else if(m===0xd29635&&id===690)kind='gold';
  else if(m===0xe3e5ea&&slope>.5)kind='tent';
  else if(m===0xae7839&&slope>.5)kind='felt';
  else if(id===719&&m===base.sand)kind='plaster';
  else if((assembly?.startsWith('roof')||assembly?.startsWith('mine'))&&(m===base.wood||m===base.plank))
   kind=id===110?'shake':id===584?'canvas':'shingle';
  else continue;
  const [source,style,...rects]=sheets[kind];
  if(!cache.has(kind))cache.set(kind,rects.map(rect=>roofPatch(maps[source],rect)));
  coverSlope(face,cache.get(kind),style,id);
 }
}
// Образцы из MILL2. Рисунок досок и черепицы продолжается на тыльной стороне.
function dressMill(mesh,image,roofPatch,shade,seed){
 const plank=roofPatch(image,[27,132,10,-5,0,34]);
 const stave=roofPatch(image,[44,157,9,-4,0,9]);
 const ivy=roofPatch(image,[211,146,6,-3,0,19]);
 const wrap=x=>x-Math.floor(x);
 for(const f of mesh.faces){
  const {assembly,m,n,p}=f;
  const u=Math.abs(n[0])>.68?(_x,y)=>y:x=>x;
  if(assembly.startsWith('rotor')){
   if(f.textureUV){f.replaceProjection=false;f.light=1.04}
   else f.cover=()=>m===0xa27638?0x79502a:0x534438;
   continue
  }
  if(f.cover&&m===base.slate){
   const tile=f.cover;
   f.cover=(x,y,z)=>shade(tile(x,y,z),.98+.21*sin(x*4.2+y*3.7+sin(z*.38)));
   continue
  }
  if(assembly.startsWith('pennant')||assembly.startsWith('frame')){
   f.light=1.1;continue
  }
  if(assembly.startsWith('vine')){
   f.cover=(x,y,z)=>shade(ivy(wrap((x+y)*.28),wrap(-z*.2)),1.17+.24*cos(x*7+y*4+z*3));
   continue
  }
  if(assembly.startsWith('keg')){
   if(m===0x965022){
    f.light=1.17+.15*n[0];
    f.cover=(x,y,z)=>shade(stave(wrap((x-y)*.26),wrap(z*.11)),1.07+.19*sin((x+y)*2.8))
   }
   continue
  }
  if(m===base.wall||m===base.block||m===base.stone){
   const gable=assembly.startsWith('roof');
   const tower=f.part==='house0';
   const along=p.map(([x,y])=>u(x,y));
   const mid=(Math.min(...along)+Math.max(...along))*.5;
   const bottom=Math.min(...p.map(q=>q[2]));
   f.light=1+.12*n[0]-.11*n[1];
   f.cover=(x,y,z)=>{
    const a=u(x,y),strip=Math.floor(a/4.3),s=wrap(a/4.3);
    const k=seed(strip,17,129);
    const v=wrap(-z/36+(k%17)/17);
    if(gable&&(Math.abs(a-mid)<1.26||z<bottom+2.3))return 0x493626;
    const c=plank(s,v);
    if(tower&&!gable&&z>72)return shade(c,.27+.05*sin(a*.7));
    return shade(c,(s<.13?.4:s<.27?1.09:.86)*(.75+(k%7)*.048)*(gable?.9:1))
   }
  }else if(m===base.wood||m===0x674125||m===base.beam){
   f.cover=(x,y,z)=>shade(0x63482f,.83+.22*sin(x*2.6+y*4.2+.25*sin(z)))
  }
 }
}
function dressSides(mesh,o,bond){
 const id=o.id,bands=facadeBands[id].map(r=>readBand(o,mesh.rgba,r));
 const [wall,beam=wall,stone=wall,glass=wall]=bands;
 const gate=o.name.startsWith('GT')||id===85;
 const rampart=[117,155,208,234,235,236,684].includes(id);
 const bridge=(id>=605&&id<=610)||(id>=738&&id<=743);
 const cloth=(id>=624&&id<=626)||(id>=712&&id<=719);
 const pyramid=id===689||id===696;
 const windowMat=new Set([base.glass,base.window,base.void]);
 const timber=new Set([base.wood,base.plank,base.beam,0x674125,0x936036]);
 const masonry=new Set([base.stone,base.ash,base.block,base.dark,base.deck]);
 const atlas=new Map(),original=mesh.material;
 for(const face of mesh.faces){
  const {p,m,n}=face;
  if(face.cover||face.assembly?.startsWith('smoke')||face.assembly?.startsWith('roof'))continue;
  const vertical=Math.abs(n[2])<.66;
  const low=Math.min(...p.map(q=>q[2])),high=Math.max(...p.map(q=>q[2]));
  const h=high-low;
  let band,kind;
  if(id===50&&vertical){kind='soil';band=wall}
  else if(pyramid&&h>1){kind='sandstone';band=n[0]>0||n[1]>0?wall:beam}
  else if(!vertical||h<.02)continue;
  else if(cloth&&Math.abs(n[2])<.48&&(m===0xe3e5ea||m===0xae7839||m===base.straw||m===base.canvas||m===base.wall)){
   kind='cloth';band=wall
  }else if(cloth&&m===base.line){kind='braid';band=stone}
  else if(windowMat.has(m)){kind='recess';band=glass}
  else if(bridge){kind='bridge';band=m===base.deck?beam:wall}
  else if(id===445){kind='slab';band=wall}
  else if(timber.has(m)){
   kind='timber';band=id===72||id===199?wall:beam
  }else if(m===base.wall){kind='panel';band=wall}
  else if(masonry.has(m)){
   kind=gate?'gate':rampart?'tower':'stone';
   band=gate||rampart?(m===base.ash?stone:wall):stone
  }else continue;
  const along=([x,y])=>-n[1]*x+n[0]*y;
  const u0=Math.min(...p.map(along)),width=Math.max(...p.map(along))-u0;
  const center=p.reduce((a,b)=>add(a,b),[0,0,0]).map(v=>v*.25);
  const phase=(center[0]*.043+center[1]*.071+id*.17);
  const gain=clamp(48/Math.max(1,band.mean),.35,1.76);
  const reverse=along(p[0])>along(p[1]);
  atlas.set(n,{kind,band,u0,width,low,high,phase,gain,reverse});
  // Большая часть тени поступает из карты освещённости. На камне
  // убираем вторичное затемнение, сохраняя разницу между сторонами.
  face.light=clamp(.97+.17*n[0]-.14*n[1]+.14*n[2],.77,1.16)
 }
 function tint(c,k){
  const channel=x=>Math.min(255,Math.round((x&255)*k));
  return (channel(c>>16)<<16)|(channel(c>>8)<<8)|channel(c)
 }
 // Отсекаем блики, флаги и цветы, попавшие на кладку. Оставляем
 // перепад яркости из спрайта, а цвет ограничиваем палитрой материала.
 function grain(rgb,band,level,warmth){
  const r=rgb>>16,g=rgb>>8&255,b=rgb&255;
  const l=(r+2*g+b)*.25;
  const shade=clamp(level+(l-band.mean)*.59,level*.52,level*1.5);
  const red=clamp(r-l,-9,24)*.55+warmth;
  const blue=clamp(b-l,-29,9)*.52-warmth;
  return (Math.round(shade+red)<<16)|(Math.round(shade)<<8)|Math.round(shade+blue)
 }
 mesh.material=(m,x,y,z,n,src)=>{
  const side=atlas.get(n);
  if(!side)return original(m,x,y,z,n,src);
  const {kind,band,u0,width,low,high,phase,gain}=side;
  const h=high-low,u=-n[1]*x+n[0]*y;
  const s=clamp((u-u0)/(width||1),0,1),t=clamp((high-z)/(h||1),0,1);
  const end=Math.min(s,1-s)*width;
  switch(kind){
   case 'soil':return tint(band.at(u/band.width,-z/band.height),.72);
   case 'sandstone':{
    const {along,joint,key,gain}=bond(u,z,4.6,id);
    const c=band.at(((key>>>3)%9+along)/9,((key>>>11)%13+joint)/13);
    return tint(c,gain)
   }
   case 'slab':return (t<.43?beam:wall).at(u/90,t<.43?t/.43:(t-.43)/.57);
   case 'cloth':case 'braid':{
    const a=Math.atan2(n[1],n[0]),spans=kind==='braid'?10:6;
    const panel=a*12/PI+(side.reverse?1-s:s);
    return tint(band.at(panel*spans/12,t),.94+.09*cos(a*12))
   }
   case 'recess':{
    const recess=m===base.void;
    const bar=!recess&&width>5&&(Math.abs(s-.5)*width<.52||Math.abs(t-.57)*h<.55);
    if(bar)return tint(beam.at(s,t),.78);
    return tint(band.at(s,t),recess?.13:gain*(t<.14?.52:.93))
   }
   case 'timber':{
    const upright=h>width;
    const along=upright?-z:u,crosswise=upright?s:t;
    const rgb=band.height>band.width?band.at(crosswise,phase+along/band.height):
     band.at(phase+along/band.width,crosswise);
    const edge=Math.min(crosswise,1-crosswise);
    return tint(grain(rgb,band,clamp(band.mean,73,117),13),(edge<.11?.77:1)*(t<.06?.84:1))
   }
   case 'panel':{
    // Число пролётов выбирается на целой грани. Оба угла замыкаются балкой.
    const bays=Math.max(1,Math.round(width/Math.max(14,band.width)));
    const brace=width>14&&h>11&&(end<1.2||(1-t)*h<1.3||t*h<1.4);
    if(brace)return grain(beam.at(u/beam.width,z/beam.height),beam,65,11);
    const c=band.at(s*bays,t*Math.max(1,Math.round(h/Math.max(15,band.height))));
    const lime=grain(c,band,clamp(band.mean*1.1,91,163),4);
    if([10,20,49,86,116,141,209,463].includes(id)&&h>17&&width>15){
     const bay=s*bays-Math.floor(s*bays);
     const level=t*h/22-Math.floor(t*h/22);
     if(bay<.07||level<.075||Math.abs(bay-level)<.04)
      return grain(beam.at(u/beam.width,t),beam,59,9)
    }
    return lime
   }
   default:{
    // Высота ряда одинакова на сопряжённых стенах. Угловые блоки
    // и арки используют общее начало отсчёта по высоте.
    const pitch=kind==='bridge'?4.4:kind==='gate'||kind==='tower'?4.2:5;
    const corner=width>13&&end<1.45;
    if(id===12&&m===base.block&&width>80&&t<.79&&Math.abs(Math.abs(s-.5)-.24)<.041)
     return tint(0x345bc9,.84+.18*cos(u*1.4));
    // Слепые арки завершаются пятой на одном уровне по всему периметру.
    if(id===142&&m===base.stone&&width>60&&h>36&&h<50){
     const dx=(s*3%1-.5)*width/3,dy=Math.max(0,(.39-t)*h);
     const r=hypot(dx,dy);
     if(t<.82&&r<9){
      if(r>6.4||t>.77)return grain(wall.at(s,t),wall,170,12);
      if(Math.abs(dx)<.91||Math.abs(t-.46)<.02||Math.abs(t-.64)<.02)return 0x664732;
      return tint(glass.at((dx+7)/14,t),.46)
     }
    }
    if(id===690&&width>12&&h>22){
     if(t<.28)return wall.at(s,t);
     if(t<.78&&Math.abs(s-.5)<.37)return tint(wall.at(s,t),.91)
    }
    if(kind==='gate'&&m===base.block&&h>75){
     if(t>.34&&t<.48)return tint(beam.at(s,(t-.34)/.14),1.06);
     if(t>.48&&t<.92&&Math.abs(s-.5)*width<1.3)return tint(stone.at(s,t),.82)
    }
    const {along,joint,key,gain:brightness}=bond(u,z,pitch,id);
    const other=bridge?beam:band===stone?wall:stone;
    const patch=(key&3)===0?other:band;
    const a=(key>>>5)%47/47,b=(key>>>13)%37/37;
    const c=patch.at(a+along*Math.min(.94,11/patch.width),b+(1-joint)*Math.min(.91,pitch/patch.height));
    const shade=m===base.dark?.69:1;
    const level=kind==='bridge'?104:kind==='gate'?126:kind==='tower'?138:clamp(band.mean,103,151);
    const colour=grain(c,patch,level,gate||rampart?0:bridge?9:6);
    return tint(colour,shade*brightness*(corner?1.1:1)*(t<.035&&h>15?.8:1))
   }
  }
 };
 return mesh
}
