import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFrame, cameraAt, actorAt } from '../web/core/render.mjs';

const shot = (id, start, eye = [0, 1, 4], target = [0, 1, 0]) =>
  ({ id, name: id, start, eye, target, fov: 43 });
const box = (id, position, color = '#94795e', size = [1, 1, 1]) =>
  ({ id, name: id, position, yaw: 0, color, boxes: [{ center: [0, 0, 0], size }] });
const actor = (id, from = [0, 0], to = from) =>
  ({ id, name: id, from, to, yaw: .25, color: '#b87553' });
const scene = (more = {}) => ({ format: 'claycue/1', title: 'Test stage', fps: 24, frames: 48,
  actors: [], sets: [], shots: [shot('wide', 0)], ...more });

function smallGlb() {
  const bin = Buffer.alloc(44);
  [-.8, -.65, 0, .8, -.65, 0, 0, .75, 0].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  [0, 1, 2].forEach((v, i) => bin.writeUInt16LE(v, 36 + 2 * i));
  const desc = { asset: { version: '2.0' }, buffers: [{ byteLength: 44 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }],
    accessors: [{ bufferView: 0, type: 'VEC3', count: 3, componentType: 5126 },
      { bufferView: 1, type: 'SCALAR', count: 3, componentType: 5123 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [.7, .4, .2, 1] } }],
    nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0 };
  const raw = Buffer.from(JSON.stringify(desc));
  const json = Buffer.alloc((raw.length + 3) & ~3, 32);
  raw.copy(json);
  const b = Buffer.alloc(28 + json.length + bin.length);
  [0x46546c67, 2, b.length, json.length, 0x4e4f534a].forEach((v, i) => b.writeUInt32LE(v, i * 4));
  json.copy(b, 20); b.writeUInt32LE(bin.length, 20 + json.length);
  b.writeUInt32LE(0x004e4942, 24 + json.length); bin.copy(b, 28 + json.length);
  return b.toString('base64');
}

test('0-based inclusive cuts, clamped linear blocking and held endpoints', () => {
  const s = scene({ shots: [shot('one', 0), shot('two', 24)] });
  assert.equal(cameraAt(s, 23).id, 'one'); assert.equal(cameraAt(s, 24).id, 'two');
  assert.deepEqual(actorAt(actor('a', [-2, 1], [2, -3]), 12, 25), [0, -1]);
  assert.deepEqual(actorAt(actor('a', [2, 1], [4, -1]), 100, 24), [4, -1]);
  assert.deepEqual(actorAt(actor('a'), 27, 48), [0, 0]);
});

test('picks the nearest visible surface regardless of draw order; no pick behind camera', () => {
  const near = box('near', [0, 1, 1]), far = box('far', [0, 1, -1]), behind = box('behind', [0, 1, 7]);
  const s = scene({ sets: [near, far, behind] });
  for (const group of [[near, far, behind], [behind, far, near]]) {
    s.sets = group;
    const { rgba, pick } = renderFrame(s, 0, 72, 60);
    assert.ok(rgba instanceof Uint8ClampedArray); assert.equal(rgba.length, 72 * 60 * 4);
    assert.equal(pick(36, 30), 'near'); assert.equal(pick(0, 0), null);
    assert.equal(pick(-1, 5), null); assert.equal(pick(72, 5), null); assert.equal(pick(NaN, 2), null);
    for (let i = 3; i < rgba.length; i += 4) assert.equal(rgba[i], 255);
  }
});

test('pixels reflect camera cuts and transforms, a free view does not edit the scene', () => {
  const s = scene({ sets: [box('thing', [0, 1, 0])], shots: [shot('one', 0), shot('two', 24, [4, 2, 1], [0, .2, -1])] });
  const before = structuredClone(s), a = renderFrame(s, 0, 72, 54), b = renderFrame(s, 24, 72, 54);
  assert.notDeepEqual(a.rgba, b.rgba);
  assert.deepEqual(renderFrame(s, 0, 72, 54, { camera: s.shots[1] }).rgba, b.rgba);
  assert.deepEqual(s, before);
  s.sets[0].position[0] = 12;
  assert.equal(renderFrame(s, 0, 72, 54).pick(36, 27), null);
  assert.equal(a.pick(36, 27), 'thing'); // Old frames retain their own buffers.
});

test('portable POSITION/u16 GLB really draws triangles and obeys the group transform', () => {
  const m = { id: 'mesh', name: 'wedge', color: '#b47654', glb: smallGlb(), position: [0, 1, 0], yaw: 0 };
  const s = scene({ sets: [m] }), { pick } = renderFrame(s, 0, 96, 72);
  assert.equal(pick(48, 36), 'mesh'); assert.equal(pick(30, 22), null);
  m.yaw = Math.PI / 2;
  assert.equal(renderFrame(s, 0, 96, 72).pick(44, 36), null);
});

test('an actor occupies a real silhouette, walks across the frame, and holds still on a mark', () => {
  const a = actor('talent', [-.65, 0], [.65, 0]), s = scene({ actors: [a] });
  const sample = frame => {
    const picture = renderFrame(s, frame, 128, 96); let sum = 0, count = 0;
    for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) if (picture.pick(x, y) === 'talent') { sum += x; count++; }
    assert.ok(count > 130); return [sum / count, picture.rgba];
  };
  assert.ok(sample(47)[0] > sample(0)[0] + 20);
  a.to = a.from; assert.deepEqual(sample(0)[1], sample(30)[1]);
  assert.notDeepEqual(renderFrame(s, 0, 128, 96, { selected: 'talent' }).rgba, sample(0)[1]);
});

test('a near-plane straddling object is clipped rather than dropped', () => {
  const s = scene({ sets: [box('side', [.48, 1, 3.80], '#948d7a', [.8, .65, 1.1])] });
  const { pick } = renderFrame(s, 0, 96, 72);
  assert.equal(pick(80, 36), 'side'); assert.equal(pick(12, 15), null);
});
