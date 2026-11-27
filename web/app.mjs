// SPDX-License-Identifier: GPL-3.0-or-later
import {newScene,readScene,Journal,applySets,composeShot,describeScene,digestScene,uid,LIMITS} from './core/scene.mjs';
import {renderFrame,cameraAt} from './core/render.mjs';

const $=id=>document.getElementById(id);
const message=(v)=>{$('status').textContent=v};
const named=(tag,cls,txt)=>{const x=document.createElement(tag);x.className=cls;x.textContent=txt;return x};
const value=(id)=>$(id).value;
const num=id=>Number($(id).value);
const on=(id,fn,event='click')=>$(id).addEventListener(event,e=>{
  try {const work=fn(e);if(work instanceof Promise)work.catch(report)}catch(error){report(error)}
});
const report=err=>message(err instanceof Error?err.message:String(err));
const press=(el,bool)=>el.setAttribute('aria-pressed',String(bool));
const pad=(n,l=2)=>String(n).padStart(l,'0');
const KEY='claycue-desk-project-v1';
let initial,restored=false,readFailed=false;
try{const s=localStorage.getItem(KEY);if(s){initial=readScene(JSON.parse(s));restored=true}}catch{readFailed=true}
let history=new Journal(initial??newScene());
const current=()=>history.current;
let selected=current().actors[0]?.id??current().sets[0]?.id??null;
let playhead=0,playing=false,view='free',raf=0,buffer,paintFault=false,attempt=0;
let proposal=null,preview=null,working=false,exporting=false,pollJob=null,nonce=null,cap={},needsSave=readFailed;
let modelBrief=$('prompt').value,stageVersion=0,playCycle=0;
const freeDefault=()=>({eye:[7.8,5.4,8.8],target:[0,.95,-1.1],fov:43});
let free=freeDefault();
const canvas=$('viewport'),ctx=canvas.getContext('2d',{alpha:false});
const shot=()=>cameraAt(current(),playhead);
const sceneItem=()=>[...current().actors,...current().sets].find(x=>x.id===selected);
function cameraControls(){press($('view-free'),view==='free');press($('view-shot'),view==='shot')}
function draw(){
  const s=preview??current(),cam=shot();
  $('frame').value=playhead;
  $('frame-counter').textContent=pad(playhead,3)+' / '+pad(current().frames-1,3);
  $('timecode').textContent='00:00:'+pad(Math.floor(playhead/24))+':'+pad(playhead%24);
  $('monitor-shot').textContent=(view==='free'?'自由视角':cam.name)+(preview?' · 布景预览':'');
  const active=$('shot-list').querySelector('[aria-pressed="true"]');
  if(active?.dataset.id!==cam.id){
    for(const b of $('shot-list').children)press(b,b.dataset.id===cam.id);
    shotInputs();
  }
  if(!ctx||paintFault)return;
  const w=Math.max(256,Math.min(playing?640:960,Math.round((canvas.getBoundingClientRect().width||640)/2)*2)),h=Math.round(w*9/16);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  try{
    buffer=renderFrame(s,playhead,w,h,{...(view==='free'?{camera:free}:{}),...(view==='free'&&!playing&&selected?{selected}:{})});
    ctx.putImageData(new ImageData(buffer.rgba,w,h),0,0);
  }catch(err){paintFault=true;buffer=null;message('此场景无法绘制：'+err.message)}
}
function paint(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw()})}
function pane(id){
  for(const b of document.querySelectorAll('[data-pane]'))press(b,b.dataset.pane===id);
  for(const el of document.querySelectorAll('[data-panel]'))el.hidden=el.dataset.panel!==id;
}
for(const b of document.querySelectorAll('[data-pane]'))b.addEventListener('click',()=>pane(b.dataset.pane));
function objectInputs(){
  const x=sceneItem();$('property-form').hidden=!x;$('object-heading').textContent=x?.name??'选择一个对象';
  if(!x)return;
  const a=!!x.from;$('object-name').value=x.name;$('actor-end-fields').hidden=!a;
  $('pos-x').value=a?x.from[0]:x.position[0];$('pos-z').value=a?x.from[1]:x.position[2];
  $('end-x').value=a?x.to[0]:0;$('end-z').value=a?x.to[1]:0;$('yaw').value=Number((x.yaw*180/Math.PI).toFixed(2));
}
function shotInputs(){
  const s=shot();$('shot-name').value=s.name;$('shot-fov').value=s.fov;$('shot-start').value=s.start;
  $('sequence-frames').value=current().frames;
  $('shot-start').disabled=s.start===0;$('shot-start').max=current().frames-1;$('remove-shot').disabled=s.start===0;
}
function selectItem(id,inspect=true){
  selected=id;
  for(const row of $('scene-list').children)press(row,row.dataset.id===id);
  objectInputs();if(inspect)pane('object');paint();
}
function refresh(){
  const s=current();playhead=Math.min(playhead,s.frames-1);$('scene-title').value=s.title;$('frame').max=s.frames-1;
  if(!sceneItem())selected=s.actors[0]?.id??s.sets[0]?.id??null;
  $('scene-list').replaceChildren();
  for(const [kind,items] of [['演员',s.actors],['布景',s.sets]]){
    for(const [i,item] of items.entries()){
      const b=named('button','object-row','');b.type='button';b.dataset.id=item.id;
      b.append(named('span','item-tag',kind+' '+pad(i+1)),named('span','item-name',item.name));press(b,item.id===selected);
      b.onclick=()=>selectItem(item.id);$('scene-list').append(b);
    }
  }
  $('scene-count').textContent=s.actors.length+' 演员 / '+s.sets.length+' 布景';
  $('shot-list').replaceChildren();
  s.shots.forEach((c,i)=>{
    const b=named('button','shot-chip','');b.type='button';b.dataset.id=c.id;
    b.append(named('span','shot-index',pad(i+1)),named('span','shot-label',c.name),named('span','shot-range',pad(c.start,3)+' – '+pad((s.shots[i+1]?.start??s.frames)-1,3)));
    b.onclick=()=>{stop();playhead=c.start;view='shot';cameraControls();shotInputs();pane('shot');paint()};
    press(b,c.id===shot().id);$('shot-list').append(b);
  });
  $('undo').disabled=!history.past.length;$('redo').disabled=!history.future.length;
  cameraControls();objectInputs();shotInputs();buttons();paintFault=false;paint();
}
function clearProposal(){
  proposal=null;preview=null;attempt++;
  $('plan-body').textContent='尚无提案。生成后可检查方案，再用 Blender 预览。';
  $('agent-badge').textContent='';buttons();
}
function persist(){
  try{localStorage.setItem(KEY,JSON.stringify(current()));needsSave=false;$('save-indicator').textContent='本机已存'}
  catch{needsSave=true;$('save-indicator').textContent='请保存文件';message('浏览器没有足够的草稿空间。请点击「保存」下载项目。')}
}
function changed(action){
  stageVersion++;stop();const had=!!proposal||working;clearProposal();refresh();needsSave=true;persist();
  message(action+(had?' 原提案不再适用于当前场景。':''));
}
function edit(next,info){history.edit(next);changed(info)}
function buttons(){
  const m=value('mode')==='model';
  $('plan').disabled=working||!!proposal||!nonce||m&&!cap.model;
  $('run-blender').disabled=working||!proposal||!!preview||!cap.blender;
  $('accept').disabled=working||!preview;$('discard').disabled=working||!proposal;
  $('mode').disabled=working||!!proposal;
  $('prompt').disabled=!m||working||!!proposal;
  $('reference').disabled=!m||working||!!proposal;$('reference-consent').disabled=!m||working||!!proposal;
  $('export').disabled=!cap.exporter||exporting||!!preview;
}
function modeChanged(){
  const m=value('mode')==='model';
  $('prompt').value=m?modelBrief:'固定示例：给装卸间加一架检验架、两根护柱。';
  $('plan').querySelector('span').textContent=m?'向模型请求提案':'载入示例提案';
  if(!proposal)$('plan-body').textContent=m?(cap.model?'本次将调用 '+cap.model+'。供应商可能按请求计费。':'尚未配置建模 API。在本机 .env 填入模型地址、模型名和 API Key，然后重启服务。'):'这是固定示例，不会读取指令、参考图或调用 AI。';
  buttons();
}
on('mode',modeChanged,'change');on('prompt',()=>{modelBrief=value('prompt')},'input');
async function api(path,body){
  const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json','X-ClayCue-Session':nonce},body:JSON.stringify(body)}:{cache:'no-store'});
  let data;try{data=await response.json()}catch{throw Error('本机服务返回了无法读取的结果。不会自动重试。')}
  if(!response.ok)throw Error(data.error??'本机服务未能完成操作。');
  return data;
}
async function connect(){
  try{cap=await api('/api/status');nonce=cap.session;$('backend-status').textContent=[cap.blender?'Blender 已就绪':'未找到 Blender',cap.exporter?'导出可用':'缺少导出工具',cap.model?'模型已配置':'模型未配置'].join(' · ')}
  catch{$('backend-status').textContent='未连接';message('请从本机服务的地址打开工作台。')}
  modeChanged();buttons();
}
const blobData=f=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('参考图读取失败。'));r.readAsDataURL(f)});
function noteProgress(txt){const p=$('progress');p.hidden=false;p.removeAttribute('value');message(txt)}
on('plan',async()=>{
  if(working||proposal)return;
  const mode=value('mode'),base=current(),version=stageVersion,token=++attempt;
  const file=mode==='model'?$('reference').files[0]:null,consent=$('reference-consent').checked;
  if(file&&(!consent||file.size>1572864||!['image/png','image/jpeg'].includes(file.type)))throw Error('参考图仅支持 1.5 MiB 以内的 PNG/JPEG，且需要同意发送。');
  if(mode==='model'&&!value('prompt').trim())throw Error('请先描述想搭什么景。');
  working=true;buttons();if(!exporting)noteProgress(mode==='model'?'模型正在规划，等待供应商回包…':'正在读取固定示例…');
  try{
    const body={requestId:crypto.randomUUID(),mode,source:await digestScene(base)};
    if(mode==='model')Object.assign(body,{scene:describeScene(base),prompt:modelBrief,...(file?{reference:await blobData(file),consent}:{})});
    if(token!==attempt)return;
    const out=await api('/api/plan',body);
    if(token!==attempt||version!==stageVersion){message('场景已修改，旧提案未应用。');return}
    proposal=out;$('agent-badge').textContent=mode==='model'?'模型提案':'固定示例';
    $('plan-body').replaceChildren(named('strong','proposal-name',out.title),named('p','',out.notes||'只增加布景。'),named('p','',out.groups.join(' / ')+' · '+out.instances+' 个构件'));
    message(cap.blender?'提案已就绪。下一步可用 Blender 搭景预览。':'提案已就绪，尚未找到本机 Blender。');
  }finally{working=false;if(!exporting)$('progress').hidden=true;buttons()}
});
on('run-blender',async()=>{
  if(!proposal||working)return;
  const job=proposal,version=stageVersion;
  working=true;buttons();if(!exporting)noteProgress('本机 Blender 正在搭景，原场景未改变…');
  try{
    const out=await api('/api/build',{id:job.id,source:job.source});
    if(proposal!==job||version!==stageVersion||out.source!==await digestScene(current())){message('场景已改变，旧预览未应用。');return}
    preview=applySets(current(),out.sets);$('agent-badge').textContent='待采用';message('正在预览新布景。采用才会写入项目，也可以放弃。');paint();
  }finally{working=false;if(!exporting)$('progress').hidden=true;buttons()}
});
on('accept',async()=>{
  const active=preview,job=proposal;
  if(!active||!job)return;
  if(job.source!==await digestScene(current())||active!==preview)throw Error('场景已改变，请重新规划。');
  clearProposal();edit(active,'已采用布景。可用一次撤销还原。');
});
on('discard',()=>{clearProposal();modeChanged();paint();message('已放弃提案，原场景未改变。')});
on('undo',()=>{if(history.past.length){history.undo();changed('已撤销。')}});
on('redo',()=>{if(history.future.length){history.redo();changed('已重做。')}});
on('scene-title',()=>{try{edit({...current(),title:value('scene-title')},'已更新项目名称。')}catch(e){$('scene-title').value=current().title;throw e}},'change');
on('property-form',e=>{
  e.preventDefault();const s=current(),o=sceneItem();if(!o)return;
  const prop={...o,name:value('object-name'),yaw:num('yaw')*Math.PI/180};
  if(o.from){prop.from=[num('pos-x'),num('pos-z')];prop.to=[num('end-x'),num('end-z')]}
  else prop.position=[num('pos-x'),o.position[1],num('pos-z')];
  const k=o.from?'actors':'sets';edit({...s,[k]:s[k].map(i=>i.id===o.id?prop:i)},'已更新对象。');
},'submit');
on('add-actor',()=>{const s=current(),id=uid('actor');const a={id,name:'演员 '+(s.actors.length+1),from:[0,1],to:[0,1],yaw:0,color:'#b6aba0'};
  edit({...s,actors:[...s.actors,a]},'已添加演员。');selectItem(id)});
on('add-prop',()=>{const s=current(),id=uid('prop');const p={id,name:'方块道具',position:[0,0,1],yaw:0,color:'#b1b6a9',boxes:[{center:[0,.45,0],size:[1,.9,.8]}]};
  edit({...s,sets:[...s.sets,p]},'已添加方块道具。');selectItem(id)});
on('remove-object',()=>{const s=current(),o=sceneItem();if(!o)return;const k=o.from?'actors':'sets';edit({...s,[k]:s[k].filter(x=>x.id!==o.id)},'已移除对象，可撤销。')});
on('shot-form',e=>{
  e.preventDefault();const s=current(),old=shot();const h={...old,name:value('shot-name'),fov:num('shot-fov'),start:old.start===0?0:num('shot-start')};
  const frames=num('sequence-frames'),shots=s.shots.map(x=>x.id===old.id?h:x).sort((a,b)=>a.start-b.start);
  if(shots.at(-1).start>=frames)throw Error('有镜头从新片尾之后才开始。请先调整切入帧。');
  const next=readScene({...s,frames,shots});playhead=h.start;edit(next,'已更新镜头。');
},'submit');
on('replace-camera',()=>{const s=current(),h=shot();edit({...s,shots:s.shots.map(x=>x.id===h.id?{...x,...structuredClone(free)}:x)},'已将自由取景保存至此机位。');setView('shot')});
on('remove-shot',()=>{const s=current(),h=shot();if(h.start===0)return;edit({...s,shots:s.shots.filter(x=>x.id!==h.id)},'已移除镜头，可撤销。')});
on('insert-shot',()=>{edit(composeShot(current(),playhead,free),'已将自由视角存为新镜头。');view='shot';cameraControls();pane('shot');paint()});
function stop(){playCycle++;playing=false;press($('play'),false);$('play').textContent='播放'}
function togglePlay(){
  if(playing){stop();paint();return}
  if(playhead===current().frames-1)playhead=0;
  playing=true;press($('play'),true);$('play').textContent='暂停';
  const start=performance.now()-playhead*1000/24,cycle=++playCycle;
  function tick(t){if(!playing||cycle!==playCycle)return;const f=Math.min(current().frames-1,Math.max(0,Math.floor((t-start)*24/1000)));
    if(f!==playhead){playhead=f;draw()}if(f===current().frames-1){stop();paint();return}requestAnimationFrame(tick)}
  requestAnimationFrame(tick);
}
on('play',togglePlay);
on('frame',()=>{stop();playhead=num('frame');shotInputs();paint()},'input');
function setView(v){view=v;cameraControls();paint()}
on('view-free',()=>setView('free'));on('view-shot',()=>setView('shot'));
function orbit(angle=0,mul=1,up=0){
  const d=free.eye.map((n,i)=>n-free.target[i]),radius=Math.min(75,Math.max(1.4,Math.hypot(...d)*mul));
  const az=Math.atan2(d[0],d[2])+angle,el=Math.max(-.12,Math.min(1.4,Math.atan2(d[1],Math.hypot(d[0],d[2]))+up));
  free={...free,eye:[Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)].map((v,i)=>free.target[i]+v*radius)};setView('free');
}
on('orbit-left',()=>orbit(-.2));on('orbit-right',()=>orbit(.2));
on('zoom-in',()=>orbit(0,.84));on('zoom-out',()=>orbit(0,1.19));on('frame-fit',()=>{free=freeDefault();setView('free')});
let drag=null;
canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(!drag)return;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)drag.moved=true;
  if(drag.moved){orbit((drag.lastX-e.clientX)*.009,1,(e.clientY-drag.lastY)*.008);drag.lastX=e.clientX;drag.lastY=e.clientY}});
canvas.addEventListener('pointercancel',()=>{drag=null});
canvas.addEventListener('pointerup',e=>{if(drag&&!drag.moved&&buffer){const r=canvas.getBoundingClientRect(),id=buffer.pick(Math.floor((e.clientX-r.left)*canvas.width/r.width),Math.floor((e.clientY-r.top)*canvas.height/r.height));
  if(id&&[...current().actors,...current().sets].some(o=>o.id===id))selectItem(id)}drag=null});
on('open-file',()=>$('project-file').click());
on('new-project',()=>{if(!confirm('新建空场景会替换画面上的草稿，可立即撤销。继续？'))return;
  const s=newScene();playhead=0;free=freeDefault();view='free';edit({...s,title:'未命名排演',actors:[],sets:[],shots:[s.shots[0]]},'已新建空场景，可添加演员或布景。');pane('agent');
});
on('project-file',async()=>{const f=$('project-file').files[0];$('project-file').value='';if(!f)return;
  if(f.size>LIMITS.projectBytes)throw Error('项目文件不能超过 16 MiB。');
  const next=readScene(JSON.parse(await f.text()));if(!confirm('打开新文件将替换当前草稿。已下载的项目文件不受影响。继续？'))return;
  history=new Journal(next);playhead=0;free=freeDefault();view='free';changed('已打开项目。');
},'change');
on('save-file',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(current())],{type:'application/json'}));const a=document.createElement('a');
  a.href=url;a.download=current().title.replace(/[^\p{L}\p{N} _-]+/gu,'-')+'.claycue.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  needsSave=false;message(preview?'已下载正式项目；未采用的布景预览不在文件里。':'已下载项目文件，布景网格已包含在内。');
});
const sleep=n=>new Promise(resolve=>setTimeout(resolve,n));
async function follow(job){
  let missed=0;
  while(pollJob===job){
    let out;
    try{out=await api('/api/exports/'+job);missed=0}
    catch(e){if(++missed>=3)throw Error('状态查询中断。再次点击导出可恢复查询原任务。');await sleep(1000);continue}
    if(out.phase==='failed'){pollJob=null;throw Error(out.error)}
    if(out.phase==='ready'){
      const a=$('download');a.href='/api/exports/'+job+'/video';a.hidden=false;pollJob=null;message('视频已通过校验。点击「下载 MP4」。');return;
    }
    const p=$('progress');p.hidden=false;
    if(out.phase==='encoding'){p.value=100*out.frame/out.total;message('正在导出 '+out.frame+' / '+out.total+' 帧。')}
    else noteProgress(out.phase==='verifying'?'正在校验 MP4…':'正在准备视频…');
    await sleep(600);
  }
}
on('export',async()=>{
  if(exporting||preview)return;
  exporting=true;buttons();const b=$('download');b.hidden=true;b.removeAttribute('href');
  const id=pollJob??crypto.randomUUID();
  try{
    if(!pollJob){noteProgress('正在提交本机导出…');const out=await api('/api/export',{id,scene:current()});pollJob=out.id}
    await follow(id);
  }finally{exporting=false;$('progress').hidden=true;buttons()}
});
window.addEventListener('keydown',e=>{
  if(e.target?.matches('input, textarea, select, button, [contenteditable="true"]'))return;
  if(e.code==='Space'){e.preventDefault();togglePlay()}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
});
window.addEventListener('beforeunload',e=>{if(needsSave){e.preventDefault();e.returnValue=''}});
new ResizeObserver(paint).observe(canvas.parentElement);
refresh();modeChanged();$('save-indicator').textContent=readFailed?'草稿未读取':restored?'本机草稿':'示例场景';if(readFailed)message('本机草稿无法读取。现显示示例，仍可打开之前下载的项目。');connect();
