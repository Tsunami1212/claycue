// SPDX-License-Identifier: GPL-3.0-or-later
import { inspectGLB } from './scene.mjs';

// An open project has embedded, static geometry only. Never resolve an asset URL.
const decoded = new Map();
export function staticMesh(encoded) {
  const previous=decoded.get(encoded);
  if (previous) return previous;
  inspectGLB(encoded);
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const data=new DataView(bytes.buffer),jl=data.getUint32(12,true),bin=28+jl;
  const json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jl)));
  const [pos,idx]=json.accessors, v=json.bufferViews;
  const p0=bin+(v[pos.bufferView].byteOffset||0),i0=bin+(v[idx.bufferView].byteOffset||0);
  const input=new Float32Array(pos.count*3);
  for(let i=0;i<input.length;i++) input[i]=data.getFloat32(p0+4*i,true);
  const points=[],normals=[],indices=[],groups=Array.from({length:pos.count},()=>[]);
  // Flat box corners keep a crease; neighbouring faces on a cylinder get a
  // continuous normal. Cap groups per vertex so eccentric meshes stay bounded.
  for(let i=0;i<idx.count;i+=3) {
    const a=data.getUint16(i0+2*i,true),b=data.getUint16(i0+2*i+2,true),c=data.getUint16(i0+2*i+4,true);
    const x1=input[3*b]-input[3*a],y1=input[3*b+1]-input[3*a+1],z1=input[3*b+2]-input[3*a+2];
    const x2=input[3*c]-input[3*a],y2=input[3*c+1]-input[3*a+1],z2=input[3*c+2]-input[3*a+2];
    let nx=y1*z2-z1*y2,ny=z1*x2-x1*z2,nz=x1*y2-y1*x2;const length=Math.hypot(nx,ny,nz);
    if(length<1e-12) continue;
    nx/=length;ny/=length;nz/=length;
    for(const vert of [a,b,c]) {
      const at=groups[vert];let match=at.find(g=>g.x*nx+g.y*ny+g.z*nz>.78);
      if(!match){
        match={vert:points.length/3,x:nx,y:ny,z:nz};
        points.push(input[3*vert],input[3*vert+1],input[3*vert+2]);normals.push(0,0,0);
        if(at.length<12) at.push(match);
      }
      const j=3*match.vert;normals[j]+=nx;normals[j+1]+=ny;normals[j+2]+=nz;indices.push(match.vert);
    }
  }
  for(let i=0;i<normals.length;i+=3) {
    const d=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;
    normals[i]/=d;normals[i+1]/=d;normals[i+2]/=d;
  }
  const factor=json.materials?.[0]?.pbrMetallicRoughness?.baseColorFactor||[.64,.67,.61];
  const color=factor.slice(0,3).reduce((acc,k)=> (acc<<8)|Math.round(255*Math.max(0,Math.min(1,k))),0);
  const result={p:new Float32Array(points),n:new Float32Array(normals),i:new Uint32Array(indices),color};
  if(decoded.size>=20)decoded.delete(decoded.keys().next().value);
  decoded.set(encoded,result);return result;
}
