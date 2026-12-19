const fs=require('fs'),{PNG}=require('pngjs'),read=n=>fs.readFileSync(n,'utf8'),save=(n,s)=>fs.writeFileSync(n,s);
const data=JSON.parse(read('originals.json')),maps={},seen=new Map(),fits={},stats=[];
const code=['shapes','catalog','render','sculpt','families'].map(f=>read(f+'.js')).join('\n').replace("const k=o.name.slice(0,4);\n if",m=>m).replace(/( const k=o.name.slice\(0,4\);)(?=\s*if\()/,m=>m+'\n'+read('custom.js')).replace('/* PROJECT */',()=>read('castle-82/project.js'));
const family=new Function(code+';return family')();
const ui=read('ui.js');
new Function('records','images',ui.slice(ui.indexOf('const names='),ui.indexOf('records.sort')))(data,data.map(o=>o.url));
const old={82:['castle-82/fortress','castleData'],79:['tower-79/tower','towerData'],109:['town-109/town','townData'],104:['monastery-104/monastery','monasteryData'],464:['house-464/house','houseData']};
const originals=JSON.parse(read('originals.json'));
for(const o of data){
 o.url=originals.find(a=>a.id===o.id).url;
 const img=PNG.sync.read(Buffer.from(o.url.split(',')[1],'base64'));maps[o.id]={data:img.data,w:o.w,h:o.h}
}
for(const id of Object.keys(old))seen.set(data.find(o=>o.id==id).url,+id);
if(!fs.existsSync('all'))fs.mkdirSync('all');
const refined=require('./review/calibration.json');
const cached=fs.existsSync('all/fit.json')?JSON.parse(read('all/fit.json')):{};
function saveImage(name,d,width,height){save('all/'+name+'.png',PNG.sync.write({width,height,data:Buffer.from(d)}))}
for(const o of data){
 if(!seen.has(o.url))seen.set(o.url,o.id);
 o.base=seen.get(o.url);
 if(o.id!==o.base)continue;
 const src=maps[o.id].data;
 let model,draw;
 if(old[o.id]){
  const [f,g]=old[o.id];const a=new Function(read(f+'.js')+'\n'+read('castle-82/project.js')+';return ['+g+',drawModel]')();model=a[0](0,src);draw=a[1]
 }else{
  const a=family(o,src,maps,refined[o.id]||cached[o.id]);fits[o.id]=a.fit;model=a.get();draw=a.draw
 }
 const d=draw(model,o.w,o.h,{exact:true});
 let both=0,total=0;
 for(let i=3;i<d.length;i+=4){if(src[i]||d[i])total++;if(src[i]&&d[i])both++}
 o.score=+(100*both/total).toFixed(1);stats.push([o.id,o.score,model.faces.length]);
 saveImage(o.id,d,o.w,o.h);
 saveImage(o.id+'b',draw(model,300,260,{yaw:217,tilt:24,ground:false}),300,260);
 console.log(o.id,o.score)
}
save('all/fit.json',JSON.stringify(fits));save('all/scores.json',JSON.stringify(stats));
for(const o of data)o.score=data.find(a=>a.id===o.base).score;
save('all/items.json',JSON.stringify(data.map(({url,...o})=>o)));save('all/engine.js',code)
