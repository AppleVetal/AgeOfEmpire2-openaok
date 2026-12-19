"use strict";
const PI=Math.PI,sin=Math.sin,cos=Math.cos,hypot=Math.hypot,clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),rad=t=>t*PI/180;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=p=>mul(p,1/(hypot(...p)||1));
function rng(seed){return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}}
const tx=(id,r,w=0,h=0,gain=1,under=0x7f7562)=>({id,r:r.length===4?[r[0],r[3],r[2],r[3],r[2],r[1],r[0],r[1]]:r,w,h,gain,under});
const base={
 stone:tx(82,[223,263,258,263,258,214,223,214],.597,.832,1.067), ash:tx(82,[223,259,246,259,246,240,223,240],.387,.34,1.28),
 block:tx(82,[333,312,355,301,355,264,333,275],.415,.69,.84),
 dark:tx(82,[90,220,111,208,111,152,90,164],.45,1.1,1.45), deck:tx(82,[222,265,259,265,259,234,222,234],.75,.619,1.12),
 golden:tx(104,[150,24,172,49],.34,.37), slate:tx(79,[64,49,82,37,90,46,70,58],.319,.241,1.15),
 clay:tx(464,[75,80,132,53,120,32,63,60],.936,.401,.941),straw:tx(109,[130,38,191,9,210,17,148,47],1.21,.352,.889),
 wood:tx(68,[93,79,118,86],.427,.133,1.09), plank:tx(68,[93,79,118,86],.396,.12,.865),
 wall:tx(79,[66,116,84,106,84,90,66,101],.3,.26,1.18),
 line:tx(82,[282,197,316,180,316,169,282,186],.65,.19,1.32,0x24479b),
 ivy:tx(79,[79,198,90,212],.18,.24,1.23,0x346231),
 sand:tx(689,[278,150,301,179],.65,.7,1.05), canvas:tx(624,[51,110,68,140],.32,.5),
 flag:0x214bc6, blue:0x203889,gold:0xe1ac48,beam:0x55371e,iron:0x393634,void:0x211a15,
 lit:0xee9b35,glass:0x292526, window:0x291c12, trim:0x97633c
};
function geometry(o,b){
 const faces=[],M={...base},random=rng(o.id*229),S=[-1,1],up=[0,0,1];
 const local=(r,w,h,k,t)=>tx(o.id,r,w,h,k,t);
 const mat=m=>typeof m==="string"?M[m]:m;
 function tri(p,q,r,material,uv=[[0,0],[1,0],[1,1]],light){
  const m=mat(material),v=cross(sub(q,p),sub(r,p));if(hypot(...v)<.0000001)return;
  let n=norm(v);if(n[2]<-.001)n=mul(n,-1);
  const power=light??(.81+.21*n[2]+.255*dot(n,[.76,-.45,.56]));
  if(!m)throw Error("Материал "+material+" / "+o.id);
  faces.push({p:[p,q,r],m,uv,power});
 }
 function quad(a,b,c,d,material,light){
  const m=mat(material), w=hypot(...sub(b,a)), h=hypot(...sub(d,a)),x=m?.w?w/m.w:1,y=m?.h?h/m.h:1;
  const pad=m?.w?(w-hypot(...sub(d,c)))/2/m.w:0;
  const uv=[[0,0],[x,0],[x-pad,y],[pad,y]];
  tri(a,b,c,m,uv.slice(0,3),light);tri(a,c,d,m,[uv[0],uv[2],uv[3]],light)
 }
 function box(x,y,z,w,d,h,m,top=m){
  let a=[x-w/2,y+d/2,z],c=[x+w/2,y-d/2,z],v=[a,[c[0],a[1],z],c,[a[0],c[1],z]],t=v.map(p=>add(p,[0,0,h]));
  for(let i=0;i<4;i++){let j=(i+1)%4;quad(v[i],v[j],t[j],t[i],Array.isArray(m)?m[i]:m)}
  quad(...t,Array.isArray(top)?top[0]:top)
 }
 function rod(a,c,r,m,n=6){
  let e=norm(sub(c,a)),u=norm(cross(e,Math.abs(e[2])>.95?[0,1,0]:up)),v=cross(u,e);
  const pt=i=>add(mul(u,cos(i*2*PI/n)*r),mul(v,sin(i*2*PI/n)*r));
  for(let i=0;i<n;i++){let p=pt(i),q=pt(i+1);quad(add(a,p),add(a,q),add(c,q),add(c,p),m);tri(add(c,p),add(c,q),c,m)}
 }
 function ring(x,y,z,r,R,h,m,n=16,cap=m,offset=PI/n){
  const pt=(i,rad,u)=>[x+rad*sin(2*PI*i/n-offset),y+rad*cos(2*PI*i/n-offset),z+u];
  for(let i=0;i<n;i++){
   const a=pt(i,r,0),b=pt(i+1,r,0),c=pt(i+1,R,h),d=pt(i,R,h);
   const side=typeof m==='function'?m(i):m;
   if(R<=.0001)tri(a,b,c,side,[[0,0],[1,0],[.5,1]]);
   else quad(a,b,c,d,side);
   if(cap&&R>.0001){
    const cen=[x,y,z+h],t=mat(typeof cap==="function"?cap(i):cap),uv=p=>[.5+(p[0]-x)/(t.w||R*2),.5+(p[1]-y)/(t.h||R*2)];
    tri(d,c,cen,t,[uv(d),uv(c),uv(cen)])
   }
  }
 }
 function roof(x,y,z,w,d,h,m,ridge=.8,edge="beam",dir=0){
  if(dir){let q=w;w=d;d=q}
  const pt=(u,v,t=0)=>[x+(dir?-v:u),y+(dir?u:v),z+t];
  const a=pt(-w/2,d/2),b=pt(w/2,d/2),c=pt(w/2,-d/2),e=pt(-w/2,-d/2),l=pt(-w*ridge/2,0,h),r=pt(w*ridge/2,0,h);
  const s=i=>Array.isArray(m)?m[i]:m;
  box(x,y,z-.05,dir?d:w,dir?w:d,.052,edge);
  function slope(p,q,f,m){
   const matl=mat(m),u=matl.w?hypot(...sub(q,p))/matl.w:1,v=matl.h?hypot(...sub(f,p))/matl.h:1;
   tri(p,q,f,m,[[0,0],[u,0],[u*.5,v]])
  }
  if(ridge){quad(a,b,r,l,s(0));quad(c,e,l,r,s(2));rod(l,r,.036,edge,5)}
  else{slope(a,b,l,s(0));slope(c,e,l,s(2))}
  slope(b,c,r,s(1));slope(e,a,l,s(3));
  if(ridge<.99)for(let [p,q] of [[a,l],[b,r],[c,r],[e,l]])rod(p,q,.016,edge,4)
 }
 function flag(x,y,z,h=.9){
  rod([x,y,z],[x,y,z+h],.019,'beam');ring(x,y,z+h,.045,0,.095,'gold',6);
  let p=[x,y,z+h-.28],q=add(p,[-.24,.05,.04]),r=add(q,[-.31,-.07,-.085]);
  quad(p,q,add(q,[0,0,.235]),add(p,[0,0,.235]),'flag',1.3);tri(q,r,add(q,[0,0,.235]),'flag');
  rod(p,q,.013,'gold',4);rod(q,r,.012,'gold',4)
 }
 // Обрамление арки и проём лежат на передней стене.
 function arch(x,y,z,w,h,m='void',trim='ash',side=1){
  const r=w/2,t=z+h-r,f=y+side*.025;
  box(x,y,z,w,.044,h-r,m);
  const p=(i,k)=>[x+cos(i*PI/10)*r*k,f,t+sin(i*PI/10)*r*k];
  for(let i=0;i<10;i++){
   tri([x,f,t],p(i+1,1),p(i,1),m,undefined,.84);
   quad(p(i,1),p(i+1,1),p(i+1,1.23),p(i,1.23),trim,1.03)
  }
  for(let a of S)box(x+a*.556*w,y,z,.118*w,.085,h-r,trim);
 }
 function vines(x,y,z,h,amount=.26){
  for(let i=0;i<h*31;i++){
   const a=random(),j=random()*PI*2,w=amount*(1-.7*a)*random(),r=.032+random()*.071;
   let p=[x+w*cos(j),y+w*sin(j),z+a*h];
   ring(...p,r,.006,r*1.9,'ivy',4)
  }
 }
 function hatch(x,y,z,w,d){
  box(x,y,z,w,d,.028,'plank');for(let s of S)box(x,y+s*d*.32,z+.028,w,.046,.018,'iron')
 }
 function windows(x,y,z,w,d,n,sz=.14,tall=.28,glass='window',trim='beam'){
  for(let s of S)for(let i=0;i<n;i++){
   const off=(i+.5)/n-.5;
   box(x+off*w,y+s*d/2,z,sz,.036,tall,glass);box(x+s*w/2,y+off*d,z,.036,sz,tall,glass);
   if(b||sz>.17){
    box(x+off*w,y+s*d/2,z-.029,sz+.064,.081,.038,trim);
    box(x+s*w/2,y+off*d,z-.029,.081,sz+.064,.038,trim)
   }
  }
 }
 function crown(x,y,z,w,d,count,stone='stone'){
  box(x,y,z,w+.085,d+.085,.117,'block','deck');
  for(let s of S){
   box(x,y+s*d/2,z+.108,w,.084,.08,stone);box(x+s*w/2,y,z+.108,.084,d,.08,stone);
   for(let i=0;i<count;i++){
    const f=i/(count-1)-.5;
    box(x+f*w*.89,y+s*d/2,z+.145,w/count*.63,.112,.166,stone,'ash');
    if(i&&i<count-1)box(x+s*w/2,y+f*d*.89,z+.145,.112,d/count*.63,.166,stone,'ash')
   }
  }
 }
 function castle(){
  const right=local([326,314,357,298,357,139,326,154],0,0,1.18),front=local([20,331,67,354,67,259,20,236],0,0,2.25);
  const slab=local([327,315,356,300,356,135,327,150],.659,3.12,1.15),wall=b?'block':slab;
  box(0,.14,0,3.9,4.03,.085,'ash','deck');
  function square(x,y,h,w,entry){
   const a=w*.5+.014;
   box(x,y,0,w+.14,w+.14,.38,'stone');
   box(x,y,.36,w,w,h-.47,b?'stone':[front,right,slab,right]);
   box(x,y,h-.32,w+.08,w+.08,.154,'line');
   for(let s of S)for(let t of S){
    box(x+s*(a-.066),y+t*(a-.066),h-.52,.118,.118,.35,'dark');
    if(b)box(x+s*(a-.074),y+t*(a-.074),.21,.166,.166,h-.62,'block')
   }
   crown(x,y,h-.13,w+.095,w+.095,3);
   if(b)hatch(x,y,h+.005,.36,.37);
   windows(x,y,h-.95,w,w,1,.067,.305,'void','block');
   if(entry){
    arch(x,y+a+.028,.01,w*.53,.97,'void','block');
    for(let i=0;i<4;i++)box(x,y+a+.048,.09+i*.099,w*.49,.067,.045,'wood')
   }
  }
  for(let s of S){
   box(s*1.46,0,0,.48,2.68,2.89,wall);
   box(s*1.46,0,2.71,.52,2.68,.15,'line');crown(s*1.46,0,2.87,.49,2.54,7);
   box(0,s*1.18,0,2.91,.44,3.08,wall);
   if(s<0){
    for(let t of S){
     box(.745*t,-1.425,0,.206,.192,2.896,'stone');
     box(.745*t,-1.467,0,.271,.229,.454,'ash')
    }
    if(b){box(0,-1.451,1.149,.407,.056,1.195,'flag');box(0,-1.488,1.432,.422,.044,.079,'gold');box(0,-1.491,2.309,.552,.051,.053,'wood')}
   }
   box(0,s*1.18,2.91,2.95,.49,.149,'line');crown(0,s*1.18,3.025,2.86,.5,7);
   for(let i=-1;i<=1;i++){
    box(s*1.703,i*.515,1.59,.032,.082,.32,'window');
    box(i*.52,s*1.407,2.25,.091,.041,.33,'window')
   }
   square(s*1.43,-1.19,3.99,.81);
   square(s*.96,2.07,2.36,.97,true);
   box(s*.96,1.58,.02,.82,.68,1.97,'dark','deck')
  }
  square(-1.44,1.21,3.91,.84);
  const x=1.405,y=1.19,h=3.97;
  ring(x,y,0,.73,.636,.53,'ash',24);
  ring(x,y,.51,.637,.615,h-.79,b?local([225,262,254,262,254,213,225,213],.534,.836,1.34):local([219,261,258,261,258,203,219,203],.68,1.08,1.13),24);
  ring(x,y,h-.29,.614,.713,.19,'block',24);
  ring(x,y,h-.11,.716,.716,.13,'line',24,'deck');
  for(let i=0;i<14;i++){
   const k=2*PI*i/14,a=sin(k),c=cos(k);
   box(x+a*.635,y+c*.635,h+.015,.149,.149,.214,'stone','ash');
   if(!(i%2))for(let z of [1.11,2.65]){
    box(x+a*.62,y+c*.62,z,.072,.072,.306,'void');
    if(b)box(x+a*.637,y+c*.637,z+.029,.051,.051,.158,'lit')
   }
  }
  box(0,0,0,2.13,1.96,2.84,'dark','deck');
  hatch(-.12,-.27,2.84,1.09,.67);
  arch(0,1.415,.03,.88,1.66,'void','dark');
  box(0,2.09,.062,1.05,1.57,.068,'wood');
  box(0,1.439,.141,.717,.064,.788,'void');
  box(0,1.477,.142,.754,.081,.882,local([90,350,116,337,116,291,90,303],0,0,1.18));
  for(let s of S){
   box(s*.404,1.844,.13,.104,.851,1.53,'dark');
   box(s*.401,2.246,1.045,.136,.131,.175,'iron');box(s*.401,2.247,1.182,.076,.076,.128,'lit')
  }
  if(b)for(let i=-3;i<=3;i++){
   box(i*.106,2.012,1.203,.046,.062,.466,'iron');ring(i*.106,2.012,1.098,.001,.026,.109,'iron',5)
  }
  for(let s of S){rod([s*.445,1.413,1.725],[s*.435,2.574,.17],.022,'iron');box(s*.41,2.13,.134,.044,1.44,.045,'beam')}
  box(0,2.16,1.77,1.05,.16,.135,'wood');
  if(b){
   flag(-1.43,-1.19,4.042,.91);
   for(let s of S){
    box(s*1.728,0,1.53,.056,.388,.95,'flag');
    box(s*1.763,0,1.78,.017,.388,.062,'gold');
    box(s*1.767,0,2.454,.07,.5,.064,'wood')
   }
   hatch(x,y,h+.026,.365,.421)
  }
  for(let s of S){vines(1.743,s*.61,0,b?1.42:.78,.2);vines(s*1.404,2.495,0,.7,.14)}
 }
 function watch(){
  const early=o.id===79||o.id===566, stone=o.id===235||o.id===236, out=o.id===598;
  if(out){
   for(let a of S)for(let c of S){box(a*.33,c*.33,0,.065,.065,1.92,'wood');rod([a*.34,c*.34,.44],[-a*.34,c*.34,1.22],.036,'wood')}
   box(0,0,1.22,.86,.86,.102,'plank');box(0,-.098,1.31,.72,.54,.55,'plank');
   roof(0,0,1.94,1.05,1.02,.293,'straw',b?.91:.55,'flag');ladder(.05,.43,1.31);if(b)flag(-.33,.21,1.95,.56);return
  }
  const f=early?local([21,195,56,212,56,135,21,119],0,0,1.57):local([26,197,54,207,54,143,26,137],0,0,1.4);
  const right=early?local([61,208,96,191,96,116,61,137],0,0,1.34):local([58,221,92,208,92,124,58,139],0,0,1.26);
  const render=early?local([61,121,108,98,108,75,61,97],0,0,1.44):'wall';
  const h=1.77;
  box(0,0,0,.867,.866,.211,'block');
  box(0,0,.172,.756,.756,h-.15,b?'stone':[f,right,right,f]);
  for(let i of S)for(let j of S){
   box(i*.368,j*.368,.066,.083,.083,h-.048,stone?'ash':'beam');
   rod([i*.356,j*.356,h-.48],[i*.51,j*.51,h+.02],.051,stone?'stone':'wood')
  }
  box(0,0,h-.101,.94,.94,.138,stone?'block':'beam');box(0,0,h+.026,1.073,1.073,.079,stone?'ash':'wood');
  box(0,0,h+.092,1.018,1.018,.505,(!b&&early)?render:stone?'ash':early?'wall':'wood');
  for(let s of S){
   for(let t of [-.506,0,.506]){
    box(t,s*.517,h+.067,.046,.052,.574,stone?'block':'beam');box(s*.517,t,h+.067,.052,.046,.574,stone?'block':'beam')
   }
   if(b||stone||!early){
    for(let u of [-.254,.254]){
     arch(u,s*.528,h+.18,.234,.32,'void',stone?'ash':'wood',s);
     box(s*.524,u,h+.17,.029,.238,.31,'void')
    }
   }
  }
  box(0,0,h+.57,1.079,1.079,.09,'window');box(0,0,h+.66,1.118,1.118,.059,'line');
  const A=local([2,50,59,79,59,79,2,50]),B=local([60,79,115,50,115,50,60,79]);
  const tile=early?'slate':stone?'clay':o.id===234?local([41,24,69,46],.43,.34):local([38,19,66,33],.4,.21);
  if(early&&!b){
   const corner=[[-.636,.636,h+.747],[.636,.636,h+.747],[.636,-.636,h+.747],[-.636,-.636,h+.747]],peak=[0,0,h+1.31];
   for(let i=0;i<4;i++){
    const t=i%2?B:A;
    t.r=i%2?[60,79,115,50,87,-12,32,17]:[2,50,59,79,88,17,31,-12];
    tri(corner[i],corner[(i+1)%4],peak,t,[[0,0],[1,0],[.5,1]],1.08);
    rod(corner[i],peak,.017,'beam')
   }
  }else{
   roof(0,0,h+.737,1.289,1.289,.63,tile,0,'beam');
   if(stone){roof(0,0,h+1.003,1.049,1.049,.34,'clay',.9,'beam',1)}
  }
  if(b){ring(0,0,h+1.325,.055,0,.144,'gold',7);windows(0,0,.88,.762,.762,1,.087,.28)}
  arch(0,.405,.014,.26,.549,'window','block');roof(0,.477,.637,.523,.297,.102,'wood',.8);
  vines(.376,.293,0,b?1.57:1.08,.213);vines(-.33,-.34,0,.761,.14)
 }
 function ladder(x,y,h){
  for(let s of S)rod([x+s*.172,y+.245,0],[x+s*.172,y,h+.068],.028,'wood');
  for(let k=.105;k<h;k+=.161)box(x,y+.245*(1-k/h),k,.38,.055,.044,'wood')
 }
 function barrel(x,y,z,r=.136){
  ring(x,y,z,r*.89,r,r*1.32,'wood',9);
  ring(x,y,z+r*1.32,r,r*.89,r*1.16,'wood',9,'plank');
  for(let t of [.38,1.94])ring(x,y,z+t*r,r*.995,r*.995,r*.21,'iron',9,null)
 }
 function stall(x,y,z,w,d,h,m,dir=0){
  for(let i of S)for(let j of S){
   let a=x+i*w*.458,c=y+j*d*.453;
   box(a,c,z,.068,.068,h,'wood');box(a,c,z,.117,.117,.135,'block');
   rod([a,c,z+h-.31],[a-i*.254,c,z+h-.025],.033,'wood',5)
  }
  box(x,y,z+h-.094,w,d,.081,'beam');
  roof(x,y,z+h,w+.205,d+.201,Math.min(d,w)*.303,m,b?.836:.99,'flag',dir)
 }
 function hall(x,y,z,w,d,h,m,door=true,wall='wall',dir=0){
  if(b&&o.id!==109){
   if(Math.max(w,d)>1.4&&!o.name.startsWith('HOUS')&&!o.name.startsWith('BLAC')){
    const px=x+w*.282,py=y-d*.257;
    box(px,py,z+h-.09,.181,.192,.808,'stone');
    box(px,py,z+h+.626,.239,.24,.102,'ash','window')
   }
   for(let s of S)for(let t of S){
    box(x+s*w*.481,y+t*d*.478,z,.118,.113,.384,'block');
    rod([x+s*w*.49,y+t*d*.489,z+h-.349],[x+s*(w*.5+.103),y+t*(d*.5+.119),z+h-.019],.039,'wood',5)
   }
  }
  box(x,y,z,w+.087,d+.087,.206,'stone');box(x,y,z+.19,w,d,h-.19,wall);
  for(let i of S){
   for(let j of S)box(x+i*w*.5,y+j*d*.5,z+.096,.079,.079,h-.079,'beam');
   for(let ht of [.218,h-.113]){
    box(x+i*w/2,y,z+ht,.062,d,.057,'wood');box(x,y+i*d/2,z+ht,w,.062,.057,'wood')
   }
   if(b){
    for(let j of S){
     rod([x+i*(w/2-.03),y+j*(d/2+.028),z+.258],[x+i*w*.255,y+j*(d/2+.028),z+h-.132],.043,'beam',4);
     rod([x+j*(w/2+.028),y+i*d*.5,z+.233],[x+j*(w/2+.028),y+i*d*.226,z+h-.113],.048,'beam',4)
    }
    box(x,y+i*d/2,z+h*.58,w,.048,.038,'beam');
   }
  }
  box(x,y,z+h-.07,w+.095,d+.095,.065,'line');
  windows(x,y,z+h-.482,w,d,w>=2.2?4:2,.164,.263);
  if(door)arch(x,y+d*.5+.033,z,.33,Math.min(h-.055,.763),'plank','beam');
  const roofMat=Array.isArray(m)?m:[m,wall,m,wall];
  roof(x,y,z+h+.035,w+.275,d+.246,Math.min(d,w)*.481,roofMat,.995,'beam',dir);
  if(b){
   for(let s of S){
    const p=dir?[x,y+s*(d/2+.12),z+h+.016]:[x+s*(w/2+.135),y,z+h+.016];
    rod(p,add(p,[0,0,Math.min(d,w)*.481]),.031,'beam')
   }
  }
  if(b)vines(x+w*.5,y+d*.492,z,.64,.16)
 }
 function town(){
  const early=o.id===109,late=o.id===142;
  const tile=early?b?'straw':local([49,151,128,111,103,96,22,136],0,0,.918):o.id===71?local([135,41,165,62],.52,.365,1.36):late?'slate':'clay';
  const tent=early&&!b?[tile,'straw',tile,'straw']:tile;
  for(let i of S){
   stall(i*1.434,.499,0,.912,1.935,.863,tent,1);
   barrel(i*1.346,.884,0);if(b){box(i*1.389,.060,0,.58,.681,.23,'plank');vines(i*1.85,1.352,0,.455,.123)}
   for(let j of S){
    box(i*.789,-.462+j*.685,0,.115,.115,1.099,late?'ash':'wood');
    rod([i*.789,-.462+j*.684,.482],[i*.424,-.462+j*.684,1.01],.053,'wood')
   }
  }
  box(0,-.474,1.018,1.94,1.78,.143,'beam','plank');
  for(let i=-5;i<=5;i++)box(.17*i,-.47,1.16,.159,1.74,.015,tx(68,[20,66,57,74],.588,.128,i%2?1.39:1.22));
  if(early){
   stall(-.295,-.491,1.16,.996,1.779,.919,tent,1);
   for(const s of S)rod([.182,-.49+s*.779,2.073],[.894,-.49+s*.779,1.471],.014,'sand');
   if(b){
    box(.449,-.613,1.164,.313,.419,.28,'wood');
    barrel(.465,-.126,1.166,.093);
    for(const s of S)rod([s*.777,.262,.322],[-s*.775,.262,.996],.042,'beam')
   }
   for(let i of S){
    for(let j=0;j<=8;j++)box(i*.914,-1.28+.209*j,1.15,.05,.056,j%3===0?.604:.386,tx(72,[35,33,53,70],.246,.486,1.29));
    for(let j=0;j<5;j++)box(i*(.214+j*.172),.394,1.15,.066,.056,.466,tx(72,[35,33,53,70],.246,.486,1.33));
    box(i*.914,-.433,1.503,.042,1.698,.062,'wood');
    box(i*.579,.392,1.503,.708,.042,.059,'wood')
   }
   barrel(-.612,-.745,1.16);box(.57,-.711,1.162,.448,.513,.236,'wood')
  }else{
   hall(0,-.466,1.154,1.812,1.668,.924,tile,false,late?'ash':b?'wall':local([199,141,275,106,275,73,199,114],0,0,1.31));
   roof(0,-.466,2.106,2.061,1.988,.758,tile,.942,'beam',1)
  }
  ladder(0,.398,1.166);vines(.79,.236,0,.781);
  if(b){flag(-.527,-.511,1.993,.812);barrel(-.555,-.025,0,.198)}
 }
 function village(){
  const k=o.name.slice(0,4),i=o.id,bar=k==='BRKS',stable=k==='STBL',range=k==='ARRG',forge=k==='BLAC',mill=k==='MILL',school=k==='UNIV',trade=k==='MRKT',siege=k==='SIWS',store=k==='TDWS';
  const straw=[12,70,68].includes(i),thatch=[463,101,103,105,84,87,129,498].includes(i);
  let tile=straw?'straw':thatch?tx(71,[106,127,125,139],.323,.216,1.32):i===137||i===210?'slate':'clay';
  const wall=!b&&straw?'plank':'wall';
  if(k==='HOUS'){
   if(i===70){
    const m=local([16,37,96,2,126,21,57,55],0,0,1.09);
    hall(-.158,-.077,1e-3,1.326,1.446,.69,b?tile:[m,'plank',m,'plank'],false,b?'plank':local([21,80,54,95,54,62,21,46],0,0,1.16),1);
    stall(.491,.333,0,.715,.86,.641,tile,1);
    box(.48,.793,0,.355,.091,.543,'flag');barrel(-.74,.759,0);
    for(let s of S)rod([-.83,s*.67,.668],[-1.095,s*.877,.039],.015,'sand')
   }else{
    const face=i===463?'wall':local([33,115,68,133,68,102,33,85],.72,.636,1.48);
    hall(-.173,-.073,0,1.65,1.486,1.055,b?tile:[tile,'wall',tile,'wall'],true,b?'wall':face,1);
    box(-.385,-.604,.993,.21,.222,.89,'block');box(-.385,-.604,1.851,.265,.265,.09,'ash','void');
    if(i===463)stall(.114,.778,0,.951,.446,.661,tile);
    else{ring(.963,.583,0,.222,.227,.35,'stone',12,'void');stall(.963,.583,.202,.36,.344,.54,'clay')}
    barrel(-.787,.752,0)
   }
   if(b){box(-.394,.815,0,.291,.345,.295,'wood');vines(.682,-.68,0,.96)}return
  }
  if(k==='SMIL'||k==='MINE'){
   if(k==='SMIL'){
    for(let j=-2;j<=2;j++)for(let h=0;h<2;h++)rod([-.925,j*.173+.36,.098+h*.17],[.16,j*.173+.36,.098+h*.17],.09,'wood',9);
    box(.122,-.411,0,.204,.218,1.223,'wood');rod([.13,-.411,.721],[-.616,-.411,1.402],.072,'wood');
    rod([.692,-.411,1.137],[-.96,-.411,1.56],.081,'wood');rod([-.96,-.411,1.56],[-.96,-.411,.541],.019,'beam');
    ring(.125,-.42,1.158,.23,.225,.11,'flag',8);if(b)stall(.511,.313,0,.634,1.013,.909,'straw')
   }else{
    hall(.474,-.341,0,.932,1.067,.771,'straw',true,'plank');stall(-.482,.031,0,.659,.964,.595,'wood');
    for(let j=0;j<25;j++)ring(random()*1.57-.787,.527+random()*.45,0,.17,.083,random()*.356+.108,'stone',6);
    if(b)barrel(.791,.379,0,.189)
   }return
  }
  if(mill&&i===68){hall(0,-.319,0,1.686,.965,.845,'straw',false,'plank');stall(0,.472,0,1.552,.844,.696,'wood');box(0,.475,.745,.79,.775,.107,'golden');barrel(-.781,.633,0);return}
  if(mill){
   box(0,0,0,1.446,1.315,.524,'block');hall(0,-.18,.41,1.258,1.156,1.281,tile);
   stall(.697,0,0,.508,1.497,.831,tile,1);
   const hub=[0,.873,1.536];rod([0,.235,1.536],hub,.087,'wood',9);
   for(let k=0;k<4;k++){
    let a=k*PI/2+(b?.451:.13),v=[cos(a),0,sin(a)],n=[-sin(a),0,cos(a)],tip=add(hub,mul(v,1.218)),root=add(hub,mul(v,.336));
    rod(hub,tip,.042,'wood');quad(root,tip,add(tip,mul(n,.246)),add(root,mul(n,.181)),i===129?'straw':'plank');
    for(let j=0;j<6;j++){let p=add(root,mul(v,j*.17));rod(p,add(p,mul(n,.255)),.016,'beam',4)}
   }return
  }
  if(bar){
   for(let s of S){
    box(s*1.232,0,0,.28,2.64,.934,'stone','wood');
    box(0,s*1.209,0,2.657,.335,.93,'stone','wood');
    for(let j=-6;j<=6;j++){
     box(s*1.298,j*.195,.843,.069,.074,.408,'wood');
     box(j*.195,s*1.299,.843,.069,.076,.408,'wood')
    }
   }
   arch(0,1.384,.017,.631,.841,'void','block');
   if(i===12)stall(0,-.31,.013,1.71,1.095,1.006,'straw');
   else hall(0,-.584,.582,2.415,1.112,1.165,tile);
   if(b)flag(-1.304,1.298,1.067);return
  }
  if(school||trade||siege||store){
   hall(-.288,-.777,0,2.887,1.479,school?1.599:1.299,tile);
   if(school||siege||store){
    hall(1.146,.532,0,1.107,1.546,school?1.264:.954,tile,true,school?'ash':'wall',1);
    if(school){box(-.38,.785,0,.712,.72,.182,'block');ring(-.38,.785,.175,.207,.14,.88,'ash');ring(-.38,.785,1.046,.37,.336,.097,'ash')}
    else for(let n=0;n<8;n++)box(-1.399+n%4*.356,.642+Math.floor(n/4)*.404,0,.327,.369,.265+random()*.181,'wood')
   }
   if(trade||store){
    for(let n=-1;n<=1;n++){
     if(store&&n>0)continue;
     stall(n*1.239,1.063,0,1.04,.864,.855,tile);box(n*1.239,1.323,0,.98,.352,.397,'plank');
     for(let j=0;j<6;j++)ring(n*1.239-.37+.144*j,1.328,.4,.089,.049,.128,['ivy','gold','clay'][n+1],7)
    }
   }
   if(b)flag(.801,-.777,school?2.221:1.936,.894);return
  }
  hall(.054,-.507,0,2.428,1.323,range?1.375:1.075,tile,true,wall);
  if(range){
   ring(-1.021,.402,0,.52,.504,1.876,'plank',8);
   ring(-1.021,.402,1.837,.554,.543,.113,'line',8);
   ring(-1.021,.402,1.94,.706,0,.622,tile,8);
   for(let j=-1;j<=1;j++){
    let x=-.77+j*.403;
    box(x,1.272,0,.047,.047,.742,'wood');
    for(let n=0;n<4;n++)rod([x,1.272,.557],[x,1.31+.01*n,.557],.184-.045*n,['wood','gold','clay','sand'][n],12)
   }stall(.843,.645,0,.847,1.164,.878,tile,1)
  }
  if(forge){
   box(-.759,-.57,0,.378,.42,2.221,'stone');box(-.759,-.57,2.198,.454,.482,.129,'block','void');
   stall(-.572,.641,0,1.342,.824,.764,tile);
   ring(-.918,.976,0,.338,.323,.4,'stone',10,'lit');box(-.205,.792,0,.491,.213,.362,'iron')
  }
  if(stable){stall(0,.53,0,2.646,.998,.891,tile);for(let j=-3;j<=3;j++)box(j*.434,1.121,0,.077,.072,.65,'wood');
   for(let z of [.241,.456])box(0,1.117,z,2.667,.065,.057,'wood')}
  if(b)barrel(1.237,1.232,0,.192)
 }
