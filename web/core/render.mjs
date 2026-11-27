// SPDX-License-Identifier: GPL-3.0-or-later
// A deterministic pinhole camera for both the editor and offline frame export.
// No DOM, graphics driver, asset URL, random seed, or wall clock participates.
import { actorAt, boxMesh, instance, mannequin, pigment, yawFrame } from './art.mjs';
import { staticMesh } from './art-glb.mjs';
import { applyLight, addToLight, makeLight } from './art-shadow.mjs';
export { actorAt };

const NEAR=.055, FALLBACK={id:'camera',start:0,eye:[5.8,3.3,7.3],target:[0,1.1,-.6],fov:38};
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const unit=a=>{const d=Math.hypot(...a)||1;return a.map(v=>v/d)};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const LE=new Uint8Array(new Uint32Array([1]).buffer)[0]===1;
const pack=LE?(r,g,b)=>(255<<24)|(b<<16)|(g<<8)|r:(r,g,b)=>(r<<24)|(g<<16)|(b<<8)|255;
export function cameraAt(scene,frame) {
  const shots=scene.shots||[]; let active=shots[0]||FALLBACK;
  for(const s of shots)if(s.start<=frame&&(active.start>frame||s.start>=active.start))active=s;
  return active;
}

const palettes=new Map();
function palette(color) {
  if(palettes.has(color))return palettes.get(color);
  const r=color>>16,g=color>>8&255,b=color&255,lut=new Uint32Array(256);
  for(let i=0;i<256;i++){
    const gain=.58+i*.0029,warm=(i-109)*.036;
    lut[i]=pack(clamp(Math.round(r*gain+warm+2),0,255),clamp(Math.round(g*gain+2),0,255),
      clamp(Math.round(b*gain-warm*.85+3),0,255));
  }
  if(palettes.size>256)palettes.delete(palettes.keys().next().value);
  palettes.set(color,lut);return lut;
}

// The raw buffer is unshadowed and the display buffer is shadowed. An animated
// actor dirties only its own projected region in an otherwise static set.
const stages=[];
function stageFor(scene) {
  const sets=scene.sets||[],actors=scene.actors||[],blobs=sets.map(s=>s.glb);
  const signature=JSON.stringify([sets.map(s=>[s.id,s.position,s.yaw,s.color,s.boxes]),actors.map(a=>[a.id,a.from,a.to,a.yaw,a.color])]);
  let stage=stages.find(s=>s.signature===signature&&blobs.every((b,i)=>s.blobs[i]===b));
  if(stage)return stage;
  const parts=[],contacts=[],ids=[null],moving=[];
  for(const s of sets){
    const slot=ids.push(s.id)-1, [x,y,z]=s.position,angle=s.yaw||0,c=Math.cos(angle),sn=Math.sin(angle);
    if(s.glb){
      const m=staticMesh(s.glb);
      parts.push(instance(m,yawFrame(x,y,z,angle),pigment(s.color,m.color),slot));
    }else for(const b of s.boxes||[]){
      const [bx,by,bz]=b.center,sx=x+c*bx+sn*bz,sy=y+by,sz=z-sn*bx+c*bz;
      parts.push(instance(boxMesh(b.size),yawFrame(sx,sy,sz,angle),pigment(b.color,pigment(s.color)),slot));
      const [w,h,d]=b.size,bottom=sy-h*.5;
      if(bottom<.19&&sy+h*.5>.02&&!(w*d>6&&h<.35))contacts.push({rect:true,x:sx,z:sz,rx:w*.5,rz:d*.5,yaw:angle,strength:.67*(1-clamp(bottom,0,.19)/.23)});
    }
  }
  actors.forEach((a,index)=>{
    const slot=ids.push(a.id)-1;
    if(a.from[0]===a.to[0]&&a.from[1]===a.to[1])mannequin(a,0,scene.frames,slot,parts,contacts);
    else moving.push({index,slot});
  });
  stage={signature,blobs,parts,ids,moving,light:makeLight(parts,actors,contacts),views:new Map()};
  if(stages.length===2)stages.shift();stages.push(stage);return stage;
}

function perspective(camera,w,h){
  const eye=camera.eye,forward=unit(camera.target.map((v,i)=>v-eye[i]));
  const horizontal=Math.hypot(forward[0],forward[2]);
  const right=horizontal>1e-7?[-forward[2]/horizontal,0,forward[0]/horizontal]:[1,0,0];
  const up=cross(right,forward),f=h/(2*Math.tan(clamp(camera.fov,1,165)*Math.PI/360)),ax=right[0]/f,az=right[2]/f;
  const rows=[],x=(.5-w*.5)/f;
  for(let y=0;y<h;y++){
    const v=(h*.5-y-.5)/f,ry=forward[1]+up[1]*v;
    rows.push({ry,rx:forward[0]+right[0]*x+up[0]*v,rz:forward[2]+right[2]*x+up[2]*v,floor:-eye[1]/ry});
  }
  return {w,h,eye:[...eye],forward,right,up,f,rows,ax,az};
}
const film=Uint8Array.from({length:1024},(_,i)=>{
  let a=Math.imul(i^7151,0x45d9f3b);a=Math.imul(a^(a>>>16),0x45d9f3b);return (a^(a>>>16))&255;
});
const line=(v,width)=>Math.max(0,1-Math.abs(v-Math.floor(v+.5))/width);
function ground(view,pixels,depth) {
  const {w,h,eye,ax,az,rows,f}=view;
  for(let j=0;j<h;j++){
    const row=rows[j],t=row.floor,onFloor=t>NEAR&&Number.isFinite(t),dy=(2*j-h)/h;
    let wx=eye[0]+row.rx*t,wz=eye[2]+row.rz*t;
    const dx=ax*t,dz=az*t,near=onFloor?1/(1+t*.033):0;
    const t2=rows[Math.min(j+1,h-1)].floor,footprint=onFloor?Math.min(.7,Math.abs(t)/f+.40*Math.abs(t2-t)):1;
    const thick=Math.max(.010,.70*footprint),fine=Math.max(.012,1.1*footprint);
    const gridGain=near*Math.max(0,1-footprint*2.9),minorGain=gridGain*Math.max(0,1-footprint*8);
    const q=onFloor?1/t:0,sky=clamp(row.ry*1.35,0,1);
    for(let x=0,k=j*w;x<w;x++,k++,wx+=dx,wz+=dz){
      const nx=(2*x-w)/w,vignette=1.8*nx*nx+1.2*dy*dy;
      const grit=(film[(x&31)+((j&31)<<5)]/255-.5)*1.9-vignette;
      let r,g,b;
      if(onFloor){
        // A very fine workshop grid recedes continuously into the atmospheric wash.
        const major=Math.max(line(wx,thick),line(wz,thick));
        const minor=minorGain?Math.max(line(wx*2,fine),line(wz*2,fine)):0;
        const seam=major*gridGain*18+minor*minorGain*4.4;
        const pool=near*6.5/(1+.017*((wx+1)*(wx+1)+(wz-.9)*(wz-.9)));
        const grain=grit+pool-seam;
        r=198-10*near+grain;g=204-15*near+grain;b=192-18*near+grain;
      }else{
        r=198-43*sky+grit;g=204-36*sky+grit;b=192-26*sky+grit;
      }
      pixels[k]=pack(Math.round(r),Math.round(g),Math.round(b));depth[k]=q;
    }
  }
}

function triangle(view,buff,slot,lut,ax,ay,aq,al,bx,by,bq,bl,cx,cy,cq,cl){
  const {w,h}=view,{pixel,depth,id}=buff;
  const x1=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x2=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
  const y1=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y2=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
  if(x2<x1||y2<y1)return;
  bx-=ax;by-=ay;cx-=ax;cy-=ay;
  const d=bx*cy-by*cx;if(Math.abs(d)<1e-8)return;
  const ex=cy/d,ey=-cx/d,fx=-by/d,fy=bx/d,dq1=bq-aq,dq2=cq-aq,dl1=bl-al,dl2=cl-al;
  for(let y=y1;y<=y2;y++){
    let e=(x1+.5-ax)*ex+(y+.5-ay)*ey,t=(x1+.5-ax)*fx+(y+.5-ay)*fy;
    for(let x=x1,p=y*w+x1;x<=x2;x++,p++,e+=ex,t+=fx){
      if(e<-.00001||t<-.00001||e+t>1.00001)continue;
      const q=aq+e*dq1+t*dq2;if(q<=depth[p])continue;
      depth[p]=q;id[p]=slot;pixel[p]=lut[clamp((al+e*dl1+t*dl2+.5)|0,0,255)];
    }
  }
}

let scratch=new Float64Array(0);
function draw(view,buff,batch) {
  const {eye,forward:fwd,right,up,f,w,h}=view,{p,n,i:ix,color,slot}=batch,lut=palette(color);
  const count=p.length/3;if(scratch.length<count*7)scratch=new Float64Array(count*7);
  const o=scratch;
  for(let j=0,k=0;j<p.length;j+=3,k+=7){
    const dx=p[j]-eye[0],dy=p[j+1]-eye[1],dz=p[j+2]-eye[2],x=right[0]*dx+right[2]*dz;
    const y=up[0]*dx+up[1]*dy+up[2]*dz,z=fwd[0]*dx+fwd[1]*dy+fwd[2]*dz;
    const nx=n[j],ny=n[j+1],nz=n[j+2],key=Math.max(0,-.482*nx+.789*ny+.371*nz);
    const bounce=Math.max(0,.72*nx+.42*ny-.35*nz);
    const facing=clamp(-(nx*dx+ny*dy+nz*dz)/(Math.sqrt(dx*dx+dy*dy+dz*dz)||1),0,1);
    const light=80+34*ny+100*key+17*bounce+12*(1-facing)**2-4*Math.max(0,1-p[j+1]*4);
    o[k]=x;o[k+1]=y;o[k+2]=z;o[k+3]=w*.5+f*x/z;o[k+4]=h*.5-f*y/z;o[k+5]=1/z;o[k+6]=light;
  }
  for(let j=0;j<ix.length;j+=3){
    const a=ix[j]*7,b=ix[j+1]*7,c=ix[j+2]*7;
    if(o[a+2]>=NEAR&&o[b+2]>=NEAR&&o[c+2]>=NEAR){
      triangle(view,buff,slot,lut,o[a+3],o[a+4],o[a+5],o[a+6],o[b+3],o[b+4],o[b+5],o[b+6],o[c+3],o[c+4],o[c+5],o[c+6]);
    }else if(o[a+2]>=NEAR||o[b+2]>=NEAR||o[c+2]>=NEAR){
      const ring=[a,b,c],clipped=[];
      for(let j=0;j<3;j++){
        const i=ring[j],v=ring[(j+1)%3],inA=o[i+2]>=NEAR,inB=o[v+2]>=NEAR;
        if(inA)clipped.push([o[i+3],o[i+4],o[i+5],o[i+6]]);
        if(inA!==inB){
          const s=(NEAR-o[i+2])/(o[v+2]-o[i+2]);
          clipped.push([w*.5+f*(o[i]+s*(o[v]-o[i]))/NEAR,h*.5-f*(o[i+1]+s*(o[v+1]-o[i+1]))/NEAR,
            1/NEAR,o[i+6]+s*(o[v+6]-o[i+6])]);
        }
      }
      for(let t=1;t<clipped.length-1;t++)triangle(view,buff,slot,lut,...clipped[0],...clipped[t],...clipped[t+1]);
    }
  }
}
function viewFor(stage,camera,w,h){
  const key=[w,h,...camera.eye,...camera.target,camera.fov].join('/');
  if(stage.views.has(key))return stage.views.get(key);
  const view=perspective(camera,w,h),raw=new Uint8ClampedArray(w*h*4),depth=new Float32Array(w*h),id=new Uint16Array(w*h);
  const pixel=new Uint32Array(raw.buffer);ground(view,pixel,depth);
  for(const b of stage.parts)draw(view,{pixel,depth,id},b);
  const lit=raw.slice();applyLight(view,lit,depth,id,stage.light);
  Object.assign(view,{raw,lit,depth,id});
  if(stage.views.size>=3)stage.views.delete(stage.views.keys().next().value);
  stage.views.set(key,view);return view;
}
function dirtyRect(view,at,cell) {
  const {eye,forward,right,up,w,h,f}=view,margin=.18+4*cell;
  let lx=w,rx=-1,ly=h,ry=-1;
  for(const [x,z] of at)for(const a of [x-.62-margin,x+1.9+margin])for(const b of [-.1,1.93])
    for(const c of [z-1.64-margin,z+.65+margin]){
      const dir=[a-eye[0],b-eye[1],c-eye[2]],depth=dot(forward,dir);
      if(depth<NEAR||eye[1]<0)return [0,0,w-1,h-1];
      const u=w*.5+f*dot(right,dir)/depth,v=h*.5-f*dot(up,dir)/depth;
      lx=Math.min(lx,u);rx=Math.max(rx,u);ly=Math.min(ly,v);ry=Math.max(ry,v);
    }
  return [Math.max(0,Math.floor(lx)-2),Math.max(0,Math.floor(ly)-2),Math.min(w-1,Math.ceil(rx)+2),Math.min(h-1,Math.ceil(ry)+2)];
}
function showSelection(rgba,id,slot,w,h){
  if(slot<1)return;
  for(let y=0;y<h;y++)for(let x=0,p=y*w;x<w;x++,p++){
    if(id[p]!==slot)continue;
    if(x>0&&x+1<w&&y>0&&y+1<h&&id[p-1]===slot&&id[p+1]===slot&&id[p-w]===slot&&id[p+w]===slot)continue;
    const k=p*4;rgba[k]=rgba[k]*.38+237*.62;rgba[k+1]=rgba[k+1]*.38+171*.62;rgba[k+2]=rgba[k+2]*.38+92*.62;
  }
}

export function renderFrame(scene,frame,width,height,options={}) {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||width*height>8294400)throw new RangeError('Invalid frame size');
  const stage=stageFor(scene),camera=options.camera||cameraAt(scene,frame),view=viewFor(stage,camera,width,height);
  const rgba=view.lit.slice(),id=view.id.slice(),parts=[],contacts=[],marks=[];
  for(const {index,slot} of stage.moving){
    const actor=scene.actors[index];mannequin(actor,frame,scene.frames,slot,parts,contacts);
    marks.push(actorAt(actor,frame,scene.frames));
  }
  if(parts.length){
    const rect=dirtyRect(view,marks,1/stage.light.scale);
    if(rect[0]<=rect[2]&&rect[1]<=rect[3]){
      for(let y=rect[1];y<=rect[3];y++){
        const first=(y*width+rect[0])*4,last=(y*width+rect[2]+1)*4;
        rgba.set(view.raw.subarray(first,last),first);
      }
      const depth=view.depth.slice(),pixel=new Uint32Array(rgba.buffer);
      for(const part of parts)draw(view,{pixel,depth,id},part);
      applyLight(view,rgba,depth,id,addToLight(stage.light,parts,contacts),rect);
    }
  }
  if(options.selected)showSelection(rgba,id,stage.ids.indexOf(options.selected),width,height);
  return {rgba,pick(x,y){
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=width||y>=height)return null;
    return stage.ids[id[Math.floor(y)*width+Math.floor(x)]]??null;
  }};
}
