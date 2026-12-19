// Изометрия исходника задана один раз. Форма и UV остаются в координатах объекта.
const S=Math.SQRT2, Z=2/Math.sqrt(3);
function sourcePoint([x,y,z]){
 return [OX+x-y,OY+(x+y)*.5-z,(x+y)*Math.sqrt(.75)+z/Math.sqrt(3)]
}
function cameraPoint(yaw,tilt){
 const a=rad(yaw),v=cos(a),u=sin(a),c=sin(rad(tilt)),d=cos(rad(tilt));
 return ([x,y,z])=>{
  const depth=(x*u+y*v)*S;
  return [(x*v-y*u)*S,depth*c-z*Z*d,depth*d+z*Z*c]
 }
}
function scanTri(p,q,r,w,h,test){
 const [x,y]=p,x1=q[0]-x,y1=q[1]-y,x2=r[0]-x,y2=r[1]-y,D=x1*y2-y1*x2;
 if(Math.abs(D)<1e-7)return;
 const x0=Math.max(0,Math.floor(Math.min(x,q[0],r[0]))),xf=Math.min(w,Math.ceil(Math.max(x,q[0],r[0])));
 const y0=Math.max(0,Math.floor(Math.min(y,q[1],r[1]))),yf=Math.min(h,Math.ceil(Math.max(y,q[1],r[1])));
 const di=y2/D,dj=-x2/D,ei=-y1/D,ej=x1/D;
 for(let j=y0;j<yf;j++){
  let s=(x0+.5-x)*di+(j+.5-y)*dj,t=(x0+.5-x)*ei+(j+.5-y)*ej;
  for(let i=x0;i<xf;i++,s+=di,t+=ei){
   const f=1-s-t;
   if(s>=-1e-7&&t>=-1e-7&&f>=-1e-7)test(j*w+i,f,s,t,p[2]*f+q[2]*s+r[2]*t)
  }
 }
}
function depthImage(faces,project,w,h,store=false){
 const z=new Float32Array(w*h).fill(-1e9),vis=store?new Int32Array(w*h).fill(-1):null;
 let id=0;
 for(let face of faces){
  const [a,b,c,d]=face.p.map(project);
  function hit(i,f,s,t,v){if(v>z[i]){z[i]=v;if(store)vis[i]=id}}
  scanTri(a,b,c,w,h,hit);scanTri(a,c,d,w,h,hit);
  id++
 }
 return {z,vis}
}
function castleData(variant,rgba){
 const faces=buildCastle(variant);
 const reflectance={tread:.65,light:1.12,stone:.73,ivy:.86,foot:.82,wood:.74,plank:.56,timber:.67,frieze:.84,dark:.75,coping:.86};
 return finishCastle(prepareModel(faces,rgba,reflectance,surface))
}
function prepareModel(faces,rgba,reflectance,material){
 const ref=depthImage(faces,sourcePoint,W,H,true);
 const uvDepth=depthImage(faces,p=>{const [x,y,z]=sourcePoint(p);return [x*3,y*3,z]},W*3,H*3,true);
 const toSun=([x,y,z])=>[308+(x-z*.398)*2.1,238+(y+z*.244)*2.1,z];
 const light=depthImage(faces.filter(f=>!(/^(smoke|rotor)/.test(f.assembly))),toSun,616,616);
 for(let i=0;i<faces.length;i++){
  const f=faces[i];f.id=i;
  f.uv=f.p.map(sourcePoint);
  const [nx,ny,nz]=f.n;f.albedo=reflectance[f.m]||1;
  f.incidence=Math.abs(.61*(nx+ny)+.5*nz);
  f.light=clamp(.83+.355*nx-.23*ny+.215*nz,.54,1.27);
 }
 return {faces,ref,uvDepth,light,rgba,material}
}
const drawCastle=drawModel;
function drawModel(mesh,w,h,opts={}){
 const {yaw=45,tilt=30,zoom=1,exact=false,clay=false,ground=true}=opts;
 const proj=exact?sourcePoint:cameraPoint(yaw,tilt);
 const {faces,ref,uvDepth,light,rgba}=mesh;
 const points=new Map();
 let left=Infinity,right=-Infinity,up=Infinity,down=-Infinity;
 for(const face of opts.bounds||faces)for(let p of face.p)if(!points.has(p)){
  let v=proj(p);points.set(p,v);
  left=Math.min(left,v[0]);right=Math.max(right,v[0]);up=Math.min(up,v[1]);down=Math.max(down,v[1])
 }
 if(opts.frame){
  left=up=Infinity;right=down=-Infinity;
  for(const f of opts.frame)for(const p of f.p){
   const v=proj(p);
   left=Math.min(left,v[0]);right=Math.max(right,v[0]);up=Math.min(up,v[1]);down=Math.max(down,v[1])
  }
 }
 const k=exact?w/W:zoom*Math.min(w*.86/(right-left),h*.88/(down-up));
 const ox=exact?0:w/2-(left+right)*k/2,oy=exact?0:h*.492-(up+down)*k/2;
 for(const p of points.values()){p[0]=p[0]*k+ox;p[1]=p[1]*k+oy}
 // Сначала определяем видимые грани, чтобы не вычислять текстуры скрытой кладки.
 const {vis}=exact&&w===W&&h===H?ref:depthImage(faces,p=>points.get(p),w,h,true);
 const active=new Uint8Array(faces.length);
 for(let id of vis)if(id>=0)active[id]=1;
 const data=new Uint8ClampedArray(w*h*4);
 const a=rad(yaw),si=sin(a),co=cos(a),slope=Math.max(.05,sin(rad(tilt)));
 if(ground&&!exact)for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=(x-ox)/k/S,v=(y-oy)/k/S/slope;
  const X=u*co+v*si,Y=v*co-u*si;
  const i=308+X*2.1|0,j=238+Y*2.1|0;
  if(i<1||i>=615||j<1||j>=615)continue;
  const m=i+j*616,d=light.z,p=(x+y*w)*4;
  let strength=22*((d[m]>0)+(d[m+1]>0)+(d[m+616]>0)+(d[m+617]>0));
  strength*=clamp(Math.min(x,w-1-x,y,h-1-y)/(w*.086),0,1);
  data[p]=40;data[p+1]=34;data[p+2]=26;data[p+3]=strength
 }
 for(const face of faces){
  if(!active[face.id])continue;
  const {p,n,m}=face,uv=face.textureUV||face.uv;
  for(let tri=1;tri<=2;tri++){
   const A=p[0],B=p[tri],C=p[tri+1];
   const a=uv[0],b=uv[tri],c=uv[tri+1];
   scanTri(points.get(A),points.get(B),points.get(C),w,h,(index,f,s,t,dist)=>{
    if(vis[index]!==face.id)return;

    const xx=a[0]*f+b[0]*s+c[0]*t,yy=a[1]*f+b[1]*s+c[1]*t;
    const i=Math.floor(xx),j=Math.floor(yy),refidx=j*W+i,l=index*4;
    // Только та часть каждой поверхности, которую действительно видно из изометрии,
    // получает исходные пиксели. Ближнее здание не проецируется на стену позади него.
    const slot=Math.floor(yy*3)*W*3+Math.floor(xx*3);
    const visible=face.textureUV||ref.vis[refidx]===face.id||uvDepth.vis[slot]===face.id||
        (face.incidence>.17&&Math.abs(a[2]*f+b[2]*s+c[2]*t-uvDepth.z[slot])<.33);
    // Полутёмная глубина ниши не должна получить яркий контур наружного свода.
    const transfer=m!=='tread'&&(m!=='alcove'||rgba[4*refidx]<45);
    if(!clay&&!face.replaceProjection&&!mesh.mask?.(i,j)&&visible&&transfer&&i>=0&&j>=0&&i<W&&j<H&&rgba[4*refidx+3]){
     const gain=face.textureUV?face.light:1;
     data[l]=rgba[4*refidx]*gain;data[l+1]=rgba[4*refidx+1]*gain;data[l+2]=rgba[4*refidx+2]*gain;
    }else{
     const x=A[0]*f+B[0]*s+C[0]*t,y=A[1]*f+B[1]*s+C[1]*t,z=A[2]*f+B[2]*s+C[2]*t;
     const u=308+(x-z*.398)*2.1|0,v=238+(y+z*.244)*2.1|0;
     const shadow=light.z[v*616+u]>z+2.1;
     const rgb=clay?0xcbc4b2:face.cover?face.cover(x,y,z):mesh.material(m,x,y,z,n,rgba);

     const mul=(clay?1:face.albedo)*face.light*(shadow&&m!=='light'?.71:1);
     data[l]=(rgb>>16)*mul;data[l+1]=(rgb>>8&255)*mul;data[l+2]=(rgb&255)*mul
    }
    data[l+3]=255
   })
  }
 }
 return data
}
// Один и тот же выбор фрагмента в галерее и при экспорте, независимо от камеры.
function pieceSeed(i,j,salt){
 let h=Math.imul(i+salt,0x1b873593)^Math.imul(j-salt,0x45d9f3b);
 h=Math.imul(h^(h>>>16),0x7feb352d);
 return (h^(h>>>15))>>>0
}
function shadePiece(rgb,gain){
 const channel=v=>Math.min(255,Math.round((v&255)*gain));
 return channel(rgb>>16)<<16|channel(rgb>>8)<<8|channel(rgb)
}
// Ряд общей высоты, но каждый пролёт разделён на три камня разной длины.
// Границы пролётов смещены от ряда к ряду. Одна перевязка на обеих гранях угла.
function bond(u,z,pitch,salt){
 const row=Math.floor(z/pitch),joint=z/pitch-row;
 const offset=pieceSeed(row,0,salt)%97;
 const a=(u+offset)/(pitch*2.48),group=Math.floor(a/3),local=a-group*3;
 const cuts=pieceSeed(group,row,salt);
 const first=.71+(cuts&255)*.0022,second=1.74+((cuts>>>8)&255)*.002;
 const slot=local<first?0:local<second?1:2;
 const left=slot===0?0:slot===1?first:second;
 const right=slot===0?first:slot===1?second:3;
 const key=pieceSeed(group*3+slot,row,salt);
 const along=(local-left)/(right-left);
 const seam=joint<.135||along<.061;
 const gain=(.91+(key%29)*.006)*(seam?.68:joint<.29?1.11:1);
 return {along,joint,key,gain}
}
// Левый верхний угол, вектор вдоль ряда и вектор от конька к карнизу.
// Разворачиваем образец из изометрии один раз, без захвата фона.
function roofPatch(image,rect){
 const [x,y,ux,uy,vx,vy]=rect,w=Math.ceil(Math.hypot(ux,uy)),h=Math.ceil(Math.hypot(vx,vy));
 const pixels=new Uint32Array(w*h);
 let count=0,red=0,green=0,blue=0;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const a=(i+.5)/w,b=(j+.5)/h;
  const px=Math.floor(x+ux*a+vx*b),py=Math.floor(y+uy*a+vy*b);
  if(px<0||py<0||px>=image.w||py>=image.h)throw Error('Образец кровли вне спрайта '+rect);
  const p=(py*image.w+px)*4,d=image.data;
  if(!d[p+3])continue;
  pixels[j*w+i]=(d[p]<<16|d[p+1]<<8|d[p+2])+1;
  red+=d[p];green+=d[p+1];blue+=d[p+2];count++
 }
 if(count<w*h*.88)throw Error('Недостаточно покрытия кровли '+rect);
 const first=pixels.find(c=>c);
 for(let i=0;i<pixels.length;i++)if(!pixels[i])pixels[i]=i>=w?pixels[i-w]:i?pixels[i-1]:first;
 // При уменьшении в POV одиночные белые и чёрные пиксели швов дают
 // рябь. Сохраняем оттенок образца и рисуем швы в координатах ската.
 const channel=(v,sum)=>Math.round((v&255)*.42+.58*sum/count);
 for(let i=0;i<pixels.length;i++){
  const c=pixels[i]-1;
  pixels[i]=channel(c>>16,red)<<16|channel(c>>8,green)<<8|channel(c,blue)
 }
 return (u,v)=>pixels[Math.floor(v*h)%h*w+Math.floor(u*w)%w]
}
// Ось U параллельна карнизу. V измеряется вдоль наклонной плоскости,
// поэтому длина черепицы не меняется ни с углом камеры, ни с уклоном.
function coverSlope(face,patches,style,salt){
 const [nx,ny,nz]=face.n,run=Math.hypot(nx,ny);
 if(run<.002||Math.abs(nz)<.012)return;
 const ux=ny/run,uy=-nx/run;
 const crest=Math.max(...face.p.map(p=>p[2]));
 const foot=Math.min(...face.p.map(p=>p[2]));
 if(crest-foot<.025)return;
 const length=(crest-foot)/run;
 const [width,pitch,light,seamStrength=1]=style;
 const rows=Math.max(1,Math.round(length/pitch)),scale=rows/length;
 // Весь скат получает цвет из одного набора образцов. Вершины
 // смежных треугольников могут обходиться в обратном порядке.
 face.replaceProjection=true;
 face.light=light*(1+.065*Math.sign(nz)*(nx-ny));
 face.cover=(x,y,z)=>{
  const u=x*ux+y*uy;
  const down=clamp((crest-z)/run,0,length);
  const level=Math.min(rows-.00001,down*scale),row=Math.floor(level);
  const v=level-row;
  const column=u/width+(row%2)*.5;
  const col=Math.floor(column),s=column-col;
  const seed=pieceSeed(col,row,salt),patch=patches[seed%patches.length];
  const a=((seed>>>5)%9+s)/9,b=((seed>>>12)%5+v)/5;
  const c=patch(a,b);
  const edge=down<.74?1.14:length-down<.63?.67:1;
  const joint=v>.82?.58:v<.17?1.16:s<.12?.69:1;
  return shadePiece(c,edge*(1+seamStrength*(joint-1))*(.87+((seed>>>19)%23)*.011))
 }
}
function surface(m,x,y,z,n,src){
 const horizontal=Math.abs(n[2])>.75;
 const u=horizontal?x:Math.abs(n[1])>Math.abs(n[0])?x:y;
 const v=horizontal?y:z;
 const wrap=(x,p)=>((Math.floor(x)%p)+p)%p;
 function sample(i,j,fallback=0x737370){
  const k=4*((i|0)+(j|0)*W);
  return src[k+3]?(src[k]<<16|src[k+1]<<8|src[k+2]):fallback
 }
 const h=wrap(u*1.36+Math.floor(v/32)*7,32),r=wrap(-v*1.02,32);
 switch(m){
  case 'blue':{const off=wrap(u,29);return sample(284+off,190-off*.5+wrap(-v+2,9),0x1843a2)}
  case 'drum':return sample(221+wrap(52*Math.atan2(x-59,y-9),37),219+wrap(-z,46));
  case 'timber':case 'wood':case 'plank':{const t=wrap(u,21);return sample(89+t,346-t*.5+wrap(v,5),0x654522)}
  case 'chain':case 'iron':return 0x322c22;
  case 'alcove':case 'recess':case 'slit':return 0x110f0f;
  case 'light':return sample(236+wrap(u,4),280+wrap(v,11),0x97430f);
  case 'door':return 0x211708;
  case 'ivy':return sample(322+wrap(u,10),346+wrap(-v,18),0x285313);
  case 'frieze':return sample(229+wrap(u,19),176+wrap(-v,6));
  case 'tread':case 'coping':case 'sill':return sample(229+wrap(u*1.46,27),305+wrap(-v,22));
  case 'floor':case 'stair':{const x=wrap(u+Math.floor(v/11)*7,18);return sample(149+x,128-x*.5+wrap(v,11))}
  case 'stone':case 'foot':return sample(331+wrap(u,24),296-wrap(v,39)-wrap(u,24)*.5);
  case 'dark':case 'step':return sample(20+wrap(u,15),279+wrap(-v,15));
  default:return sample(222+h,223+r);
 }
}
