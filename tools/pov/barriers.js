// Координаты модели в пикселях изометрии. Один шаг по оси карты равен 48.
const {barrierFrame}=require('./sprites');

// В младших 16 битах остаётся тип здания, затем идут буква стиля и признак башни.
function barrierVariants(item){
  const wall=item.id===117||item.id===155;
  if(!wall&&!/^GT[A-D][AB][23]$/.test(item.name))return [];
  return [...'EFMW'].flatMap(arch=>(wall?[false,true]:[false]).map(post=>{
    const id=item.id|(arch.charCodeAt(0)<<16)|(post?1<<24:0);
    return {...item,id,base:id,unit:item.id,arch,post};
  }));
}

function tint(rgb,factor){
  const channel=n=>Math.min(255,Math.round((n&255)*factor));
  return (channel(rgb>>16)<<16)|(channel(rgb>>8)<<8)|channel(rgb);
}

// Сэмплируем только непрозрачный материал. Кромки и просветы задаёт сама сетка.
function surface(frame){
  const {w,h,png}=frame;
  return (x,y)=>{
    const i=4*(Math.min(h-1,Math.max(0,Math.floor(y)))*w+Math.min(w-1,Math.max(0,Math.floor(x))));
    return png.data[i+3]?png.data.readUIntBE(i,3):null;
  };
}

function barrierModel({unit,arch,post,name}){
  const faces=[],signs=[-1,1],uv=[[0,0],[1,0],[1,1],[0,1]];
  const face=(p,sample)=>faces.push({p,uv,sample});
  const solid=rgb=>()=>rgb;
  const tall=name.endsWith('3');
  // Грани идут попарно вдоль осей. На гранях в тени сохраняем цвет полосы игрока.
  function block(x,y,z,w,d,h,side,top=side){
    const l=x-w/2,r=x+w/2,b=y-d/2,f=y+d/2,t=z+h;
    for(const s of signs){
      const i=s<0?l:r,j=s<0?b:f;
      face([[i,b,z],[i,f,z],[i,f,t],[i,b,t]],side);
      face([[l,j,z],[r,j,z],[r,j,t],[l,j,t]],(u,v)=>tint(side(u,v),.79));
    }
    face([[l,b,t],[r,b,t],[r,f,t],[l,f,t]],top);
  }

  function tower(x,y,frame,flag){
    const pixel=surface(frame),cx=-frame.dx,base=frame.h-2;
    const height=base-frame.w*.46,half=22,ledge=height*.64;
    // Развёртка правого фасада с компенсацией наклона основания в изометрии.
    const facade=(u,z)=>pixel(cx+1+u*(frame.w*.43-2),base-u*frame.w*.215-z);
    const stone=facade(.56,ledge*.48),cap=facade(.3,ledge)??stone;
    function tier(bottom,top,radius){
      const side=(u,v)=>facade(u,bottom+v*(top-bottom))??stone;
      block(x,y,bottom,radius*2,radius*2,top-bottom,side,solid(cap));
    }
    if(flag){
      // У GTAC2 передний угол находится в центре SLP. На смежных гранях
      // высоту считаем от одной линии кладки, включая синюю полосу у земли.
      function course(z,t,r,width){
        for(const s of signs){
          for(const axis of [1,-1]){
            const point=(k,h)=>axis===1?[x+s*r,y+s*k*r,h]:[x+s*k*r,y+s*r,h];
            face([point(1,z),point(-1,z),point(-1,t),point(1,t)],(u,v)=>{
              const offset=1+(width-2)*u;
              const elevation=z+(t-z)*v;
              return pixel(cx+axis*offset,-frame.dy+width/2-offset*.5-elevation)??stone;
            });
          }
        }
        face([[x-r,y-r,t],[x+r,y-r,t],[x+r,y+r,t],[x-r,y+r,t]],solid(cap));
      }
      const width=frame.w/2;
      course(0,12,23,width-5);
      course(12,ledge-3,22.5,width-7);
      course(ledge-3,ledge+5,24,width-1);
      course(ledge+5,height-13,22,width-6);
      course(height-13,height-6,24,width-2);
    }else{
      tier(0,8,half+1);
      tier(8,ledge,half);
      tier(ledge,ledge+5,half+2);
      tier(ledge+5,height-12,half-1);
      tier(height-12,height-6,half+2);
    }
    const crenels=arch==='W'||(arch==='E'&&tall&&!flag)||arch==='F';
    for(const s of signs){
      const rim=(u,v)=>facade(u,height-7+v*5)??cap;
      block(x+s*21,y,height-6,4,46,crenels?4:6,rim,solid(cap));
      block(x,y+s*21,height-6,38,4,crenels?4:6,rim,solid(cap));
      if(crenels){
        for(let i=-1;i<=1;i++){
          block(x+s*21,y+i*18,height-2,5,9,7,rim,solid(cap));
          if(!i)block(x,y+s*21,height-2,9,5,7,rim,solid(cap));
        }
      }
    }
    if(!flag)return;
    block(x,y,height-6,1.4,1.4,41,solid(0x533f2b));
    const edge=(i,z)=>[x+i*6,y-i*4+Math.sin(i*1.7)*2,height+z+Math.sin(i*1.4)*1.4];
    for(let i=0;i<5;i++){
      for(const [z,colour] of [[20,0xf5f0df],[27,0x1832ee]]){
        face([edge(i,z),edge(i+1,z),edge(i+1,z+7),edge(i,z+7)],solid(tint(colour,i%2?.82:1)));
      }
    }
  }

  function wall(){
    if(post){
      tower(0,0,barrierFrame(unit,arch,2),false);
      return;
    }
    const frame=barrierFrame(unit,arch,3),pixel=surface(frame);
    const w=frame.w,h=frame.h,depth=tall?26:20;
    const height=h-depth*.52,stone=pixel(w*.53,h*.63);
    const paint=(u,z)=>pixel(u*(w-1),h-1-z)??stone;
    const coping=(u,v)=>pixel(u*(w-1),h-height+v*3)??stone;
    // Профиль зубцов снимаем по верхней кромке фронтального кадра.
    const profile=Array.from({length:w},(_,i)=>{
      let y=0;
      while(y<14&&pixel(i,y)===null)y++;
      return y>=6?Math.min(y,13):0;
    });
    const floor=height-Math.max(...profile)-8;
    block(0,0,0,depth,48,floor,(u,v)=>paint(u,v*floor),coping);
    for(let i=0;i<w;){
      let j=i+1;
      while(j<w&&profile[j]===profile[i])j++;
      const top=height-profile[i],a=i/w,b=j/w;
      for(const s of signs){
        block(s*(depth/2-1.7),24*(a+b-1),floor,4.5,48*(b-a),top-floor,
          (u,v)=>paint(a+(b-a)*u,floor+v*(top-floor)),coping);
      }
      i=j;
    }
    if(arch==='M'&&!tall){
      for(const s of signs)for(const t of signs){
        block(s*(depth/2+1),t*11.5,0,3.5,9,height-6,
          (u,v)=>paint(.5+t*.24+(u-.5)*.18,v*(height-6)),coping);
      }
    }
  }

  function gate(){
    const axis=name[2],open=name[3]==='B',diagonal=axis==='C'||axis==='D';
    const [dx,dy]={A:[0,1],B:[1,0],C:[1,-1],D:[1,1]}[axis];
    // Башни ворот используют GTAC2 того же стиля, что и арка.
    const pier=barrierFrame(81,arch);
    for(const s of signs)tower(s*72*dx,s*72*dy,pier,true);
    const start=faces.length;
    const frame=barrierFrame(tall?660:659,arch),pixel=surface(frame);
    const span=diagonal?71:51,height=frame.h,depth=9;
    const peak=height-({E:35,F:36,M:25,W:39}[arch]);
    const stone=pixel(frame.w*.46,16),iron=solid(arch==='F'||arch==='M'?0x594633:0x405056);
    const curve=x=>{
      const t=Math.abs(x/span);
      return peak*(arch==='M'?1-.26*t-.62*t**3:.24+.76*Math.sqrt(Math.max(0,1-t*t)));
    };
    const paint=(x,z)=>pixel((.5+x/(2*span))*(frame.w-1),height-z)??stone;
    for(let i=-16;i<16;i++){
      const a=span*i/16,b=span*(i+1)/16,left=curve(a),right=curve(b);
      for(const side of signs){
        const y=side*depth;
        face([[a,y,left],[b,y,right],[b,y,height],[a,y,height]],
          (u,v)=>paint(a+(b-a)*u,(left+(right-left)*u)*(1-v)+height*v));
      }
      face([[a,-depth,left],[b,-depth,right],[b,depth,right],[a,depth,left]],solid(tint(stone,.53)));
    }
    face([[-span,-depth,height],[span,-depth,height],[span,depth,height],[-span,depth,height]],
      (u,v)=>paint((2*u-1)*span,height-4-v*5));
    const bars=diagonal?9:7,lift=open?peak*.89:0;
    for(let i=1-bars;i<bars;i++){
      const x=span*i/bars,h=curve(x);
      if(h>lift)block(x,0,lift,1.6,2,h-lift+1,iron);
    }
    for(let z=lift+7;z<peak;z+=15){
      let i=bars-1;
      while(i>0&&curve(span*i/bars)<z)i--;
      if(i)block(0,0,z,2*span*i/bars+1,2.5,1.4,iron);
    }
    const scale=diagonal?Math.SQRT1_2:1;
    for(const f of faces.slice(start)){
      f.p=f.p.map(([x,y,z])=>[(x*dx-y*dy)*scale,(x*dy+y*dx)*scale,z]);
    }
  }
  if(name.startsWith('GT'))gate();
  else wall();
  return {faces};
}

module.exports={barrierVariants,barrierModel};
