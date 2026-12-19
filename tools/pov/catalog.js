function church(){
  const mosque=o.id===655,grand=[276,599,445].includes(o.id),golden=o.id===690,stone=grand?'block':tx(104,[133,270,150,262,150,237,133,245],.397,.556,1.073);
  function dome(x,y,z,r,m){
   for(let n=0;n<8;n++){let a=PI*n/16,c=PI*(n+1)/16;ring(x,y,z+sin(a)*r,cos(a)*r,cos(c)*r,(sin(c)-sin(a))*r,m,20,null)}
   ring(x,y,z+r,.055,0,.293,'gold',8)
  }
  if(mosque||golden){
   const tile=golden?tx(690,[205,50,242,72],.47,.31):tx(655,[302,453,335,482],.51,.521,1.4);
   ring(0,0,0,2.34,2.36,.193,'ash',8);ring(0,0,.18,2.187,2.185,1.12,golden?'line':'stone',8);
   ring(0,0,1.23,2.25,2.251,.124,'gold',8,'deck');ring(0,0,1.34,1.246,1.197,.541,'ash',16);
   dome(0,0,1.873,1.203,tile);arch(0,2.04,.026,.761,1.117,'void','ash');
   for(let i=0;i<8;i++){let a=i*PI/4;
    if(mosque){let x=sin(a)*2.25,y=cos(a)*2.25;dome(x*.72,y*.72,1.347,.488,tile);
     if(i%2||b){ring(x,y,0,.18,.11,3.457,'stone');ring(x,y,3.371,.175,.166,.104,'ash');ring(x,y,3.466,.154,0,.987,'slate')}}
    else for(let j=-1;j<=1;j++)ring(2.029*sin(a+j*.19),2.029*cos(a+j*.19),.181,.074,.063,1.07,'ash',7)
   }
   return
  }
  let tile=grand?'slate':'clay';
  box(0,0,0,1.587,2.637,1.33,stone);box(0,-.362,0,2.572,1.24,1.211,stone);
  roof(0,-.362,1.244,2.826,1.39,.63,tile,1,'line');roof(0,0,1.367,1.807,2.747,.742,tile,.992,'line',1);
  box(0,1.333,0,.94,.419,.82,stone);roof(0,1.339,.854,1.079,.613,.405,tile,.98,'line',1);
  arch(0,1.559,.018,.456,.766,'plank','ash');
  for(let s of S){
   arch(s*.579,1.337,.546,.199,.697,'glass','ash');
   for(let j of [-1,0,1]){box(s*.807,.426+j*.409,.241,.046,.195,.794,'glass');
    box(s*.81,.426+j*.409,.523,.07,.211,.046,'gold');box(s*.814,.426+j*.409,.242,.07,.031,.794,'gold')}
   box(s*.772,1.307,0,.132,.155,1.343,'ash')
  }
  ring(0,-.319,1.611,.613,.613,1.065,stone,12);ring(0,-.319,2.583,.644,.644,.135,'line',12);
  for(let j=0;j<12;j++)box(.6*sin(j*PI/6),-.319+.6*cos(j*PI/6),2.023,.117,.116,.458,'glass');
  ring(0,-.319,2.708,.719,0,grand?1.28:.705,grand?'slate':'golden',16);
  const z=grand?3.97:3.39;
  box(0,-.319,z,.051,.049,.335,'gold');box(0,-.319,z+.196,.216,.049,.049,'gold');
  if(grand){
   for(let s of S){
    box(s*1.003,.932,0,.649,.681,2.147,'stone');crown(s*1.003,.932,2.132,.625,.667,3);
    roof(s*1.003,.932,2.383,.797,.814,o.id===445?.731:1.802,'slate',0);
    arch(s*1.003,1.294,1.089,.198,.769)
   }
   if(o.id===599){box(0,0,0,4.7,4.6,.141,'ash','deck');for(let s of S){box(s*2.28,0,0,.154,4.6,.44,'block');box(0,s*2.26,0,4.54,.15,.44,'block')}}
  }else{ring(0,-1.098,0,.634,.634,1.064,stone,12);ring(0,-1.098,1.064,.681,0,.621,'golden',12)}
  if(b)for(let s of S){
   vines(s*.779,1.335,0,.87);vines(s*1.279,-.945,0,.546);
   for(let j of S){
    box(1.254*s,-.348+j*.552,0,.188,.185,1.309,'ash');
    ring(1.254*s,-.348+j*.552,1.295,.159,0,.439,tile,8)
   }
   box(.823*s,.728,0,.184,.166,1.233,'ash')
  }
 }
 function tent(){
  const pav=o.name.startsWith('PAV'),felt=o.id>=716,rb=o.id===719?1.432:1;
  const fiber=pav?'canvas':felt?tx(717,[24,23,54,36],.53,.26):tx(712,[62,35,96,75],.508,.691);
  const cl=pav?i=>i%2?'flag':0xf3f0e9:felt?tx(716,[35,49,58,65],.38,.296):'plank';
  ring(0,0,0,rb,rb*.862,.862,cl,20);
  ring(0,0,.477,rb*.95,rb*.938,.108,'line',20,null);
  ring(0,0,.822,rb*1.032,rb*.117,.684,fiber,20);
  if(o.id===719){ring(0,0,1.035,.69,.69,.368,'sand');ring(0,0,1.391,.811,.194,.433,fiber)}
  box(0,.935,0,.512,.22,.769,'void');stall(0,1.068,0,.528,.354,.788,fiber);
  if(b||pav)flag(0,0,1.506,.583);
  for(let i=1;i<12;i++){let a=PI*i/6;rod([.117*sin(a),.117*cos(a),1.518],[1.05*rb*sin(a),1.05*rb*cos(a),.816],.019,pav?'gold':'beam')}
  if(b){barrel(-.734,.819,0);box(.73,.927,0,.406,.319,.285,'wood')}
 }
 function barrier(){
  const gate=o.name.startsWith('GT'),open=o.name[3]==='B',tall=o.name.endsWith('3');
  if(gate){
   for(let s of S){
    box(s*1.456,0,0,.963,.957,2.053,'stone');box(s*1.456,0,.071,1,1,.096,'line');
    crown(s*1.456,0,2.08,.988,1,3);arch(s*1.456,.496,.865,.194,.584,'void','block');
    if(b)flag(s*1.456,0,2.184,.719)
   }
   box(0,0,1.526,2.067,.52,.378,'block');crown(0,0,1.869,2.069,.495,6);
   for(let j=-5;j<=5;j++){let h=1.45-.333*(j/5)**2;
    box(j*.181,0,h,.193,.548,1.635-h,'block');
    box(j*.181,.051,open?1.06:.094,.046,.046,1.476,'iron');ring(j*.181,.051,open?.947:0,.001,.041,.142,'iron',5)}
   for(let j=0;j<5;j++)box(0,.054,(open?1.16:.146)+j*.275,1.985,.075,.042,'iron');
   return
  }
  if(o.id===72){
   for(let j=-5;j<=5;j++){
    const x=j*.161,h=1.172+random()*.21;
    ring(x,0,0,.087,.077,h,local([35,33,53,70],.246,.486,1.18),6);ring(x,0,h,.078,0,.234,'wood',6)
   }box(0,.075,1.011,1.764,.114,.089,'beam');return
  }
  let h=o.id===208?2.143:tall?1.697:1.311;
  box(0,0,0,1.985,.571,h,'stone');box(0,0,.135,2,.596,.098,'line');crown(0,0,h,2.014,.578,6);
  if(tall||b)for(let j=-1;j<2;j++)arch(j*.603,.292,.533,.252,h-.692,'dark','block')
 }
 function bridge(){
  let broken=o.name[3]==='D',a=o.name[3];
  const p=tx(605,[83,60,129,80],.796,.351),stone=tx(606,[182,115,203,130],.418,.322,1.4);
  const beam=(x,w)=>{box(x,0,.765,w,2.056,.201,stone,p);for(let s of S)box(x,s*.973,.945,w,.137,.188,stone)};
  if(broken){beam(-.964,1.071);beam(.934,1.132)}
  else beam(0,3);
  for(let s of S){
   if(a==='C')continue;
   for(let j of S)box(s*1.267,j*.784,0,.383,.427,.777,stone);
   if(b||a==='B')for(let j of S)box(s*.503,j*.784,0,.236,.315,.77,stone)
  }
 }
 function misc(){
  if([689,696].includes(o.id)){
   const n=b?18:o.id===696?4:1;
   for(let j=0;j<n;j++){
    const p=2*(1-j/n),q=b?p:2*(1-(j+1)/n),z=j*2.851/n,w=2.851/n;
    const a=[[-p,p,z],[p,p,z],[p,-p,z],[-p,-p,z]],c=[[-q,q,z+w],[q,q,z+w],[q,-q,z+w],[-q,-q,z+w]];
    for(let i=0;i<4;i++)quad(a[i],a[(i+1)%4],c[(i+1)%4],c[i],'sand');
    if(b)quad(...c,'sand')
   }return
  }
  if(o.id===345){
   for(let j=0;j<6;j++){box(j*.389-1,-1,0,.399,.277,1.31-j*.149,'block');box(-1,j*.377-.842,0,.279,.396,1.127-j*.137,'block')}
   for(let j=0;j<63;j++)ring(random()*2.36-1.18,random()*2.29-1.1,0,.116+random()*.211,.067,.038+random()*.387,j%3?'ash':'stone',5);
   if(b)vines(-.866,-.81,0,1.421,.329);return
  }
  if(o.id===50){
   const soil=local([49,2,93,25,48,46,4,25],1.02,1.02);
   box(0,0,0,3,3,.062,'wood',soil);
   for(let j=-6;j<=6;j++)box(j*.224,0,.059,.124,2.921,.059,soil);
   if(b)for(let s of S)box(s*1.45,0,.059,.072,2.977,.101,'wood');return
  }
  const trap=o.id===199;
  box(0,0,.046,2.964,2.843,.086,0x467687);
  if(trap){
   for(let j=-2;j<=2;j++){
    for(let k=0;k<8;k++){let t=k*PI/8,q=t+PI/8;rod([cos(t)*.44,j*.41,.137+sin(t)*.44],[cos(q)*.44,j*.41,.137+sin(q)*.44],.033,j%2?'wood':'flag')}
    rod([.442,j*.41,.13],[-.442,j*.41,.13],.037,'wood')
   }
   for(let j=-3;j<=3;j++)box(.43*sin(j*.447),0,.137+.43*cos(.447*j),.044,1.688,.049,'beam');return
  }
  box(0,0,.219,2.56,2.46,.188,'plank');
  for(let i of [-1,0,1])for(let j of S)ring(i*1.214,j*1.169,.103,.117,.115,.634,'wood',8);
  hall(-.216,-.371,.391,1.71,1.225,.927,o.id===45?'straw':o.id===133?'slate':'clay',true,o.id===45?'plank':'wall');
  for(let j=0;j<4;j++)barrel(-.856+j*.318,.827,.411);
  if(b||o.id===446){flag(1.116,-.806,.441,1.797);rod([1.116,-.806,2.074],[1.116,.608,1.732],.055,'wood');rod([1.116,.608,1.732],[1.116,.608,.768],.015,'iron')}
 }
 const k=o.name.slice(0,4);
 if(k==='CSTL')castle();
 else if(k==='RTWC')town();
 else if(['WCTW','HTAT','HTOF'].includes(k))watch();
 else if(['CRCH','CATH','WNDR','MSQU','SPEC','HDOR'].includes(k))church();
 else if(k.startsWith('GT')||['WALL','TWAL'].includes(k))barrier();
 else if(k.startsWith('BG'))bridge();
 else if(k.startsWith('PAV')||k==='YERT')tent();
 else if(['ARRG','BRKS','SIWS','TDWS','HOUS','MRKT','SMIL','MINE','UNIV','STBL','BLAC','MILL'].includes(k))village();
 else misc();
 // Единый дополнительный конструктивный акцент детализированной версии.
 if(b){
  if(k.startsWith('BG')){for(let s of S)for(let t of S)ring(s*1.428,t*.982,.956,.111,.097,.419,'block',8)}
  if(o.id===72||o.id===199)for(let s of S)box(s*(o.id===72?.733:.415),0,0,.14,.205,o.id===72?1.167:.884,'wood');
  if(o.id===68||o.id===12)for(let s of S)barrel(s*.57,1.017,0,.124)
  if(o.id===155)flag(-.81,0,1.762,.641);
  if(k==='DOCK'||k==='PORT'){
   for(let s of S){box(s*1.34,.321,.22,.484,1.266,.176,'plank');barrel(s*1.37,.667,.401,.124)}
   for(let j=-2;j<=2;j++)box(j*.213,1.32,.197,.191,.645,.14,'wood')
  }
  if(k==='YERT'||k.startsWith('PAV')){
   for(let s of S)for(let j of S){
    rod([s*.673,j*.671,.826],[s*.963,j*.961,.039],.017,'sand',4);
    rod([s*.963,j*.961,.01],[s*.963,j*.961,.145],.04,'wood',6)
   }
  }
  if(o.id===690)for(let s of S){box(s*.461,2.079,.217,.132,.166,1.1,'gold');ring(s*.462,2.079,1.302,.112,0,.17,'golden')}
 }
 const rot=k.startsWith("GT")?({A:0,B:PI/2,C:PI/4,D:-PI/4})[k[2]]:k.startsWith("BGA")?PI/2:0;
 if(rot){
  const seen=new Set();
  for(const f of faces)for(const p of f.p)if(!seen.has(p)){seen.add(p);const [x,y]=p;p[0]=x*cos(rot)-y*sin(rot);p[1]=x*sin(rot)+y*cos(rot)}
 }
 return faces
}
