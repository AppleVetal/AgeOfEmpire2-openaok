'use strict';

const assert=require('node:assert/strict');
const {art,graphics,frame}=require('./sprites');

// Одна запись на реально выбранный картой SLP. Разные ID и эпохи могут
// показывать один и тот же кадр. Исходные модели E уже привязаны к нему.
function architecturalVariants(items){
  const entries=new Map();
  function add(slp,kind,age,arch,original){
    const id=0x40000000+slp;
    assert(original,'No original model for '+kind+age);
    assert(frame(slp),'Missing SLP '+slp);
    entries.set(id,{id,base:original.slp.includes(slp)?original.base:id,kind,age,arch,source:slp});
  }
  for(const ages of Object.values(art))for(const [age,styles] of Object.entries(ages)){
    if(!styles.E)continue;
    const first=graphics[styles.E.body],kind=first.name.slice(0,4);
    if(kind.startsWith('GT')||kind==='WALL')continue;
    const original=items.find(item=>item.slp.includes(first.slp_id));
    for(const [arch,record] of Object.entries(styles)){
      // В составном городском центре на опорной клетке стоит часть N4.
      const source=kind==='RTWC'?
        Object.values(graphics).find(g=>g.name==='RTWC'+age+'N4'+arch):graphics[record.body];
      add(source.slp_id,kind,Number(age),arch,original);
    }
  }
  const wonder=items.find(o=>o.name==='WNDR');
  for(const g of Object.values(graphics)){
    if(/^WNDR0NN[A-Z]$/.test(g.name))add(g.slp_id,'WNDR',0,g.name.at(-1),wonder);
  }
  return [...entries.values()];
}

const {PI,sin,cos,abs,floor,round,max,min,hypot}=Math;
const signs=[-1,1],uv=[[0,0],[1,0],[1,1],[0,1]];
const distance=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const shade=(c,k)=>{
  const channel=x=>min(255,max(0,round((x&255)*k)));
  return (channel(c>>16)<<16)|(channel(c>>8)<<8)|channel(c);
};
function grain(x,y){
  let n=Math.imul(x,374761393)+Math.imul(y,668265263);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))&255)/255-.5;
}

// Выбираем образцы из исходного кадра. Цвет игрока остаётся синим до растеризации POV.
function materials(image,arch,age){
  const d=image.png.data,swatches={stone:[],plaster:[],wood:[],tile:[],slate:[],straw:[]};
  for(let i=0;i<d.length;i+=4){
    const r=d[i],g=d[i+1],b=d[i+2];
    if(!d[i+3]||g>r+2||b>g+17||r<38)continue;
    const k=r-b,colour=d.readUIntBE(i,3);
    if(g>102&&k<(arch==='M'?95:44))swatches.stone.push(colour);
    if(k<26&&g<=103)swatches.slate.push(colour);
    if(k>=34&&g<114)swatches.wood.push(colour);
    if(g>139&&k<83)swatches.plaster.push(colour);
    if(k>63&&r>100&&r-g>28)swatches.tile.push(colour);
    if(k>29&&g>95&&g<180)swatches.straw.push(colour);
  }
  const base={stone:0x948d80,plaster:0xe1ceb3,wood:0x784920,tile:0x9f582a,slate:0x474344,
    straw:0xb09060,shadow:0x271d18,iron:0x504e48,glass:0x1f1d19,gold:0xe1a439,team:0x1937ef,
    leaf:0x486526,cloth:0xf1e5c5,water:0x447f88};
  for(const [key,values] of Object.entries(swatches)){
    if(!values.length)continue;
    values.sort((a,b)=>a-b);
    base[key]=values[floor(values.length*.64)];
  }
  if(arch==='F')base.tile=base.wood;
  if(arch==='M'&&age===2)base.stone=base.plaster;
  if(arch==='F'&&age===4)base.tile=base.slate;
  return (material,u,v)=>{
    if(typeof material==='function')return material(u,v);
    const x=floor(u),y=floor(v),noise=grain(x,y);
    let gain=1+.23*noise;
    if(material==='stone'){
      const j=floor(y/5),i=x+(j%2)*6;
      gain+=grain(floor(i/12),j)*.35+(y%5===0||i%12===0?-.37:y%5===1?.24:0);
    }else if(material==='tile'||material==='slate'){
      const i=(x+floor(y/4)*3)%6;
      gain+=(y%4===0?-.47:y%4===1?.26:0)+(i===0?-.2:i===2?.2:0);
    }else if(material==='wood'||material==='straw'){
      gain+=grain(x,floor(y/16))*.54+(x%7===0?-.26:0);
    }else if(material==='awning'){
      return shade(x%11<5?base.team:base.cloth,gain);
    }
    return shade(typeof material==='number'?material:base[material],gain);
  };
}

// Строит замкнутые объёмы и фактуру граней в координатах карты.
function architectureModel(o){
  const {kind,arch,age,source}=o,image=frame(source),paint=materials(image,arch,age);
  const faces=[],east=arch==='F',south=arch==='M',west=arch==='W',late=age>=3;
  const roofTile=late?(west&&age===4?'slate':'tile'):'straw';
  const wall=south?(late?'stone':'plaster'):age===4?'stone':'plaster';
  function face(a,b,c,d,m,light=1){
    const w=distance(a,b),h=distance(a,d);
    assert(typeof m==='number'||typeof m==='function'||typeof m==='string',kind);
    faces.push({p:[a,b,c,d],uv,sample:(u,v)=>shade(paint(m,w*u,h*v),light*1.09)});
  }
  // Развёртка по двум фасадам изометрического кадра. На обратных сторонах
  // повторяется противоположный фасад с той же высотой рядов кладки.
  function facade(axis,radius,width,z,h,m){
    if(kind!=='WCTW'||width<33||h<14)return m;
    return (u,v)=>{
      const t=(axis?1:-1)*(u-width/2);
      const x=floor(-image.dx+(axis?-1:1)*(radius+t));
      const y=floor(-image.dy+(radius-t)/2-z-v);
      const offset=(y*image.w+x)*4,p=image.png.data;
      if(x<0||y<0||x>=image.w||y>=image.h||!p[offset+3])return paint(m,u,v);
      return shade(p.readUIntBE(offset,3),axis?1.23:1.02);
    };
  }
  function block(x,y,z,w,d,h,m,cap=m){
    const l=x-w/2,r=x+w/2,b=y-d/2,f=y+d/2,t=z+h;
    for(const s of signs){
      const i=s<0?l:r,j=s<0?b:f;
      face([i,b,z],[i,f,z],[i,f,t],[i,b,t],facade(0,w/2,d,z,h,m),s<0?.95:1.02);
      face([l,j,z],[r,j,z],[r,j,t],[l,j,t],facade(1,d/2,w,z,h,m),s<0?1:.84);
    }
    face([l,b,t],[r,b,t],[r,f,t],[l,f,t],cap,1.13);
  }
  function roundWall(x,y,z,r,h,m,end=r,n=16){
    const point=(a,R,H)=>[x+cos(a)*R,y+sin(a)*R,H];
    for(let i=0;i<n;i++){
      const a=(i-.5)*2*PI/n,b=(i+.5)*2*PI/n;
      const c=point(b,end,z+h),d=point(a,end,z+h);
      face(point(a,r,z),point(b,r,z),c,d,m,.88+.22*cos(a+.45));
      if(end)face(d,c,[x,y,z+h],[x,y,z+h],m,1.07);
    }
  }
  function dome(x,y,z,r,m='tile'){
    for(let i=0;i<6;i++){
      const a=i*PI/12,b=(i+1)*PI/12;
      roundWall(x,y,z+r*sin(a),r*cos(a),r*(sin(b)-sin(a)),m,i===5?0:r*cos(b));
    }
    roundWall(x,y,z+r,1.5,5,'gold',0,6);
  }
  function roof(x,y,z,w,d,h,m=roofTile,curve=east){
    const over=curve?6:3;
    w+=over*2;d+=over*2;
    const ridge=w*(curve?.8:.94)*.5;
    for(const s of signs){
      const a=[x-w/2,y+s*d/2,z],b=[x+w/2,y+s*d/2,z];
      const p=[x-ridge,y,z+h],q=[x+ridge,y,z+h];
      const l=[x-w*.44,y+s*d*.28,z+h*.31],r=[x+w*.44,y+s*d*.28,z+h*.31];
      if(curve){
        face(a,b,r,l,m,s>0?.86:1.15);
        face(l,r,q,p,m,s>0?.81:1.04);
        for(const t of signs){
          const corner=[x+t*(w/2+5),y+s*(d/2+4),z+7];
          const e=t>0?b:a,f=t>0?r:l;
          face(e,corner,f,f,m);
          face(e,f,t>0?q:p,[x+t*ridge,y,z],'wood');
        }
      }else face(a,b,q,p,m,s>0?.87:1.22);
      const e=x+s*ridge;
      face([e,y-d/2,z],[e,y+d/2,z],[e,y,z+h],[e,y,z+h],wall,.91);
      block(e,y,z,2,2,h,'wood');
      block(e,y,z,3,d,2,'wood');
      for(const t of signs){
        const ax=e+s*1.1,ay=y+t*d/2;
        face([ax,ay,z],[ax,y,z+h],[ax,y,z+h-3],[ax,ay,z-3],'wood');
      }
      block(x,y+s*d/2,z-2,w,2,3,'wood');
    }
    block(x,y,z+h-1,ridge*2+4,3,3,'wood');
    if(curve)for(const s of signs)block(x+s*(ridge+2),y,z+h,2,3,5,'wood');
  }
  function opening(x,y,z,w,h,m='glass',axis=0){
    const box=(u,v,a,b,mat)=>block(x+(axis?u:0),y+(axis?0:u),z+v,axis?a:2,axis?2:a,b,mat);
    box(0,0,w,h-w*.45,m);
    for(let i=-3;i<=3;i++){
      const t=i/3.5,dh=w*.45*Math.sqrt(1-t*t);
      box(t*w*.5,h-w*.45-.1,w/7+.1,dh+.1,m);
    }
  }
  function windows(x,y,z,w,d,h,count,door=false){
    for(const s of signs)for(let j=0;j<count;j++){
      const t=(j+.5)/count-.5;
      for(const axis of [0,1]){
        const isDoor=door&&j===floor(count/2)&&s===1;
        const X=x+(axis?w*t:s*w/2),Y=y+(axis?s*d/2:d*t);
        const width=min(isDoor?14:6,(axis?w:d)*.64/count);
        const H=isDoor?h*.79:min(h*.5,14),Z=z+(isDoor?0:h*.32);
        block(X,Y,Z,axis?width:1.3,axis?1.3:width,H,isDoor?'wood':'glass');
        block(X,Y,Z+H,axis?width+2:2,axis?2:width+2,2,'wood');
        if(!isDoor)block(X,Y,Z,axis?1:1.6,axis?1.6:1,H,'wood');
      }
    }
  }
  function rail(x,y,z,w,d){
    for(const h of [2,8])block(x,y,z+h,w,d,1.2,'wood');
    const n=Math.ceil(max(w,d)/11);
    for(let j=0;j<=n;j++)block(x+w*(j/n-.5),y+d*(j/n-.5),z,1.5,1.5,10,'wood');
  }
  function stairs(x,y,z,h,width,n=9){
    for(let i=0;i<n;i++)block(x+3*i,y,z,3.2,width,h*(n-i)/n,'stone');
  }
  function terrace(x,y,z,w,d){
    block(x,y,z,w+4,d+4,3,'stone','plaster');
    for(const s of signs){
      block(x+s*w/2,y,z+3,2,d+2,4,wall);
      block(x,y+s*d/2,z+3,w,2,4,wall);
    }
  }
  function hall(x,y,z,w,d,h,covered=true){
    block(x,y,z,w,d,h,wall);
    block(x,y,z,w+2,d+2,5,'stone');
    block(x,y,z+5,w+2,d+2,2,'team');
    if(!south&&age<4){
      for(const s of signs)for(const t of signs)block(x+s*w/2,y+t*d/2,z,3,3,h,'wood');
      block(x,y,z+h-3,w+2,d+2,3,'wood');
      for(let i=1;i<4;i++)for(const s of signs){
        block(x+s*w/2,y+d*(i/4-.5),z+6,2,2,h-6,'wood');
        block(x+w*(i/4-.5),y+s*d/2,z+6,2,2,h-6,'wood');
      }
      if(h>35)block(x,y,z+h*.5,w+2,d+2,2,'wood');
    }
    windows(x,y,z,w,d,h,max(1,round(w/24)),true);
    if(covered){
      if(south)terrace(x,y,z+h,w,d);
      else roof(x,y,z+h,w,d,min(38,d*.48));
    }
  }
  function awning(x,y,z,w,d,m='awning'){
    face([x,y-w/2,z],[x,y+w/2,z],[x+d,y+w/2,z-6],[x+d,y-w/2,z-6],m);
    block(x+d,y,z-9,1.5,w,3,m);
  }
  function house(){
    if(south){
      hall(-6,-7,0,72,64,34,false);
      terrace(-6,-7,34,72,64);
      hall(-16,-13,37,47,48,32);
      stairs(8,29,0,36,13,11);
      hall(18,-32,0,32,21,21,false);
      awning(34,-32,22,24,11,late?'tile':'awning');
      if(!late)awning(8,-13,63,20,9);
      else rail(9,-13,40,2,43);
    }else{
      const h=east?37:late?52:43;
      hall(-12,-8,0,66,53,h);
      if(!east)block(-37,3,h-6,9,10,35,'stone','shadow');
      const depth=east?24:17;
      for(const s of signs)block(20+depth,s*21-8,0,3,3,h*.58,'wood');
      awning(20,-8,h*.58+6,58,depth,roofTile);
      if(east){
        block(32,-8,0,26,51,8,'wood');
        rail(42,-8,8,2,50);
        for(let i=-2;i<=2;i++)block(-12+i*13,-8,h+24,2,13,3,'wood');
        stairs(25,6,0,9,12,5);
      }else{
        block(-6,28,0,33,22,h*.55,wall);
        roof(-6,28,h*.55,33,22,13);
        roundWall(29,30,0,8,10,'stone',8,10);
        if(late){
          for(const s of signs)block(29+s*7,30,10,2,2,13,'wood');
          roof(29,30,23,17,17,7);
        }
      }
    }
    for(const s of signs)roundWall(39,s*35,0,4,8,'wood',4,8);
  }

  function merlons(x,y,z,r,roundTower){
    for(let i=0;i<16;i++){
      const a=i*PI/8,side=roundTower?r:r/max(abs(cos(a)),abs(sin(a)));
      block(x+cos(a)*side,y+sin(a)*side,z,6,6,8,'stone');
    }
  }
  function tower(){
    const height=-image.dy-14,top=height-(south&&late?61:32);
    const shaft=top-40,octagon=west;
    if(octagon){
      roundWall(0,0,0,22,shaft,'stone',19,8);
      for(let i=0;i<8;i++){
        const a=i*PI/4;
        block(18*cos(a),18*sin(a),0,4,4,shaft,'stone');
      }
    }else{
      block(0,0,0,41,41,shaft,age===1&&east?'wood':'stone');
      const levels=age===1?2:3;
      for(let i=0;i<levels;i++){
        const z=i*shaft/levels;
        block(0,0,z,44,44,4,i?'stone':'team');
        for(const s of signs)for(const t of signs)block(s*20,t*20,z,4,4,shaft/levels,'stone');
        if(i>0&&south)for(const s of signs)for(const offset of [-9,9]){
          opening(s*20,offset,z+7,9,shaft/levels-12);
          opening(offset,s*20,z+7,9,shaft/levels-12,'glass',1);
        }
        if(east&&i>0)hall(0,0,z,42,42,shaft/levels,false);
      }
    }
    for(const s of signs){
      block(s*20,0,shaft*.47,2,4,15,'glass');
      block(0,s*20,shaft*.47,4,2,15,'glass');
    }
    block(21,0,0,8,16,22,'wood');
    opening(25,0,0,10,18);
    if(age>1)roof(24,0,22,10,19,8);
    if(octagon){
      roundWall(0,0,shaft-4,21,10,'stone',30,8);
      roundWall(0,0,shaft+6,30,30,late?'stone':'wood',30,8);
      roundWall(0,0,shaft+6,31,4,'team',31,8);
      roundWall(0,0,top-4,34,35,late?'slate':roofTile,0,8);
    }else{
      hall(0,0,shaft,52,52,39,false);
      if(south){
        terrace(0,0,top-3,54,54);
        if(age===1)for(const s of signs)awning(s*26,0,top,48,s*9);
        else{
          roundWall(0,0,top,42,13,'tile',24,4);
          roundWall(0,0,top+13,19,late?24:6,'stone',19,8);
          if(late)roundWall(0,0,top+15,20,4,'team',20,8);
          dome(0,0,top+(late?37:19),19,late?'tile':'plaster');
        }
      }else roof(0,0,top,56,54,age===1?20:32,age===4?'slate':roofTile);
    }
    for(const s of signs)for(const axis of [0,1]){
      if(west)block(axis?0:27*s,axis?27*s:0,shaft+13,axis?18:3,axis?3:18,16,'glass');
      if(age===4){
        const t=axis?[0,1]:[1,0];
        block(t[0]*29*s,t[1]*29*s,shaft+14,axis?6:22,axis?22:6,6,'iron');
        block(t[0]*40*s,t[1]*40*s,shaft+13,axis?8:2,axis?2:8,8,'shadow');
      }
    }
  }
  function castle(){
    if(east){
      block(0,0,0,174,174,47,'stone');
      for(let i=0;i<3;i++){
        const w=166-i*35,d=163-i*50,z=47+i*69;
        hall(0,0,z,w,d,57,false);
        block(0,0,z+13,w+18,d+18,4,'wood');
        for(const s of signs){
          rail(s*(w/2+6),0,z+17,2,d+13);
          rail(0,s*(d/2+6),z+17,w+13,2);
        }
        roof(0,0,z+57,w+18,d+16,i===2?52:29,'tile');
      }
      opening(84,0,48,24,38,'wood');
      stairs(84,0,0,48,27,14);
      return;
    }
    const r=south?28:23,span=65,base=south?132:140;
    for(const s of signs){
      block(0,s*span,0,2*span,22,base,'stone');
      block(-span,s*31,0,20,64,base,'stone');
      block(span,s*45,0,24,46,base,'stone');
      block(0,s*span,base-12,2*span,24,4,'team');
      block(-span,0,base-12,22,2*span,4,'team');
      block(span,0,base-12,26,2*span,4,'team');
      for(const i of [-28,0,28]){
        opening(i,s*(span+11),base-56,7,20,'glass',1);
        opening(-span-10,i,base-56,7,20);
      }
      for(let i=-4;i<=4;i++){
        block(i*12,s*(span+9),base,8,5,8,'stone');
        block(-span-8,i*12,base,5,8,8,'stone');
      }
    }
    block(span,0,67,25,52,base-67,'stone');
    for(let j=-6;j<=6;j++){
      const z=43+24*Math.sqrt(1-(j/6.5)**2);
      block(span,j*3.6,z,25,3.7,68-z,'stone');
      block(span-10,j*3.6,0,2,2,z,'iron');
    }
    block(0,0,0,117,116,base-9,'stone','slate');
    for(const s of signs)for(const t of signs){
      const x=s*span,y=t*span,h=south?(s===t?172:219):s===t?160:184;
      const curved=south||s<0&&t>0;
      if(curved){
        roundWall(x,y,0,r+5,35,'stone',r,18);
        for(let i=0;i<10;i++){
          const a=i*PI/5;
          block(x+r*cos(a),y+r*sin(a),0,6,6,34,'stone');
        }
        roundWall(x,y,35,r,h-35,'stone',r,18);
        roundWall(x,y,h-12,r+1,5,'team',r+1,18);
        roundWall(x,y,h-7,r+2,7,'stone',r+2,18);
      }else{
        block(x,y,0,r*2,r*2,h,'stone');
        block(x,y,h-14,2*r+6,2*r+6,14,'stone');
        for(const a of signs)for(const b of signs)block(x+r*a,y+r*b,0,7,7,h-10,'stone');
      }
      merlons(x,y,h,r,curved);
      for(let z=42;z<h-16;z+=45)for(const a of signs){
        opening(x+r*a,y,z,5,15);
        opening(x,y+r*a,z,5,15,'glass',1);
      }
    }
    if(!south){
      block(-34,-6,base-9,75,116,36,'stone');
      roof(-34,-6,base+27,75,116,18,'slate');
    }
  }
  function posts(x,y,z,w,d,h,m='wood'){
    const n=Math.ceil(w/26),k=Math.ceil(d/26);
    for(const s of signs){
      for(let i=0;i<=n;i++)block(x+w*(i/n-.5),y+s*d/2,z,4,4,h,m);
      for(let i=1;i<k;i++)block(x+s*w/2,y+d*(i/k-.5),z,4,4,h,m);
    }
    block(x,y,z+h-3,w+6,d+6,4,m);
  }
  function stores(x,y,z=0){
    for(const s of signs){
      roundWall(x,y+6*s,z,6,13,'wood',6,8);
      for(const h of [2,10])roundWall(x,y+6*s,z+h,6.4,1.6,'iron',6.4,8);
    }
    block(x-12,y,z,13,17,14,'wood');
    block(x-12,y,z+2,14,18,2,'iron');
  }
  function banner(x,y,z){
    block(x,y,z,2,2,40,'wood');
    for(const s of signs){
      const h=z+31+s*3;
      face([x,y,h],[x+10,y+2,h+2],[x+10,y+2,h+8],[x,y,h+6],s>0?'team':'cloth');
      face([x+10,y+2,h+2],[x+20,y-2,h+1],[x+20,y-2,h+7],[x+10,y+2,h+8],s>0?'team':'cloth');
    }
  }
  function military(){
    const h=late?58:44;
    if(kind==='ARRG'){
      hall(-30,12,0,60,93,h);
      hall(-39,-45,0,44,39,h+35);
      if(south)stairs(-16,-43,0,45,18,13);
      for(let i=0;i<4;i++){
        const x=7+16*i,y=-52;
        block(x,y,0,15,4,28,'wood');
        face([x-7,y+3,5],[x+7,y+3,5],[x+7,y+3,19],[x-7,y+3,19],
          (u,v)=>[0xb82712,0xf7bc43,0x4d3325,0xe7bb64,0x895b36][min(4,floor(hypot(u-7,v-7)/1.8))]);
      }
      posts(33,44,0,57,30,24);
      awning(0,44,31,38,65,roofTile);
      banner(-21,-26,h+35);
    }else if(kind==='BRKS'){
      block(0,0,0,125,125,36,'stone','wood');
      hall(-31,0,36,61,121,h);
      for(const s of signs){
        rail(31,s*61,36,60,1);
        block(62,42*s,0,6,41,47,south?'stone':'wood');
        block(64,21*s,0,8,8,53,'stone');
      }
      block(64,0,35,8,41,11,'wood');
      opening(63,0,0,35,35);
      stairs(1,36,36,18,19);
      banner(62,-20,53);
      stores(25,-35,36);
    }else{
      hall(-29,0,0,62,113,h);
      posts(31,0,0,54,112,34);
      awning(0,0,41,119,63,south?'awning':roofTile);
      for(let j=-2;j<=2;j++){
        const y=j*22;
        block(31,y,0,46,3,18,'wood');
        block(13,y+9,0,15,16,9,'straw');
        if(j<2)rail(56,y+11,0,1,21);
      }
      block(20,-62,0,42,11,8,'wood');
      block(20,-62,8,40,9,1,'water');
    }
  }
  function workshop(){
    const smith=kind==='BLAC',trade=kind==='TDWS',w=smith?39:55;
    hall(-w*.5,-5,0,w+8,smith?73:111,late?52:36);
    const y=smith?-20:-36;
    posts(w/2,y,0,w-4,34,27);
    awning(0,y,34,42,w+4,late?'tile':roofTile);
    stores(w-10,9);
    if(smith){
      block(19,y,0,21,23,24,'stone');
      block(20,y,22,13,13,40,'stone');
      block(20,y,61,17,17,4,'slate','shadow');
      opening(30,y,1,15,17,0xae3914);
      opening(31,y,2,10,10,0xffad2a);
      block(33,y,0,9,17,2,'iron');
    }else if(trade){
      for(let i=-1;i<=1;i++)stores(23+i*17,43,0);
      banner(0,45,60);
    }else{
      hall(30,40,0,52,34,35);
      opening(57,40,0,20,29,'wood');
      for(const s of signs){
        block(22,8*s,8,43,3,4,'wood');
        for(const offset of [0,24]){
          const x=12+offset,y=s*12;
          for(let j=0;j<12;j++){
            const a=j*PI/6;
            block(x+cos(a)*10,y,10+sin(a)*10,5.4,3,5.4,'iron');
          }
          block(x,y,2,2,2,17,'wood');
          block(x,y,10,17,2,2,'wood');
        }
      }
    }
  }
  function market(){
    const h=late?71:55;
    hall(-38,0,0,50,116,h);
    if(south){
      stairs(-12,-42,0,h,16,17);
      if(late)dome(-38,22,h+3,20,age===4?'gold':'plaster');
    }
    if(age===4)hall(-38,-37,h,35,36,32);
    for(const s of signs)for(let i=0;i<2;i++){
      const x=8+i*35,y=49*s;
      posts(x,y,0,30,28,27);
      if(south&&!late)awning(x-16,y,33,32,34);
      else roof(x,y,27,30,28,10);
      block(x,y,0,28,18,10,'wood');
      for(let j=-2;j<=2;j++)for(let k=-1;k<=1;k++)
        roundWall(x+j*5,y+k*5,10,2.7,4,[0xc85222,0xf4b224,0x879533,0x932820][i+1+s],1.5,5);
    }
    stores(0,1);
    banner(-14,55,h);
  }
  function minaret(x,y,z,h){
    roundWall(x,y,z,10,h-52,'stone',6,8);
    roundWall(x,y,z+h-52,6,6,'stone',12,8);
    roundWall(x,y,z+h-46,12,5,'team',12,8);
    roundWall(x,y,z+h-41,7,15,'plaster',6,8);
    roundWall(x,y,z+h-26,9,26,'slate',0,8);
  }
  function monastery(){
    if(south){
      hall(-10,0,0,88,112,67);
      roundWall(-10,0,70,30,24,'stone');
      roundWall(-10,0,91,31,5,'team');
      dome(-10,0,96,30,'plaster');
      for(const s of signs)minaret(48,s*53,0,150);
      block(39,0,0,19,47,80,'stone');
      opening(49,0,0,35,65);
      opening(50,0,0,25,46,'wood');
    }else if(east){
      posts(0,0,0,104,98,30);
      hall(-8,0,30,76,89,46);
      stairs(39,0,0,31,39);
      for(const s of signs)rail(0,s*49,30,104,1);
      for(let i=-2;i<=2;i++)block(i*15,0,112,3,21,4,'wood');
    }else{
      hall(0,0,0,106,80,85);
      hall(37,0,71,41,46,55,false);
      merlons(37,0,126,21,false);
      roundWall(37,0,126,23,35,'slate',0,8);
      for(const s of signs)for(let i=-2;i<=2;i++){
        opening(i*20,41*s,16,13,53,i%2?'glass':0x324573,1);
        block(i*20-9,41*s,0,5,12,74,'stone');
      }
      opening(54,0,0,22,43,'wood');
    }
  }
  function civic(){
    const central=kind==='RTWC';
    if(central){
      const m=late?'stone':'wood';
      posts(0,0,0,61,62,50,m);
      hall(0,0,50,70,70,age===4?63:47);
      if(east&&late)roof(0,0,85,81,81,23);
      if(south&&age===2)for(const s of signs)awning(35*s,0,88,59,s*12);
      for(const s of signs){
        const x=-23,y=56*s;
        posts(x,y,0,79,29,28,m);
        if(south)terrace(x,y,28,84,31);
        else roof(x,y,28,84,28,17);
        rail(x,69*s,0,78,1);
        stores(1,y);
      }
      roundWall(19,0,21,11,17,'gold',4,8);
      block(19,0,36,3,3,15,'iron');
      banner(0,0,south?100:126);
    }else{
      const h=age===4?77:60;
      hall(-28,0,0,64,112,h);
      for(const s of signs){
        const x=36,y=45*s;
        posts(x,y,0,49,32,34,'stone');
        if(south)terrace(x,y,34,49,32);
        else hall(x,y,34,49,32,18);
        if(s===1&&age===4)hall(x,y,south?37:51,32,32,39);
      }
      if(south)hall(-28,0,h,50,67,29);
      if(east&&age===4)roof(-28,0,h+34,54,64,33);
      block(38,0,0,24,24,7,'stone');
      roundWall(38,0,7,10,18,'stone',5,8);
      roundWall(38,0,25,10,8,'plaster',4,8);
      roundWall(38,0,33,4,12,'plaster',0,8);
    }
  }
  function dock(){
    for(const s of signs)for(let j=-2;j<=2;j++){
      block(s*43,j*21,-12,5,5,36,'wood');
      block(j*21,s*43,-12,5,5,36,'wood');
    }
    block(0,0,6,89,89,5,'wood');
    for(let j=-5;j<=5;j++)block(j*8,0,11,7.6,88,2,late?'stone':'wood');
    hall(-14,-9,13,48,52,late?49:35);
    if(!late)awning(10,-10,40,36,16,south?'awning':roofTile);
    for(const s of signs)stores(33,s*24,13);
    if(kind==='PORT'){
      banner(43,-43,24);
      banner(-43,43,24);
      block(0,40,14,88,4,4,'team');
      if(south)dome(-15,-10,64,16,'plaster');
      else posts(-16,29,13,44,22,30);
    }
  }
  function camp(){
    if(kind==='MINE'){
      posts(-12,0,0,48,61,28);
      roof(-12,0,28,50,62,south?22:east?7:13,south?'awning':east?'straw':'wood');
      block(-36,0,0,3,62,28,'wood');
      for(let i=0;i<17;i++){
        const x=26+11*sin(i*2.3),y=i*4-32;
        roundWall(x,y,0,8,6+i%4*3,i%4?'stone':'slate',4,5);
      }
      stores(7,19);
    }else{
      const h=east?58:south?45:49;
      block(-14,-6,0,6,6,h,'wood');
      block(5,-6,h-2,64,4,4,'wood');
      block(35,-6,14,1,1,h-15,'iron');
      block(35,-6,13,5,4,3,'iron');
      for(const s of signs){
        const x=-14+s*4;
        face([x,-6,18],[35,-6,h-2],[31,-6,h-2],[x,-6,23],'wood');
        block(-14,s*21,0,54,9,7,'wood');
        for(let i=0;i<4;i++)block(-16,s*(i*8+7),7,45+i*3,7,7,'wood');
        if(east)rail(-15,s*34,0,56,2);
      }
      for(let i=0;i<3;i++)block(-16,16,14+i*3,42,20,2,'straw');
      block(-14,-6,17,20,18,11,'team','wood');
    }
  }
  function mill(){
    if(south){
      posts(0,0,0,78,79,35,'stone');
      hall(-17,0,36,40,76,late?44:35);
      for(const s of signs)rail(22,s*39,36,38,1);
      roundWall(21,0,36,16,16,late?'stone':'plaster');
      roundWall(21,0,52,16,2,'slate');
      roundWall(21,0,54,15,5,'stone');
      block(21,0,59,5,5,6,'wood');
      block(21,11,63,3,32,4,'wood');
      if(!late)awning(3,9,66,37,11);
      return;
    }
    hall(-10,-10,0,66,65,late?52:38);
    if(!east){
      posts(-9,-9,39,38,38,61);
      if(late)hall(-9,-9,55,38,38,44,false);
      roof(-9,-9,100,41,41,21);
    }else rail(19,-9,6,1,58);
    const hub=east?[29,29,27]:[24,24,77],first=faces.length;
    // Ось совпадает с (1,1,0) в POV. Вертикаль в проекции карты сжата.
    const p=(a,r,t,d)=>[hub[0]+(r*cos(a)-t*sin(a)+d)*Math.SQRT1_2,
      hub[1]+(-r*cos(a)+t*sin(a)+d)*Math.SQRT1_2,hub[2]+(r*sin(a)+t*cos(a))*Math.sqrt(1.5)];
    const plate=(a,r,R,t,T,d,m)=>face(p(a,r,t,d),p(a,R,t,d),p(a,R,T,d),p(a,r,T,d),m);
    for(let i=0;i<(east?16:4);i++){
      const a=i*(east?PI/8:PI/2);
      if(east){
        for(const d of [-7,7]){
          plate(a,17,20,-4,4,d,'wood');
          if(i%2===0)plate(a,0,18,-1,1,d,'wood');
        }
        face(p(a,17,0,-8),p(a,21,0,-8),p(a,21,0,8),p(a,17,0,8),'wood');
      }else{
        plate(a,0,52,-2,2,0,'wood');
        plate(a,15,51,2,13,0,'cloth');
        for(let j=15;j<52;j+=6)plate(a,j,j+1,1,14,1,'wood');
      }
      plate(a,-3,3,-3,3,2,'iron');
      if(i<4)face(p(a,-2,-2,-34),p(a,2,-2,-34),p(a,2,-2,2),p(a,-2,-2,2),'wood');
    }
    for(const f of faces.slice(first)){
      f.assembly='rotor';
      f.hub=hub;
    }
  }
  function district(){
    switch(kind){
      case 'ARRG':case 'BRKS':case 'STBL':return military();
      case 'BLAC':case 'TDWS':case 'SIWS':return workshop();
      case 'MRKT':return market();
      case 'CRCH':return monastery();
      case 'UNIV':case 'RTWC':return civic();
      case 'PORT':case 'DOCK':return dock();
      case 'SMIL':case 'MINE':return camp();
      case 'MILL':return mill();
      case 'WNDR':return wonder();
      default:throw Error('Unknown building '+kind);
    }
  }
  function wonder(){
    function spire(x,y,z,r,h,tip){
      roundWall(x,y,z,r,h,'stone',r,8);
      roundWall(x,y,z+h-7,r+2,7,'stone',r+2,8);
      roundWall(x,y,z+h,r+3,tip,'slate',0,8);
      for(const s of signs){
        opening(x+s*r*.93,y,z+h-39,r*.5,26);
        opening(x,y+s*r*.93,z+h-39,r*.5,26,'glass',1);
      }
    }
    function nave(x,y,z,w,d,h){
      block(x,y,z,w,d,h,'stone');
      roof(x,y,z+h,w,d,58,'slate',false);
      for(const s of signs)for(let i=-3;i<=3;i++){
        const cx=x+i*w/7,cy=y+s*d/2;
        opening(cx,cy,z+22,12,h-35,i%2?'glass':0x425686,1);
        block(cx-9,cy,z,6,19,h*.82,'stone');
        block(cx-9,cy+s*7,z,8,17,h*.44,'stone');
      }
      opening(x+w/2,y,z,24,62,'wood');
    }
    function drum(z,r,h,m='stone'){
      roundWall(0,0,z,r,h,m,r,16);
      roundWall(0,0,z+h-5,r+2,5,'team',r+2,16);
      for(let i=0;i<16;i++){
        const a=i*PI/8;
        block(r*cos(a),r*sin(a),z,6,6,h,'plaster');
      }
    }
    block(0,0,0,190,190,6,'stone');
    switch(source){
      case 3535: // Ротонда
        drum(6,86,71);
        for(let i=0;i<8;i++){
          const a=i*PI/4;
          roundWall(76*cos(a),76*sin(a),6,14,54,'slate',14,8);
        }
        drum(77,61,45);
        dome(0,0,122,60,'straw');
        stairs(80,0,0,17,35,6);
        break;
      case 3536: // Ставкирка
      case 3537: {
        const japan=source===3537;
        for(let i=0;i<3;i++){
          const z=6+i*(japan?66:86),w=163-i*(japan?32:53),d=w-8,h=japan?48:54;
          block(0,0,z,w,d,h,japan?'plaster':'wood');
          windows(0,0,z,w,d,h,max(2,round(w/22)),true);
          block(0,0,z+8,w+4,d+4,4,'team');
          for(const s of signs)for(const t of signs)block(s*w/2,t*d/2,z,5,5,h+7,'wood');
          roof(0,0,z+h,w,d,japan?49:76,japan?'slate':'wood',japan);
        }
        if(!japan)spire(0,0,286,16,38,54);
        break;
      }
      case 3538:
        block(0,0,6,179,174,43,'stone');
        nave(0,0,49,133,83,160);
        for(const s of signs){
          block(61,58*s,49,44,44,174,'stone');
          merlons(61,58*s,223,20,false);
          opening(83,58*s,135,14,63);
          spire(-61,s*56,49,20,126,40);
        }
        break;
      case 3539:
      case 3546:{
        const china=source===3546;
        for(let i=0;i<3;i++){
          const z=6+i*53,r=78-i*(china?14:21);
          drum(z,r,38,china?'wood':'straw');
          roundWall(0,0,z+38,r+13,13,china?'slate':'straw',r-12,24);
          roundWall(0,0,z+51,r-12,i===2?39:17,china?'slate':'gold',i===2?0:r*.6,24);
        }
        roundWall(0,0,202,5,21,'gold',0,8);
        break;
      }
      case 3540:
        block(0,0,6,172,172,163,'stone');
        for(const s of signs)for(const t of signs){
          roundWall(s*76,t*76,169,9,16,'plaster');
          dome(s*76,t*76,185,9,'team');
        }
        for(const s of signs){
          for(let i=-4;i<=4;i++){
            block(s*86,i*19,6,6,6,166,'stone');
            for(let j=0;j<3;j++)opening(i*18,s*86,13+46*j,10,33,'glass',1);
          }
          opening(s*89,0,6,57,131,'slate');
          opening(s*90,0,6,43,100,0xb17c43);
          opening(s*91,0,6,25,60,'wood');
        }
        dome(0,0,169,72,'straw');
        break;
      case 3541:
        nave(-5,0,6,157,112,168);
        for(const s of signs){
          spire(63,s*42,6,23,221,129);
          for(let i=-3;i<=2;i++)spire(i*22,s*74,6,7,112,39);
        }
        opening(74,0,78,32,54,0x3e5382);
        break;
      case 3542:
        posts(0,0,6,178,178,43,'stone');
        for(const s of signs){
          block(0,88*s,49,181,6,9,'stone');
          block(88*s,0,49,6,181,9,'stone');
        }
        roundWall(0,0,6,58,179,'stone',12,32);
        for(let i=0;i<144;i++){
          const a=i*PI/18,r=58-46*i/144;
          block(r*cos(a),r*sin(a),6+i*1.22,15,15,6,'stone');
        }
        roundWall(0,0,182,12,21,'stone');
        dome(0,0,203,12,'team');
        break;
      case 3543:
      case 3545:{
        const turks=source===3543;
        block(0,0,6,154,151,74,'stone');
        windows(0,0,6,154,151,74,9,true);
        drum(80,62,46);
        dome(0,0,126,60,'slate');
        for(const s of signs){
          for(const t of signs){
            if(turks)minaret(81*s,81*t,6,336);
            else block(61*s,55*t,6,38,44,80,'stone');
          }
          for(const i of [-1,0,1]){
            const x=i*48,y=s*64;
            roundWall(x,y,49,24,38,'stone');
            dome(x,y,87,24,'slate');
          }
          if(!turks)for(let i=-2;i<=2;i++)block(79*s,i*28,6,14,8,68,'stone');
        }
        break;
      }
      case 3544:
        nave(0,0,6,149,95,118);
        spire(0,0,116,37,102,106);
        for(const s of signs)for(const t of signs)spire(s*63,t*57,6,21,182,66);
        break;
      default:throw Error('Unknown wonder '+source);
    }
  }
  if(kind==='HOUS')house();
  else if(kind==='WCTW')tower();
  else if(kind==='CSTL')castle();
  else district();
  assert(faces.length,'Empty building '+source);
  return {faces};
}

module.exports={architecturalVariants,architectureModel};
