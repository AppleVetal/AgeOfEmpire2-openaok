// Из каталога в POV. Положение, UV и видимость исходного пикселя вычисляются один раз.
const fs=require('node:fs'), assert=require('node:assert/strict'), {PNG}=require('pngjs');
const read=f=>fs.readFileSync(f,'utf8');
const items=require('./all/items.json'), fit=require('./all/fit.json'), images={};
const {barrierVariants,barrierModel}=require('./barriers');
const {architecturalVariants,architectureModel}=require('./architecture');
// Сохраняем исходные записи POV1 для старых версий игры.
const catalog=items.concat(items.flatMap(barrierVariants),architecturalVariants(items));
const family=new Function(read('all/engine.js')+';return family')();
const single={82:['castle-82/fortress','castleData'],79:['tower-79/tower','towerData'],
  109:['town-109/town','townData'],104:['monastery-104/monastery','monasteryData'],464:['house-464/house','houseData']};
for(const o of require('./originals.json')){
  const img=PNG.sync.read(Buffer.from(o.url.split(',')[1],'base64'));
  images[o.id]={data:img.data,w:o.w,h:o.h};
}
function getModel(o){
  if(o.source)return architectureModel(o);
  if(o.arch)return barrierModel(o);
  const src=images[o.id].data;
  if(!single[o.id])return family(o,src,images,fit[o.id]).get();
  const [path,fn]=single[o.id];
  return new Function('src',read(path+'.js')+'\n'+read('castle-82/project.js')+';return '+fn+'(0,src)')(src);
}
const channel=x=>Math.min(255,Math.max(0,Math.round(x)));
const color=(r,g,b,k)=>(channel(r*k)<<16)|(channel(g*k)<<8)|channel(b*k);
// Тот же тест видимости, что в project.js. Закрытые стороны получают материал своей грани.
function paint(mesh,W,H,face,ia,ib,ic){
  const {rgba,ref,uvDepth,material,light}=mesh,{p,m,n}=face;
  if(face.sample){
    const [a,b,c]=[ia,ib,ic].map(i=>face.uv[i]);
    return (f,s,t)=>face.sample(a[0]*f+b[0]*s+c[0]*t,a[1]*f+b[1]*s+c[1]*t);
  }
  const uv=face.textureUV||face.uv,a=uv[ia],b=uv[ib],c=uv[ic],A=p[ia],B=p[ib],C=p[ic];
  return (f,s,t)=>{
    const u=a[0]*f+b[0]*s+c[0]*t,v=a[1]*f+b[1]*s+c[1]*t;
    const i=Math.floor(u),j=Math.floor(v),pix=4*(j*W+i),slot=Math.floor(v*3)*W*3+Math.floor(u*3);
    if(!face.replaceProjection&&!mesh.mask?.(i,j)&&i>=0&&j>=0&&i<W&&j<H&&rgba[pix+3]&&m!=='tread'&&(m!=='alcove'||rgba[pix]<45)&&
       (face.textureUV||ref.vis[pix/4]===face.id||uvDepth.vis[slot]===face.id||
        (face.incidence>.17&&Math.abs(a[2]*f+b[2]*s+c[2]*t-uvDepth.z[slot])<.33)))
      return color(rgba[pix],rgba[pix+1],rgba[pix+2],face.textureUV?face.light:1);
    const x=A[0]*f+B[0]*s+C[0]*t,y=A[1]*f+B[1]*s+C[1]*t,z=A[2]*f+B[2]*s+C[2]*t;
    const shadow=light.z[((238+2.1*(y+z*.244))|0)*616+((308+2.1*(x-z*.398))|0)]>z+2.1;
    const rgb=face.cover?face.cover(x,y,z):material(m,x,y,z,n,rgba);
    return color(rgb>>16,rgb>>8&255,rgb&255,face.albedo*face.light*(shadow&&m!=='light'?.71:1));
  };
}
const dir=(process.argv[2] || '../../OpenAoK-source/assets')+'/pov';
fs.mkdirSync(dir,{recursive:true});
const file=dir+'/buildings.pov',fd=fs.openSync(file+'.tmp','w');
const header=Buffer.alloc(8+catalog.length*16);
header.write('POV1');header.writeUInt32LE(catalog.length,4);
let offset=header.length;
const entries=new Map(),stats=[];
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function emit(o){
  const mesh=getModel(o),start=offset;
  const points=[...new Set(mesh.faces.flatMap(f=>f.p))];
  const bounds=[0,1,2].map(k=>{
    let lo=Infinity,hi=-Infinity;
    for(const p of points){lo=Math.min(lo,p[k]);hi=Math.max(hi,p[k])}
    return [lo,hi];
  });
  // Модели архитектурных стилей уже центрированы. Для остальных восстанавливаем центр по кадру карты.
  let dx=0,dy=0;
  if(!o.arch){
    const [cx,cy]=bounds.map(([l,h])=>(l+h)*.5);
    // Координаты спрайта считаются от центра клетки. У фермы исходный кадр покрывает одну из девяти клеток.
    const origin=mesh.faces[0].uv[0],v0=mesh.faces[0].p[0];
    const u=origin[0]-v0[0]+v0[1]+o.x0,v=origin[1]-(v0[0]+v0[1])*.5+v0[2]+o.y0;
    dx=o.id===50||Math.abs(cx+v+u/2)>19?-cx:v+u/2;
    dy=o.id===50||Math.abs(cy+v-u/2)>19?-cy:v-u/2;
  }
  const scale=o.id===50?3:1;
  const pos=([x,y,z])=>[(x+dx)*scale/48,(y+dy)*scale/48,(z-Math.max(0,bounds[2][0]))/Math.sqrt(3456)];
  const chunks=[];
  let count=0,pixels=0,rotor;
  for(const face of mesh.faces)for(let k=1;k<=2;k++){
    const seq=[0,k,k+1],p=face.p;
    let best=0;
    for(let j=0;j<3;j++){
      const d=sub(p[seq[j]],p[seq[(j+1)%3]]),l=dot(d,d);
      if(l>best){best=l;}
    }
    if(!best)continue;
    while(true){
      const d=sub(p[seq[0]],p[seq[1]]);
      if(dot(d,d)===best)break;
      seq.push(seq.shift());
    }
    const [a,b,c]=seq,ab=sub(p[b],p[a]),ac=sub(p[c],p[a]);
    const mid=dot(ab,ac)/best,alt=Math.sqrt(Math.max(0,dot(ac,ac)-mid*mid*best));
    if(alt<.0001)continue;
    // Подвижная часть занимает хвост сетки. Старые клиенты по-прежнему
    // читают исходный блок с теми же гранями и теми же координатами UV.
    if(face.assembly?.startsWith('rotor')){
      if(!rotor){
        assert(face.hub?.every(Number.isFinite),'Missing mill axle');
        rotor={first:count,center:pos(face.hub)};
      }
    }else assert(!rotor,'Rotor faces must be contiguous');
    const density=o.source?.85:1.25;
    const w=Math.ceil(Math.sqrt(best)*density),h=Math.ceil(alt*density);
    assert(w<=2048&&h<=2048);
    const chunk=Buffer.allocUnsafe(44+w*h*4),sample=paint(mesh,o.w,o.h,face,a,b,c);
    const smoke=face.assembly?.startsWith('smoke');
    [...pos(p[a]),...pos(p[b]),...pos(p[c]),mid].forEach((v,i)=>{assert(Number.isFinite(v));chunk.writeFloatLE(v,i*4)});
    chunk.writeUInt16LE(w,40);chunk.writeUInt16LE(h|(smoke?32768:0),42);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const t=(j+.5)/h,s=Math.min(1-t,Math.max(0,(i+.5)/w-mid*t));
      const rgb=sample(1-s-t,s,t);
      chunk.writeUInt32LE(rgb,44+4*(j*w+i));
    }
    chunks.push(chunk);count++;pixels+=w*h;
  }
  assert(count>0);
  const meta=Buffer.alloc(8);meta.writeUInt32LE(count);meta.writeUInt32LE(pixels,4);
  const data=Buffer.concat([meta,...chunks]);
  assert.equal(fs.writeSync(fd,data,0,data.length,offset),data.length);
  offset+=data.length;
  entries.set(o.id,[o.id,start,data.length]);
  if(o.id===129||o.id===130)assert(rotor,'Missing rotor for mill '+o.id);
  if(rotor){
    const trailer=Buffer.alloc(24);
    trailer.write('ROT1');
    trailer.writeUInt32LE(o.id,4);
    trailer.writeUInt32LE(rotor.first,8);
    rotor.center.forEach((v,k)=>trailer.writeFloatLE(v,12+k*4));
    assert.equal(fs.writeSync(fd,trailer,0,trailer.length,offset),trailer.length);
    offset+=trailer.length;
  }
  const dims=bounds.map(([l,h],i)=>+((h-l)*scale/(i===2?58.79:48)).toFixed(2));
  stats.push({id:o.id,count,pixels,dims});
  console.log(o.id,count,pixels,dims.join('x'));
}
for(const o of catalog)if(o.id===o.base)emit(o);
assert.equal(entries.size,284);assert.equal(catalog.length,340);
assert.equal(new Set(catalog.map(o=>o.id)).size,catalog.length);
for(const o of catalog)assert(entries.has(o.base),'Missing POV model for '+o.id);
catalog.forEach((o,i)=>[o.id,...entries.get(o.base)].forEach((v,k)=>header.writeUInt32LE(v,8+i*16+k*4)));
assert.equal(fs.writeSync(fd,header,0,header.length,0),header.length);
fs.closeSync(fd);
fs.renameSync(file+'.tmp',file);
fs.writeFileSync('all/pov-stats.json',JSON.stringify(stats,null,2));
console.log(entries.size,catalog.length,offset);
