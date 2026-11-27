// SPDX-License-Identifier: GPL-3.0-or-later
// Light-space coordinates: project a point along the key light to the floor.
// The highest Y at a light-space texel is the first surface the light meets.
export const SX=.61, SZ=-.47;
let lightScratch=new Float32Array(0);
function cast(batch,map,depth) {
  const {p,i:idx}=batch,{w,h,x0,z0,scale}=map;
  if(lightScratch.length<p.length)lightScratch=new Float32Array(p.length);
  const uv=lightScratch;
  for(let i=0;i<p.length;i+=3){
    const y=p[i+1];uv[i]=(p[i]+SX*y-x0)*scale;uv[i+1]=(p[i+2]+SZ*y-z0)*scale;uv[i+2]=y;
  }
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3,x=uv[a],z=uv[a+1],level=uv[a+2];
    const bx=uv[b]-x,bz=uv[b+1]-z,cx=uv[c]-x,cz=uv[c+1]-z,det=bx*cz-bz*cx;
    if(Math.abs(det)<.00001)continue;
    const loX=Math.max(0,Math.ceil(Math.min(x,x+bx,x+cx))),hiX=Math.min(w-1,Math.floor(Math.max(x,x+bx,x+cx)));
    const loZ=Math.max(0,Math.ceil(Math.min(z,z+bz,z+cz))),hiZ=Math.min(h-1,Math.floor(Math.max(z,z+bz,z+cz)));
    if(hiX<loX||hiZ<loZ)continue;
    const ex=cz/det,ez=-cx/det,fx=-bz/det,fz=bx/det,d1=uv[b+2]-level,d2=uv[c+2]-level;
    for(let v=loZ;v<=hiZ;v++){
      let e=(loX-x)*ex+(v-z)*ez, f=(loX-x)*fx+(v-z)*fz,slot=v*w+loX;
      for(let u=loX;u<=hiX;u++,slot++,e+=ex,f+=fx){
        if(e<-.0001||f<-.0001||e+f>1.0001)continue;
        const y=level+e*d1+f*d2;
        if(y>depth[slot])depth[slot]=y;
      }
    }
  }
}
function contactStamp(mark,map,buffer) {
  const {x,z,rx,rz,yaw,strength}=mark,rect=!!mark.rect;
  const c=Math.cos(yaw),s=Math.sin(yaw),soft=Math.min(.30,.11+.14*Math.min(rx,rz));
  const ex=Math.abs(rx*c)+Math.abs(rz*s)+(rect?soft:0),ez=Math.abs(rx*s)+Math.abs(rz*c)+(rect?soft:0);
  const {scale,x0,z0,w,h}=map;
  const ax=Math.max(0,Math.floor((x-ex-x0)*scale)),bx=Math.min(w-1,Math.ceil((x+ex-x0)*scale));
  const az=Math.max(0,Math.floor((z-ez-z0)*scale)),bz=Math.min(h-1,Math.ceil((z+ez-z0)*scale));
  for(let j=az;j<=bz;j++)for(let i=ax;i<=bx;i++){
    const dx=x0+i/scale-x,dz=z0+j/scale-z,u=dx*c-dz*s,v=dx*s+dz*c;
    const d=rect?Math.hypot(Math.max(0,Math.abs(u)-rx),Math.max(0,Math.abs(v)-rz))/soft:
      Math.sqrt(u*u/(rx*rx)+v*v/(rz*rz));
    if(d>=1)continue;
    const weight=(1-d*d)*(1-d*d)*strength,k=w*j+i;
    buffer[k]=Math.max(buffer[k],Math.round(255*weight));
  }
}

export function makeLight(parts,actors,contacts) {
  let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
  const grow=(x,z)=>{minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z)};
  for(const {p} of parts)for(let i=0;i<p.length;i+=3){
    grow(p[i],p[i+2]);grow(p[i]+p[i+1]*SX,p[i+2]+p[i+1]*SZ);
  }
  for(const a of actors)for(const at of [a.from,a.to]){
    grow(at[0]-.8,at[1]-1.9);grow(at[0]+2.0,at[1]+.8);
  }
  if(minX===Infinity){minX=-1;maxX=1;minZ=-1;maxZ=1}
  minX-=.48;minZ-=.48;maxX+=.48;maxZ+=.48;
  const cell=Math.max(.022,Math.max(maxX-minX,maxZ-minZ)/432),scale=1/cell;
  const w=Math.ceil((maxX-minX)*scale)+5,h=Math.ceil((maxZ-minZ)*scale)+5;
  const map={w,h,x0:minX-2*cell,z0:minZ-2*cell,scale,depth:new Float32Array(w*h).fill(-1e12),ao:new Uint8Array(w*h)};
  for(const b of parts)cast(b,map,map.depth);
  for(const c of contacts)contactStamp(c,map,map.ao);
  return map;
}

export function addToLight(map,parts,contacts) {
  if(!parts.length&&!contacts.length)return map;
  const dynamic={...map,depth:map.depth.slice(),ao:map.ao.slice()};
  for(const p of parts)cast(p,dynamic,dynamic.depth);
  for(const c of contacts)contactStamp(c,dynamic,dynamic.ao);
  return dynamic;
}

// Percentage-closer filtering. Interpolate *comparisons*, not heights, so the
// silhouette of a high beam never becomes a fictitious sloping surface.
function visibility(buffer,index,w,y,fx,fz) {
  const a=buffer[index]>y?1:0,b=buffer[index+1]>y?1:0;
  const c=buffer[index+w]>y?1:0,d=buffer[index+w+1]>y?1:0;
  return (a+(b-a)*fx)*(1-fz)+(c+(d-c)*fx)*fz;
}
export function applyLight(view,rgba,inv,ids,map,scissor=null) {
  const {w,h,eye,ax,az,rows}=view, {scale,depth,ao,w:mw,h:mh}=map;
  const su=(eye[0]+SX*eye[1]-map.x0)*scale,sv=(eye[2]+SZ*eye[1]-map.z0)*scale;
  const du=ax*scale,dv=az*scale,bias=Math.max(.014,1.12/scale);
  const x1=scissor?.[0]??0,y1=scissor?.[1]??0,x2=scissor?.[2]??w-1,y2=scissor?.[3]??h-1;
  for(let sy=y1;sy<=y2;sy++){
    const row=rows[sy],ry=row.ry,floor=row.floor;
    let ru=(row.rx+SX*ry)*scale+x1*du,rv=(row.rz+SZ*ry)*scale+x1*dv;
    for(let px=x1,p=sy*w+x1;px<=x2;px++,p++,ru+=du,rv+=dv){
      if(inv[p]<=0)continue;
      const object=ids[p],t=object?1/inv[p]:floor;
      const u=su+t*ru,v=sv+t*rv;
      if(u<2||u>=mw-3||v<2||v>=mh-3)continue;
      const i=u|0,j=v|0,fx=u-i,fz=v-j,k=j*mw+i,wy=object?eye[1]+t*ry:0,y=wy+bias;
      let occ=visibility(depth,k,mw,y,fx,fz)*.40;
      occ+=.15*(visibility(depth,k-2,mw,y,fx,fz)+visibility(depth,k+2,mw,y,fx,fz)+
        visibility(depth,k-2*mw,mw,y,fx,fz)+visibility(depth,k+2*mw,mw,y,fx,fz));
      let contact=0;
      if(wy<.22){
        // Projected coordinates converge with world XZ at the floor.
        contact=((ao[k]*(1-fx)+ao[k+1]*fx)*(1-fz)+(ao[k+mw]*(1-fx)+ao[k+mw+1]*fx)*fz)*
          Math.max(0,1-Math.max(0,wy)/.22)/255;
      }
      if(occ+contact<.003)continue;
      const a=p*4;
      rgba[a]*=1-.29*occ-.18*contact;rgba[a+1]*=1-.26*occ-.17*contact;rgba[a+2]*=1-.21*occ-.15*contact;
    }
  }
}
