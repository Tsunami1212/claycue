// Runs one fixed, no-key take against the user's local ClayCue service.
// The optional second output is the portable scene used to encode the video.
import {access,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {newScene,digestScene,applySets,inspectGLB} from '../web/core/scene.mjs';

const [base,out,project] = process.argv.slice(2);
if(!base||!out)throw Error('Usage: node scripts/sample-take.mjs http://127.0.0.1:4173 new.mp4 [new-project.json]');
const url=new URL(base);
if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Use the local studio URL.');
if(project&&resolve(out)===resolve(project))throw Error('Use separate destinations.');
for(const f of [out,project].filter(Boolean)){try{await access(f);throw Error('Destination already exists: '+f)}catch(e){if(e.code!=='ENOENT')throw e}}
const status=await fetch(new URL('/api/status',url)).then(r=>r.json());
async function send(path,body){
  const r=await fetch(new URL(path,url),body?{method:'POST',headers:{'X-ClayCue-Session':status.session,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const data=await r.json();if(!r.ok)throw Error(data.error??'Local service failed');return data;
}
const baseScene=newScene(),source=await digestScene(baseScene);
const plan=await send('/api/plan',{mode:'sample',requestId:crypto.randomUUID(),source});
const meshes=await send('/api/build',{id:plan.id,source});
const ready=applySets(baseScene,meshes.sets);
if(JSON.stringify(ready.shots)!==JSON.stringify(baseScene.shots)||JSON.stringify(ready.actors)!==JSON.stringify(baseScene.actors))throw Error('Changed blocking');
console.log('Blender: '+meshes.sets.map(s=>s.name+' ('+inspectGLB(s.glb).triangles+' triangles)').join(', '));
const job=await send('/api/export',{id:crypto.randomUUID(),scene:ready});
const deadline=Date.now()+315000;
for(;;){
  if(Date.now()>deadline)throw Error('Timed out waiting for the local export');
  const result=await send('/api/exports/'+job.id);
  if(result.phase==='failed')throw Error(result.error);
  if(result.phase==='ready')break;
  await new Promise(resolve=>setTimeout(resolve,400));
}
const res=await fetch(new URL('/api/exports/'+job.id+'/video',url));
if(!res.ok||res.headers.get('content-type')!=='video/mp4')throw Error('Expected a verified video');
const bytes=Buffer.from(await res.arrayBuffer());await writeFile(out,bytes,{flag:'wx'});
if(project)await writeFile(project,JSON.stringify(ready),{flag:'wx'});
console.log(ready.frames+' frames at '+ready.fps+' fps; '+ready.shots.length+' shots; '+bytes.length+' video bytes; no model called.');
