function scan(a,b,c,w,h,plot){
 const [x,y]=a,dx=b[0]-x,dy=b[1]-y,ex=c[0]-x,ey=c[1]-y,det=dx*ey-dy*ex;
 if(Math.abs(det)<.001)return;
 const l=Math.max(0,Math.floor(Math.min(x,b[0],c[0]))),r=Math.min(w,Math.ceil(Math.max(x,b[0],c[0]))),
 t=Math.max(0,Math.floor(Math.min(y,b[1],c[1]))),d=Math.min(h,Math.ceil(Math.max(y,b[1],c[1])));
 const u=ey/det,v=-ex/det,p=-dy/det,q=dx/det;
 for(let j=t;j<d;j++){
  let s=(l+.5-x)*u+(j+.5-y)*v,z=(l+.5-x)*p+(j+.5-y)*q;
  for(let i=l;i<r;i++,s+=u,z+=p)if(s>=-.00001&&z>=-.00001&&s+z<=1.00001)plot(j*w+i,1-s-z,s,z)
 }
}
function prepare(faces){
 let top=0,radius=0;
 for(let f of faces)for(let p of f.p){top=Math.max(top,p[2]);radius=Math.max(radius,hypot(p[0],p[1]))}
 const n=432,shadow=new Float32Array(n*n),k=(n-6)/(2*radius+1.36*top),sx=.536,sy=-.392;
 const light=([x,y,z])=>[(x-z*sx)*k+n/2,(y-z*sy)*k+n/2,z];
 for(const f of faces){
  f.sun=f.p.map(light);
  const [a,b,c]=f.sun;
  scan(a,b,c,n,n,(i,l,r,t)=>{const z=a[2]*l+b[2]*r+c[2]*t;if(shadow[i]<z)shadow[i]=z});
 }
 return {faces,radius,top,shadow,k,n};
}
function repeat(t){t=Math.abs(t)%2;return t>1?2-t:t}
function pigment(m,s,t,map){
 if(typeof m==='number')return m;
 const im=map[m.id],p=m.r,u=repeat(s),v=repeat(t);
 const x=((p[0]*(1-u)+p[2]*u)*(1-v)+(p[6]*(1-u)+p[4]*u)*v+.5)|0;
 const y=((p[1]*(1-u)+p[3]*u)*(1-v)+(p[7]*(1-u)+p[5]*u)*v+.5)|0;
 if(x<0||y<0||x>=im.w||y>=im.h)return m.under;
 const i=(y*im.w+x)*4,d=im.data;
 return d[i+3]? (d[i]<<16)|(d[i+1]<<8)|d[i+2]:m.under
}
function render(model,map,w,h,yaw,tilt,zoom=1,frame=null){
 const {faces,radius,top,k,shadow,n}=model;
 const result=new Uint8ClampedArray(4*w*h),depth=new Float32Array(w*h);depth.fill(-1e6);
 const a=rad(yaw),b=rad(tilt),u=sin(a),v=cos(a),c=sin(b),d=cos(b);
 const rot=([x,y,z])=>[x*v-y*u,(x*u+y*v)*c-z*d,(x*u+y*v)*d+z*c];
 const pts=new Map();let left=Infinity,right=-Infinity,up=Infinity,bottom=-Infinity;
 for(const f of faces)for(const p of f.p){
  if(pts.has(p))continue;
  let r=rot(p);pts.set(p,r);
  left=Math.min(left,r[0]);right=Math.max(right,r[0]);up=Math.min(up,r[1]);bottom=Math.max(bottom,r[1])
 }
 if(frame){[left,right,up,bottom]=frame}
 const scale=zoom*Math.min((w*.831)/(right-left),(h*.85)/(bottom-up));
 const midx=w/2-(left+right)*scale/2,midy=h*.49-(up+bottom)*scale/2;
 for(const p of pts.values()){p[0]=midx+p[0]*scale;p[1]=midy+p[1]*scale}
 // Тень на нейтральной подложке, одинаковое направление света на любом ракурсе.
 const zbase=1.5/k;
 for(let y=0;y<h;y++){
  const j=(y-midy)/scale/Math.max(.11,c);
  for(let x=0;x<w;x++){
   const i=(x-midx)/scale,X=i*v+j*u,Y=j*v-i*u;
   const A=Math.floor(X*k+n/2),B=Math.floor(Y*k+n/2);
   let shade=Math.max(0,1-(X*X+Y*Y)/(radius*radius*1.36))*44;
   if(A>=1&&A<n-1&&B>=1&&B<n-1){
    let id=B*n+A;
    shade+=((shadow[id]>0)+(shadow[id+1]>0)+(shadow[id+n]>0)+(shadow[id+n+1]>0))*13*clamp(Math.min(x,w-1-x,y,h-1-y)/(w*.115),0,1);
   }
   if(shade>0){const q=(y*w+x)*4;result[q]=34;result[q+1]=31;result[q+2]=19;result[q+3]=shade}
  }
 }
 for(const f of faces){
  const [P,Q,R]=f.p,[L,T,F]=f.sun,[ta,tb,tc]=f.uv,A=pts.get(P),B=pts.get(Q),C=pts.get(R);
  const pow=f.power*(f.m.gain||1);
  scan(A,B,C,w,h,(i,l,r,t)=>{
   const z=A[2]*l+B[2]*r+C[2]*t;
   if(z<depth[i])return;
   depth[i]=z;
   const x=L[0]*l+T[0]*r+F[0]*t,y=L[1]*l+T[1]*r+F[1]*t,alt=L[2]*l+T[2]*r+F[2]*t;
   const j=(Math.floor(y-.5)*n+Math.floor(x-.5)),e=alt+zbase;
   const dark=(shadow[j]>e)+(shadow[j+1]>e)+(shadow[j+n]>e)+(shadow[j+n+1]>e);
   const s=ta[0]*l+tb[0]*r+tc[0]*t,q=ta[1]*l+tb[1]*r+tc[1]*t;
   const col=pigment(f.m,s,q,map),m=pow*(1-dark*.069)*(.84+.16*Math.min(1,alt*3.8));
   const p=i*4;
   result[p]=(col>>16)*m;result[p+1]=(col>>8&255)*m;result[p+2]=(col&255)*(m+dark*.012);result[p+3]=255
  })
 }
 return result
}
