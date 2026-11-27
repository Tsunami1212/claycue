// SPDX-License-Identifier: GPL-3.0-or-later
// Public project format. Y is up. All portable mesh data travels inside the document.
const fail=m=>{throw new Error(m)};
const need=(v,m)=>{if(!v)fail(m)};
const obj=v=>v!==null && typeof v==='object' && !Array.isArray(v);
const bounded=(v,min,max)=>typeof v==='number' && Number.isFinite(v) && v>=min && v<=max;
const str=(v,n)=>typeof v==='string' && v.trim().length>0 && v.length<=n;
const hex=v=>typeof v==='string' && /^#[a-f\d]{6}$/i.test(v);
const ident=v=>typeof v==='string' && /^[a-z][a-z0-9_-]{0,79}$/i.test(v);
function vec(v,n,min=-1000,max=1000){need(Array.isArray(v)&&v.length===n&&v.every(x=>bounded(x,min,max)),'Invalid metric coordinates');return [...v]}
function keys(v,allowed){need(obj(v)&&Object.keys(v).every(k=>allowed.includes(k)),'Unexpected project fields')}
export function uid(prefix='id'){return prefix+'-'+crypto.randomUUID().slice(0,12)}
export const LIMITS=Object.freeze({actors:12,sets:48,shots:32,frames:480,projectBytes:16*1024*1024,triangles:120000});
const glbMemo=new Map();
export function inspectGLB(encoded){
  need(typeof encoded==='string'&&encoded.length>=80&&encoded.length<=3*1024*1024,'Invalid embedded GLB size');
  if(glbMemo.has(encoded))return glbMemo.get(encoded);
  need(/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)&&encoded.length%4===0,'Invalid mesh encoding');
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),d=new DataView(bytes.buffer);
  need(d.getUint32(0,true)===0x46546c67&&d.getUint32(4,true)===2&&d.getUint32(8,true)===bytes.length&&d.getUint32(16,true)===0x4e4f534a,'Invalid GLB header');
  const jl=d.getUint32(12,true);need(jl>0 && jl<=65536 && jl%4===0 && 28+jl<=bytes.length,'Invalid mesh manifest');
  const j=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,20+jl)));const bin=28+jl;
  need(d.getUint32(24+jl,true)===0x004e4942 && d.getUint32(20+jl,true)===bytes.length-bin,'Invalid GLB binary');
  need(j.asset?.version==='2.0'&&j.scene===0&&j.scenes?.length===1&&j.scenes[0].nodes?.length===1&&j.scenes[0].nodes[0]===0&&j.nodes?.length===1&&j.nodes[0].mesh===0&&Object.keys(j.nodes[0]).every(k=>['name','mesh'].includes(k))&&j.meshes?.length===1&&j.meshes[0].primitives?.length===1&&j.buffers?.length===1&&!('uri' in j.buffers[0])&&j.buffers[0].byteLength<=bytes.length-bin&&j.bufferViews?.length===2&&j.accessors?.length===2&&!['images','textures','animations','skins','extensionsRequired','extensionsUsed'].some(k=>k in j),'Only locally embedded, static ClayCue meshes are supported');
  const prim=j.meshes[0].primitives[0];need(prim.attributes?.POSITION===0&&prim.indices===1&&(prim.mode??4)===4&&Object.keys(prim.attributes).length===1,'Unsupported mesh profile');
  const [pos,idx]=j.accessors;const views=j.bufferViews;
  need(pos.componentType===5126&&pos.type==='VEC3'&&idx.componentType===5123&&idx.type==='SCALAR'&&pos.bufferView===0&&idx.bufferView===1&&!pos.sparse&&!idx.sparse,'Invalid mesh layout');
  need(Number.isInteger(pos.count)&&pos.count>=3&&pos.count<=12000&&Number.isInteger(idx.count)&&idx.count>=3&&idx.count%3===0&&idx.count<=48000,'Mesh budget exceeded');
  const offsets=[pos,idx].map((a,i)=>{
    const v=views[i], offset=v.byteOffset??0, aoff=a.byteOffset??0, size=i?2:12;
    need(v.buffer===0&&Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(v.byteLength)&&v.byteLength>=a.count*size&&offset+v.byteLength<=j.buffers[0].byteLength&&aoff===0&&!v.byteStride&&offset%(i?2:4)===0,'Invalid mesh byte range');return bin+offset;
  });
  for(let i=0;i<idx.count;i++)need(d.getUint16(offsets[1]+2*i,true)<pos.count,'Index outside mesh');
  for(let i=0;i<pos.count*3;i++)need(bounded(d.getFloat32(offsets[0]+4*i,true),-1000,1000),'Non-finite mesh');
  const result={triangles:idx.count/3,vertices:pos.count};if(glbMemo.size>24)glbMemo.delete(glbMemo.keys().next().value);glbMemo.set(encoded,result);return result;
}
const vectors=(s)=>{need(ident(s.id)&&str(s.name,80),'Object needs an identifier and a name');return {id:s.id,name:s.name.trim()}};
const box=(center,size,color)=>({center,size,color});
const set=(id,name,color,boxes)=>({id,name,position:[0,0,0],yaw:0,color,boxes});
export function newScene(){
  const stone='#a4aca7',metal='#788883',dark='#697b77',pale='#b7bcb0';
  const ribs=[];for(const x of [-5.1,5.1])for(const z of [-3.8,.2])ribs.push(box([x,1.95,z],[.15,3.9,.18],metal));
  for(const z of [-3.8,.2])ribs.push(box([0,3.96,z],[10.4,.18,.2],metal));
  const shell=set('loading-bay','装卸间 · 剖面',stone,[box([-3.5,1.75,-4],[3.7,3.5,.18],stone),box([3.5,1.75,-4],[3.7,3.5,.18],stone),
    box([0,3.2,-4],[3.35,.7,.18],stone),box([-5.4,.64,-1.5],[.17,1.28,5],stone),
    ...[-3.2,-2.6,-2,-1.4,-.8,-.2].map(z=>box([-5.28,.72,z],[.08,1.4,.06],pale))]);
  const carts=set('bench','道具 · 工作台',dark,[box([3.35,.9,-2.45],[2.1,.13,.85],pale),...[-.78,.78].map(dx=>box([3.35+dx,.43,-2.45],[.14,.86,.76],dark)),box([3.35,1.15,-2.45],[.58,.37,.42],metal)]);
  const cases=set('crates','周转箱',pale,[box([-3.55,.32,-2.3],[1.18,.64,.78],metal),box([-3.55,.84,-2.3],[.95,.4,.66],pale),box([-4,.29,-1],[.76,.58,.66],dark)]);
  return readScene({format:'claycue/1',title:'装卸间的会面',fps:24,frames:120,
    actors:[{id:'actor-a',name:'演员 A',from:[-1.8,1.5],to:[.25,-.45],yaw:2.35,color:'#c7b295'},{id:'actor-b',name:'演员 B',from:[1.35,-.9],to:[1.35,-.9],yaw:-1.05,color:'#9daea5'}],
    sets:[shell,set('beams','结构 · 横梁',metal,ribs),carts,cases],
    shots:[{id:'wide',name:'入场全景',start:0,eye:[5.8,3.3,7.3],target:[0,1.1,-.6],fov:38},
    {id:'reverse',name:'双人近景',start:72,eye:[1.6,2,2.8],target:[.9,1.45,-.75],fov:40}]});
}
export function readScene(s){
  keys(s,['format','title','fps','frames','actors','sets','shots']);
  need(s.format==='claycue/1'&&s.fps===24&&str(s.title,100)&&Number.isInteger(s.frames)&&bounded(s.frames,24,LIMITS.frames),'Unsupported scene or duration');
  need(Array.isArray(s.actors)&&s.actors.length<=LIMITS.actors&&Array.isArray(s.sets)&&s.sets.length<=LIMITS.sets&&Array.isArray(s.shots)&&s.shots.length>=1&&s.shots.length<=LIMITS.shots,'Scene capacity exceeded');
  const actors=s.actors.map(a=>{keys(a,['id','name','from','to','yaw','color']);need(hex(a.color)&&bounded(a.yaw,-7,7),'Invalid actor appearance');return {...vectors(a),from:vec(a.from,2),to:vec(a.to,2),yaw:a.yaw,color:a.color}});
  let triangles=0,encodedBytes=0;
  const sets=s.sets.map(o=>{keys(o,['id','name','position','yaw','color','boxes','glb']);need(hex(o.color)&&bounded(o.yaw,-7,7),'Invalid set appearance');const value={...vectors(o),position:vec(o.position,3),yaw:o.yaw,color:o.color};
    if('glb' in o){need(!('boxes' in o),'Ambiguous set geometry');triangles+=inspectGLB(o.glb).triangles;encodedBytes+=o.glb.length;need(encodedBytes<=LIMITS.projectBytes-65536,'Project mesh budget exceeded');return {...value,glb:o.glb}}
    need(Array.isArray(o.boxes)&&o.boxes.length>0&&o.boxes.length<=128,'Invalid set boxes');
    triangles+=o.boxes.length*12;return {...value,boxes:o.boxes.map(b=>{keys(b,['center','size','color']);need(!b.color||hex(b.color),'Invalid clay color');return {center:vec(b.center,3),size:vec(b.size,3,.015,120),...(b.color?{color:b.color}:{})}})};
  });need(triangles<=LIMITS.triangles,'Project triangle budget exceeded');
  let previous=-1;const shots=s.shots.map(h=>{keys(h,['id','name','start','eye','target','fov']);need(Number.isInteger(h.start)&&h.start>previous&&h.start<s.frames&&bounded(h.fov,15,95),'Invalid camera cut');previous=h.start;
    const eye=vec(h.eye,3),target=vec(h.target,3);need(Math.hypot(...eye.map((x,i)=>x-target[i]))>.1,'Camera looks at itself');
    return {...vectors(h),start:h.start,eye,target,fov:h.fov}});
  need(shots[0].start===0,'First shot must start on frame zero');
  const ids=[...actors,...sets,...shots].map(x=>x.id);need(new Set(ids).size===ids.length,'Duplicate scene identifiers');
  return {format:'claycue/1',title:s.title.trim(),fps:24,frames:s.frames,actors,sets,shots};
}
export function applySets(scene,parts){need(parts.length>0&&parts.length<=8,'Invalid proposal');return readScene({...scene,sets:[...scene.sets,...parts]})}
export function composeShot(scene,start,camera){need(!scene.shots.some(s=>s.start===start),'该帧已有镜头。先移动播放头。');
  return readScene({...scene,shots:[...scene.shots,{id:uid('shot'),name:'新机位',start,eye:camera.eye,target:camera.target,fov:camera.fov}].sort((a,b)=>a.start-b.start)})}
export function describeScene(scene){return {title:scene.title,seconds:scene.frames/scene.fps,
  actors:scene.actors.map(({name,from,to})=>({name,from,to})),sets:scene.sets.map(({name,position})=>({name,position})),
  shots:scene.shots.map(({name,start,eye,target})=>({name,start,eye,target})),world:'Y up; metres; actor positions use X,Z'};}
export async function digestScene(scene){
  const buf=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(scene)));
  return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('');
}
export class Journal {
  constructor(scene){this.current=readScene(scene);this.past=[];this.future=[]}
  edit(next){const checked=readScene(next);this.past.push(this.current);if(this.past.length>24)this.past.shift();this.future=[];return this.current=checked}
  undo(){if(this.past.length){this.future.push(this.current);this.current=this.past.pop()}return this.current}
  redo(){if(this.future.length){this.past.push(this.current);this.current=this.future.pop()}return this.current}
}
