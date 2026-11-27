import test from 'node:test';
import assert from 'node:assert/strict';
import {newScene,readScene,Journal,applySets,digestScene,composeShot,describeScene} from '../web/core/scene.mjs';
test('portable projects reopen with two real camera cuts and protected blocking',async()=>{
  const scene=newScene(); assert.deepEqual(readScene(JSON.parse(JSON.stringify(scene))),scene);
  const journal=new Journal(scene);const base=await digestScene(journal.current);
  const extra=structuredClone(scene.sets[0]);extra.id='addition';
  assert.throws(()=>applySets(scene,[scene.sets[0]]));journal.edit(applySets(scene,[extra]));
  assert.deepEqual(journal.current.actors,scene.actors);assert.deepEqual(journal.current.shots,scene.shots);
  assert.notEqual(await digestScene(journal.current),base);assert.deepEqual(journal.undo(),scene);
  assert.equal(journal.redo().sets.at(-1).id,'addition');
  assert.equal(describeScene(scene).shots.length,2);
});
test('rejects bad geometry, duplicate starts, enormous docs and degenerate cameras',()=>{
  for(const bad of [
    s=>s.shots[1].start=0,s=>s.shots[0].eye=s.shots[0].target,
    s=>s.sets[0].boxes[0].size[0]=-3,s=>s.actors[0].id=s.sets[0].id,
    s=>{delete s.sets[0].boxes;s.sets[0].glb='not-a-glb';},s=>s.frames=9001,
    s=>s.actors[0].color='url(whatever)',s=>s.sets[0].boxes[0].size[1]=Infinity
  ]) {const s=newScene();bad(s);assert.throws(()=>readScene(s));}
  const orig=newScene();let updated=composeShot(orig,24,{eye:[2,4,5],target:[1,1,1],fov:40});
  assert.deepEqual(updated.shots.map(s=>s.start),[0,24,72]);assert.equal(orig.shots.length,2);
  assert.throws(()=>composeShot(updated,24,updated.shots[1]));
});
