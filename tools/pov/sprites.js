const fs=require("fs"),base=(process.argv[2] || __dirname+"/../../OpenAoK-source/assets")+"/",read=x=>JSON.parse(fs.readFileSync(base+"extracted_data/"+x+".json")),g=read("graphics"),units=read("units"),r=read("rules").units,art=read("buildings").art,media=read("media").graphics,ann=read("annexes.overrides"),ids=Object.keys(r).filter(k=>r[k].type===80&&![11,51,54].includes(r[k].class)&&r[k].stack_unit<0&&(r[k].head_unit<0||r[k].annexes.length)).map(Number);
const {PNG}=require('pngjs'), sharp=require('sharp');
const pal=fs.readFileSync(base+"original/interfac_extracted/50500.bina","utf8").trim().split(/\r?\n/).slice(3).map(s=>s.trim().split(/\s+/).map(Number));
const db=new Map();
for(const name of ["graphics","interfac","terrain"]){
 const b=fs.readFileSync(base+"original/Data/"+name+".drs");
 for(let n=0;n<b.readUInt32LE(56);n++){
  const start=b.readUInt32LE(68+n*12);
  for(let i=0;i<b.readUInt32LE(72+n*12);i++){
   const k=start+i*12,id=b.readUInt32LE(k),a=b.readUInt32LE(k+4);
   if (!db.has(id)) db.set(id,b.subarray(a,a+b.readUInt32LE(k+8)));
  }
 }
}
const cached=new Map()
function frame(id,idx=0){
 const key=id+'-'+idx;if(cached.has(key))return cached.get(key);
 const b=db.get(id);if(!b)return null;
 let p=32+32*Math.min(idx,b.readUInt16LE(4)-1),int=n=>b.readInt32LE(p+n),w=int(16),h=int(20),dx=-int(24),dy=-int(28),head=int(0),edge=int(4);
 if(!w||!h)return null;
 const png=new PNG({width:w,height:h}),data=png.data;
 for(let y=0;y<h;y++){
  let x=b.readUInt16LE(edge+4*y),q=b.readUInt32LE(head+4*y);
  if(x>=w)continue;
  function dot(i,team){
   const j=(y*w+x++)*4,c=pal[team?16+Math.min(7,i):i];
   data[j]=c[0];data[j+1]=c[1];data[j+2]=c[2];data[j+3]=255
  }
  while(q<b.length){
   const op=b[q++],m=op&15;
   if(op===15)break;
   if((op&3)===0){for(let k=op>>2;k>0;k--)dot(b[q++]);continue}
   if((op&3)===1){x+=(op>>2)||b[q++];continue}
   if(m===2||m===3){let cnt=(op>>4)*256+b[q++];if(m===3)x+=cnt;else while(cnt-->0)dot(b[q++]);continue}
   if(m===14){if(op===78||op===110)x++;else if(op===94||op===126)x+=b[q++];else throw Error('extra '+op);continue}
   let count=(op>>4)||b[q++];
   if(m===11)x+=count;
   else if(m===6)while(count-->0)dot(b[q++],true);
   else if(m===7||m===10){let c=b[q++];while(count-->0)dot(c,m===10)}
   else throw Error('command '+op)
  }
 }
 const result={w,h,dx,dy,id,png};cached.set(key,result);return result;
}
function compose(i){
 const u=units[i],parts=[],idle=u.idle_graphic0;
 const alias=Object.keys(g).find(k=>g[idle].name.endsWith("W")&&g[k].name===g[idle].name.slice(0,-1)+"E" && (db.has(g[k].slp_id)||media[k]?.deltas?.length));
 const def=alias||idle;
 function add(id,x=0,y=0){
  const f=frame(id);
  if(f&&f.w>1&&f.h>1)parts.push({...f,dx:f.dx+x,dy:f.dy+y})
 }
 const body=(id,xx=0,yy=0)=>{
  const obj=g[id];if(!obj)return;
  let deltas=media[id]?.deltas||[];
  if(!deltas.some(([d])=>d===-1))deltas=[...deltas,[-1,0,0]];
  for(const [d,x,y] of deltas){
   const sub=d===-1?obj:g[d];if(!sub||sub.layer===5||sub.filename?.includes("N0"))continue;
   add(sub.slp_id,xx+x,yy+y)
  }
 };
 if(ann[i]){
  const ctr=u.name.startsWith('RTWC'),age=Number(u.name.at(-1))||1;
  for(const piece of ann[i]){
   if(piece.shadow)continue;
   const x=Math.round((piece.dx-piece.dy)*48),y=Math.round((piece.dx+piece.dy)*24);
   if(ctr){
    if(piece.unit===618){const a=Object.values(art[i])[0];add(g[(a.E||a['']).body].slp_id,x,y);continue}
    let k=({620:2,619:3})[piece.unit||piece.counterpart]||4;
    if(piece.counterpart)k+=3;
    const p=Object.values(g).find(o=>o.name==='RTWC'+age+'N'+k+(age===1?'G':'E'));
    add(p.slp_id,x,y)
   }else if(piece.unit===i)add(g[def].slp_id,x,y);
   else add(age===3?2403:2391,x,y)
  }
 }else body(def);
 if(i===50)add(15004);
 if(!parts.length)add(g[def].slp_id);
 if(!parts.length)throw Error('no art '+i);
 const x0=Math.min(...parts.map(p=>p.dx)),y0=Math.min(...parts.map(p=>p.dy)), w=Math.max(...parts.map(p=>p.dx+p.w))-x0,h=Math.max(...parts.map(p=>p.dy+p.h))-y0;
 const png=new PNG({width:w,height:h});
 for(const p of parts)for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){
  const j=(y*p.w+x)*4;if(!p.png.data[j+3])continue;
  png.data.writeUInt32LE(p.png.data.readUInt32LE(j),4*((p.dy-y0+y)*w+p.dx-x0+x))
 }
 const img=PNG.sync.write(png);
 return {id:i,name:u.name,w,h,x0,y0,size:r[i].clearance,slp:parts.map(p=>p.id),url:"data:image/png;base64,"+img.toString('base64')}
}
// Базовый слой без тени и анимации флага. У стен каждый ракурс хранится отдельным кадром.
function barrierFrame(id,arch,angle=0){
 const graphic=g[Object.values(art[id])[0][arch].body];
 const image=frame(graphic.slp_id,angle*graphic.frame_count);
 if(!image||angle>=graphic.angle_count)throw Error('Missing barrier frame '+[id,arch,angle]);
 return image;
}
module.exports={frame,barrierFrame,art,graphics:g};
if(require.main===module){
const list=ids.map(compose);
fs.writeFileSync('originals.json',JSON.stringify(list));
const reps=list.filter((o,i)=>list.findIndex(q=>q.url===o.url)===i);
console.log(list.length,reps.length)
console.log(reps.map(o=>o.id+' / '+o.name+' '+o.w+'x'+o.h+' '+o.slp.join(',')).join('\n'));
async function sheet(items,path,cols=6,tw=183,th=156,maxscale=1){
 const pieces=[];
 for(let i=0;i<items.length;i++){
  let o=items[i],s=Math.min((tw-4)/o.w,(th-24)/o.h,maxscale),w=Math.round(s*o.w),h=Math.round(s*o.h);
  let left=(i%cols)*tw,top=Math.floor(i/cols)*th;
  let input=await sharp(Buffer.from(o.url.split(',')[1],'base64')).resize(w,h,{kernel:'nearest'}).png().toBuffer();
  pieces.push({input,left:left+Math.round((tw-w)/2),top:top+th-h-21});
  pieces.push({input:Buffer.from('<svg width="'+tw+'" height="20"><text x="3" y="15" style="font:12px Arial;fill:#fff">'+o.id+' '+o.name+' '+o.w+'x'+o.h+'</text></svg>'),left,top:top+th-20})
 }
 await sharp({create:{width:cols*tw,height:Math.ceil(items.length/cols)*th,channels:3,background:'#556054'}}).composite(pieces).png().toFile(path+'.png');
}
sheet(reps.filter(o=>!o.name.startsWith('GT')&&!o.name.startsWith('BG')&&!o.name.startsWith('YERT')),'refs',7,158,142);
for(const o of list)if([82,79,109,464,104,234,68,70,236,71].includes(o.id))fs.writeFileSync('s'+o.id+'.png',Buffer.from(o.url.split(',')[1],'base64'))
sheet([82,79,109,71,64,72].map(i=>list.find(o=>o.id===i)),'samples',3,410,380,1.55)
sheet([302,303,304,305,2652,2653,2654,2655].map(i=>{let p=frame(i);return {...p,name:'SLP',url:'data:;base64,'+PNG.sync.write(p.png).toString('base64')}}),'styles',4,288,287,1.4)
}
