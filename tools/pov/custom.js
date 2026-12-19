// Размеры заданы в координатах исходного растра.
 function landmark(){
  const gate=k.startsWith('GT');
  if(gate){
   const tall=o.name.endsWith('3'),axis=k[2],diag='CD'.includes(axis);
   const d=diag?102:72,h=tall?158:128,w=tall?50:46;
   const t={A:PI/2,B:0,C:-PI/4,D:PI/4}[axis];
   for(const s of S){
    const x=cos(t)*s*d,y=sin(t)*s*d;
    box(x,y,0,w,w,h,'block');
    for(const z of [4,h-46,h-5])box(x,y,z,w+3,w+3,5,z===4?'line':'stone');
    for(const u of S)for(const v of S)box(x+u*(w/2-2),y+v*(w/2-2),6,6,6,h-7,'ash');
    if(tall)crown(x,y,h,w,w,4);
    for(const a of S){
     box(x+a*w/2,y,h,4,w+4,8,'stone');box(x,y+a*w/2,h,w,4,8,'stone')
    }
   }
   const start=faces.length,z=tall?96:89,l=d-w*.43;
   box(0,0,z,2*l,16,29,'block');
   for(const s of S)box(0,s*8,z+23,2*l,3,7,'trim');
   const lift=k[3]==='B'?26:0;
   const bars=tall?7:5;
   for(let i=-bars;i<=bars;i++){
    const x=i*l/(bars+1),H=z-28*(i/(bars+1))**6;
    box(x,0,H,l/(bars+1),15,z-H+1,'stone');
    box(x,0,lift,1.8,2,H-lift,'iron')
   }
   for(let i=lift+7;i<z;i+=11)box(0,0,i,2*l,2,1.9,'iron');
   for(const p of new Set(faces.slice(start).flatMap(f=>f.p))){
    const [x,y]=p;p[0]=x*cos(t)-y*sin(t);p[1]=x*sin(t)+y*cos(t)
   }
   return true
  }
  if(k==='RTWC'){
   const tile=o.id===71?'straw':'clay';
   box(0,0,44,92,92,74,o.id===142?'stone':'wall');
   for(const s of S)for(const t of S)box(s*43,t*43,0,6,6,55,'wood');
   for(let a=0;a<2;a++){
    roof(0,0,115,96,96,43,tile,1,'line',a);
    for(const s of S){
     const x=a?99:0,y=a?0:99;
     roof(x,y,42,a?110:92,a?92:110,25,tile,1,'beam',a);
     for(const v of [53,149])box(a?v:s*43,a?s*43:v,0,4,4,43,'wood')
    }
   }
   return true
  }
  if(o.id===199){
   const p=(d,t)=>[11*cos(t),d,10*sin(t)];
   for(let j=0;j<11;j++){
    const t=j*PI/10;
    rod(p(-16,t),p(16,t),.58,'wood',4);
    if(j)for(let d=-16;d<=16;d+=4)rod(p(d,t),p(d,t-PI/10),Math.abs(d)===16?1.28:.42,Math.abs(d)===16?'line':'beam',4)
   }
   return true
  }
  if(o.id===562){
   const pt=(u,v,z)=>[v-95+z+(u-80)/2,v-95+z-(u-80)/2,z];
   for(let i=0;i<5;i++)rod(pt(3+i*4,88-i*4,6),pt(67+i*4,120-i*4,6),4,'wood',8);
   box(1,0,0,36,38,26,'plank');
   box(7,-4,25,22,18,39,'wood');
   for(let z=26;z<66;z+=6)box(7,-4,z,23,19,2,'beam');
   rod(pt(98,7,78),pt(36,24,78),4,'wood');
   rod(pt(36,24,77),pt(91,52,46),3,'beam');
   rod(pt(36,24,78),pt(36,80,22),.8,'iron');
   for(let i=0;i<6;i++)rod(pt(89+6*i,86-i*3,18),pt(125+6*i,112-i*2,9),4,'plank',4);
   for(let x of [-1,1])rod(pt(80+30*x,121,0),pt(111,77,17),2,'beam');
   return true
  }
  if(o.id===129||o.id===130){
   const late=o.id===130,tile=late?'clay':'straw';
   box(0,0,0,92,94,53,'block');
   box(0,0,51,58,57,99,'wall');
   roof(0,0,150,69,66,38,tile,.94);
   for(const s of S){
    roof(34*s,0,54,39,96,25,tile,.96,'beam',1);
    for(const j of S)box(s*28,j*28,50,4,4,101,'beam')
   }
   const hub=[26,46,116];rod([10,16,116],hub,5,'beam');
   for(let i=0;i<4;i++){
    const a=i*PI/2+(late?-.12:.06),L=i%2?103:90;
    const p=(r,k)=>{const t=(r*cos(a)-k*sin(a))*.707;return [26+t,46-t,116+r*sin(a)+k*cos(a)]};
    rod(hub,p(L,0),3,'beam');
    quad(p(14,-9),p(L,-12),p(L,12),p(14,9),late?'wood':'canvas');
    for(let j=15;j<=L;j+=10)rod(p(j,-11),p(j,11),1.3,'beam')
   }
   return true
  }
  if(o.id===445||o.id===50){
   box(0,0,0,1,1,o.id===445?.15:.01,'sand');return true
  }
  return false
 }
 if(landmark())return faces;
