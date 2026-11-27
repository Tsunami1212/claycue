// Original ClayCue stage models. All dimensions below are metres; +Z is forward.
// Templates stay in this module. Only their transforms change while an actor walks.
const TAU = Math.PI * 2;
const unit = v => { const d = Math.hypot(...v) || 1; return v.map(x => x / d); };
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const diff = (a, b) => a.map((x,i) => x-b[i]);

export function pigment(v, fallback = 0x999d8d) {
  if (typeof v !== 'string') return fallback;
  if (/^#[0-9a-f]{6}$/i.test(v)) return parseInt(v.slice(1), 16);
  if (/^#[0-9a-f]{3}$/i.test(v)) return parseInt(v.slice(1).split('').map(x => x+x).join(''), 16);
  return fallback;
}
function mix(a, b, t) {
  let out = 0;
  for (const sh of [0, 8, 16]) out |= Math.round(((a >> sh) & 255) * (1-t) + ((b >> sh) & 255) * t) << sh;
  return out;
}
const mesh = (p, n, i) => ({ p: new Float32Array(p), n: new Float32Array(n), i: new Uint32Array(i) });

// Sculpt a stack of elliptical (or softly squared) sections. A section is
// [height, half-width, half-depth, forward-offset]. Caps have their own normals.
function profile(rings, around = 16, exponent = 1) {
  const p = [], n = [], indices = [];
  const signedPower = x => Math.sign(x) * Math.pow(Math.abs(x), exponent);
  const point = (j, i) => {
    const [y, rx, rz, z = 0] = rings[j], a = TAU * i / around;
    return [rx * signedPower(Math.sin(a)), y, z + rz * signedPower(Math.cos(a))];
  };
  for (let j = 0; j < rings.length; j++) for (let i = 0; i < around; i++) {
    p.push(...point(j,i));
    if (rings[j][1] < 1e-6 || rings[j][2] < 1e-6) n.push(0, j === 0 ? -1 : 1, 0);
    else n.push(...unit(cross(diff(point(j,i+1),point(j,i-1)),
      diff(point(Math.min(j+1,rings.length-1),i),point(Math.max(j-1,0),i)))));
    if (j+1 < rings.length) {
      const a = j*around+i, b = j*around+(i+1)%around;
      indices.push(a,b,b+around, a,b+around,a+around);
    }
  }
  for (const j of [0,rings.length-1]) {
    if (rings[j][1] < 1e-6) continue;
    const off = p.length/3;
    for (let i=0;i<around;i++) { p.push(...point(j,i)); n.push(0,j===0?-1:1,0); }
    for (let i=1;i<around-1;i++) {
      if (j===0) indices.push(off,off+i+1,off+i); else indices.push(off,off+i,off+i+1);
    }
  }
  return mesh(p,n,indices);
}

const sphere = profile(Array.from({length:9}, (_,j) => {
  const a = (j/8 - .5)*Math.PI; return [Math.sin(a), Math.cos(a), Math.cos(a)];
}), 14);
const shell = profile([
  [0,.087,.067,-.008],[.016,.121,.081,-.005],[.082,.14,.089],
  [.19,.169,.104,.006],[.27,.19,.116,.009],[.325,.197,.111,.003],
  [.364,.184,.093,-.005],[.397,.126,.073,-.008],[.416,.075,.057,-.005],
], 20, .86);
const hipShell = profile([
  [0,.074,.063,-.006],[.025,.116,.086,-.007],[.081,.147,.10,-.01],
  [.138,.139,.092],[.173,.112,.075,.003],[.184,.094,.067],
], 18, .88);
const head = profile([
  [0,.045,.051,.009],[.016,.068,.069,.011],[.046,.084,.084,.012],
  [.09,.095,.095,.009],[.139,.101,.101,.003],[.186,.102,.101,-.008],
  [.223,.09,.09,-.013],[.247,.07,.071,-.012],[.262,.04,.043,-.009],[.268,0,0,-.008],
], 22, .88);
const nose = profile([
  [0,.012,.009],[.012,.021,.017,.003],[.021,.018,.019,.006],
  [.043,.013,.012,-.003],[.067,.006,.004,-.012],
], 12);
const upperLeg = profile([
  [0,.64,.65],[.044,.85,.84],[.2,1,1],[.47,.92,.91],[.77,.75,.75],[.95,.66,.66],[1,.58,.58],
], 14);
const lowerLeg = profile([
  [0,.67,.72],[.09,.88,.88],[.27,1,1],[.51,.83,.89],[.82,.56,.56],[1,.49,.46],
],14);
const upperArm = profile([
  [0,.64,.65],[.10,.92,.90],[.29,1,1],[.64,.82,.83],[.9,.67,.65],[1,.59,.60],
],14);
const forearm = profile([
  [0,.73,.76],[.14,1,.98],[.32,.99,.96],[.78,.64,.67],[1,.49,.48],
],14);
const hand = profile([
  [0,.015,.012,.009],[.012,.029,.020,.007],[.048,.040,.026,.004],
  [.091,.041,.029],[.128,.035,.023,-.002],[.148,.025,.022],
],14,.87);
const shoe = profile([
  [0,.068,.11,.041],[.012,.081,.132,.042],[.033,.082,.138,.047],
  [.055,.077,.126,.044],[.078,.068,.095,.018],[.102,.052,.061,-.011],[.114,.045,.049,-.014],
],18,.75);

// Axles run along local X. Their narrow exposed rims help the shoulders, elbows
// and knees read as actual joints even in the wide shot.
const washer = profile([
  [-1,.84,.84],[-.74,1,1],[.74,1,1],[1,.83,.83],
],16);

export function yawFrame(x, y, z, yaw=0, sx=1, sy=1, sz=1) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [c*sx,0,-s*sx, 0,sy,0, s*sz,0,c*sz, x,y,z];
}
const xyz = (m,x,y,z) => [m[9]+m[0]*x+m[3]*y+m[6]*z,
  m[10]+m[1]*x+m[4]*y+m[7]*z, m[11]+m[2]*x+m[5]*y+m[8]*z];
function compose(a,b) {
  const c = new Array(12);
  for (let k=0;k<12;k+=3) for (let j=0;j<3;j++)
    c[k+j]=a[j]*b[k]+a[j+3]*b[k+1]+a[j+6]*b[k+2]+(k===9?a[9+j]:0);
  return c;
}

// A small round-over catches light without scaling a bevel on long walls.
const boxCache = new Map();
export function boxMesh(size) {
  const key=size.join('/'); if (boxCache.has(key)) return boxCache.get(key);
  const half=size.map(s=>Math.abs(s)*.5), radius=Math.min(.042, ...half.map(s=>s*.21));
  const p=[],n=[],idx=[], inner=half.map(s=>s-radius);
  for (let axis=0;axis<3;axis++) for (const side of [-1,1]) {
    const u=(axis+1)%3,v=(axis+2)%3,off=p.length/3;
    const sweep = (a,i) => [-half[a],-inner[a],inner[a],half[a]][i];
    for (let j=0;j<4;j++) for (let i=0;i<4;i++) {
      const q=[0,0,0]; q[axis]=half[axis]*side; q[u]=sweep(u,i); q[v]=sweep(v,j);
      const core=q.map((k,d)=>Math.max(-inner[d],Math.min(inner[d],k)));
      const normal=unit(diff(q,core)); p.push(...core.map((k,d)=>k+normal[d]*radius)); n.push(...normal);
      if (j<3&&i<3) {
        const t=off+j*4+i;
        if (side>0) idx.push(t,t+1,t+5,t,t+5,t+4); else idx.push(t,t+5,t+1,t,t+4,t+5);
      }
    }
  }
  const result=mesh(p,n,idx);
  if (boxCache.size>=128) boxCache.delete(boxCache.keys().next().value);
  boxCache.set(key,result); return result;
}

// Transform once in world space: the camera rasterizer and the directional
// shadow rasterizer then share precisely the same triangles.
export function instance(model,m,color,slot) {
  const p=new Float32Array(model.p.length), n=new Float32Array(model.n.length);
  const ix=1/(m[0]*m[0]+m[1]*m[1]+m[2]*m[2]||1);
  const iy=1/(m[3]*m[3]+m[4]*m[4]+m[5]*m[5]||1);
  const iz=1/(m[6]*m[6]+m[7]*m[7]+m[8]*m[8]||1);
  for (let i=0;i<p.length;i+=3) {
    let x=model.p[i], y=model.p[i+1], z=model.p[i+2];
    p[i]=m[9]+m[0]*x+m[3]*y+m[6]*z; p[i+1]=m[10]+m[1]*x+m[4]*y+m[7]*z;
    p[i+2]=m[11]+m[2]*x+m[5]*y+m[8]*z;
    x=model.n[i]*ix; y=model.n[i+1]*iy; z=model.n[i+2]*iz;
    const a=m[0]*x+m[3]*y+m[6]*z,b=m[1]*x+m[4]*y+m[7]*z,c=m[2]*x+m[5]*y+m[8]*z;
    const d=1/Math.sqrt(a*a+b*b+c*c||1); n[i]=a*d; n[i+1]=b*d; n[i+2]=c*d;
  }
  return {p,n,i:model.i,color,slot};
}

export function actorAt(actor, frame, totalFrames) {
  const t=Math.max(0,Math.min(1,frame/Math.max(1,totalFrames-1)));
  return [actor.from[0]+(actor.to[0]-actor.from[0])*t,actor.from[1]+(actor.to[1]-actor.from[1])*t];
}

export function mannequin(actor, frame, totalFrames, slot, parts, contacts) {
  const [x,z]=actorAt(actor,frame,totalFrames), yaw=actor.yaw||0;
  const root=yawFrame(x,0,z,yaw), base=pigment(actor.color,0xba7e61);
  const clay=mix(base,0xddc8a8,.12), face=mix(base,0xe6d7bc,.33);
  const shade=mix(base,0x463e37,.24), joint=mix(base,0x313a37,.57);
  const brass=mix(base,0xe0c49a,.47), inset=mix(joint,0x293632,.24);
  const local=(model, transform, color) => parts.push(instance(model,compose(root,transform),color,slot));
  const orb=(pt,rx,ry,rz,color) => local(sphere,yawFrame(...pt,0,rx,ry,rz),color);
  const pin=(pt,r,w,side) => {
    local(washer,[0,r,0,w*side,0,0,0,0,-side*r,...pt],brass);
    const q=[pt[0]+side*w*1.04,pt[1],pt[2]];
    local(washer,[0,r*.38,0,w*.15*side,0,0,0,0,-side*r*.38,...q],inset);
  };
  const limb=(model,a,b,rx,rz,color,trimA,trimB) => {
    const seg=diff(b,a),len=Math.hypot(...seg),v=seg.map(t=>t/(len||1));
    const u=unit(cross(v, Math.abs(v[2])<.94?[0,0,1]:[1,0,0])), w=cross(u,v);
    const h=Math.max(.006,len-trimA-trimB),start=a.map((k,i)=>k+trimA*v[i]);
    local(model,[...u.map(k=>k*rx),...v.map(k=>k*h),...w.map(k=>k*rz),...start],color);
  };
  const dx=actor.to[0]-actor.from[0], dz=actor.to[1]-actor.from[1],dist=Math.hypot(dx,dz);
  const strideDir=dist>1e-6?[(Math.cos(yaw)*dx-Math.sin(yaw)*dz)/dist,
    (Math.sin(yaw)*dx+Math.cos(yaw)*dz)/dist]:[0,1];
  const travelled=Math.hypot(x-actor.from[0],z-actor.from[1]),phase=travelled*TAU/1.21;
  const amp=Math.max(0,Math.min(1,travelled/.20,(dist-travelled)/.20));
  const bob=amp*(.008-.012*Math.cos(phase*2)), sway=amp*.016*Math.cos(phase);
  const shoulderTurn=amp*.085*Math.sin(phase);
  local(hipShell,yawFrame(sway,.826+bob,-.011,-shoulderTurn*.58),shade);
  orb([sway,1.027+bob,-.013],.095,.074,.070,joint);
  local(shell,yawFrame(sway*.65,1.045+bob,-.005,shoulderTurn),clay);
  orb([sway*.6,1.48+bob,-.008],.059,.071,.053,joint);
  const skull=yawFrame(sway*.55,1.509+bob,-.001,shoulderTurn*.37);
  local(head,skull,face);
  local(nose,compose(skull,yawFrame(0,.073,.103)),face);
  for (const side of [-1,1]) {
    const ear=compose(skull,yawFrame(side*.096,.117,-.014,0,.013,.030,.019));
    local(sphere,ear,mix(face,shade,.22));
    const q=phase+(side>0?0:Math.PI), rhythm=Math.sin(q)*amp;
    const foot=[side*.112+strideDir[0]*rhythm*.218, .003+amp*.065*Math.max(0,Math.cos(q)),
      side*.032+strideDir[1]*rhythm*.218];
    const ankle=[foot[0],foot[1]+.083,foot[2]-.012];
    const hip=[sway+side*.097,.908+bob,-.009+side*shoulderTurn*.053];
    const ha=diff(ankle,hip),d=Math.hypot(...ha)||1,v=ha.map(k=>k/d);
    const ref=[side*.075,0,1],pr=dot(ref,v),bend=unit(ref.map((k,i)=>k-pr*v[i]));
    const along=Math.min(d,(.427**2-.415**2+d*d)/(2*d));
    const height=Math.sqrt(Math.max(.0006,.427**2-along*along));
    const knee=hip.map((k,i)=>k+v[i]*along+bend[i]*height);
    orb(hip,.077,.072,.078,joint); limb(upperLeg,hip,knee,.083,.093,clay,.042,.051);
    orb(knee,.064,.060,.063,joint);
    pin([knee[0]+side*.052,knee[1],knee[2]],.036,.012,side);
    limb(lowerLeg,knee,ankle,.065,.066,clay,.045,.034);
    orb(ankle,.044,.043,.044,joint); local(shoe,yawFrame(...foot,side*.055),shade);
    const world=xyz(root,foot[0],foot[1],foot[2]+.036);
    contacts.push({x:world[0],z:world[2],yaw,rx:.16,rz:.235,strength:.73*(1-foot[1]*4)});

    const sh=[sway*.65+side*.199,1.369+bob,-.005-side*shoulderTurn*.18];
    const relax=side<0?.055:0, armSwing=-rhythm;
    const el=[sh[0]+side*(.046+relax*.28),1.105+bob,-.026+armSwing*.109];
    const wr=[sh[0]+side*(.056-relax*.1),.866+bob+relax*1.5,
      .058+relax*2+armSwing*.16];
    orb(sh,.068,.073,.066,joint); pin([sh[0]+side*.049,sh[1],sh[2]],.036,.016,side);
    limb(upperArm,sh,el,.060,.063,clay,.043,.032);
    orb(el,.043,.043,.043,joint); pin([el[0]+side*.032,el[1],el[2]],.022,.009,side);
    limb(forearm,el,wr,.049,.053,clay,.029,.020); orb(wr,.033,.031,.030,joint);
    local(hand,yawFrame(wr[0],wr[1]-.151,wr[2]+.002,side*.18),face);
    orb([wr[0]-side*.029,wr[1]-.083,wr[2]+.021],.017,.043,.017,face);
  }
  contacts.push({x,z,yaw,rx:.43,rz:.34,strength:.22});
}
