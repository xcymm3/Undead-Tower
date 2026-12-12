import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prepareWeapon } from '../../src/game/weapon';
import { WEAPONS } from '../../src/game/weapons';

const definition = WEAPONS.find(w => w.id === 'revolver')!;

async function rawAnimations() {
  const bytes = readFileSync(new URL('../../src/assets/models/revolver.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return { model: gltf.scene, animations: gltf.animations };
}

async function rig() {
  const { model, animations } = await rawAnimations();
  model.animations = animations;
  return prepareWeapon(model, definition);
}

/** 取蒙皮后的真实顶点中心：金色子弹（Bullets 骨）与弹巢（Drum 骨）各自的世界坐标中心。 */
function centers(r: Awaited<ReturnType<typeof rig>>, kind: 'idle' | 'fire' | 'reload', p: number) {
  r.sample(kind, p);
  r.holder.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const acc = { bullets: [0, 0, 0, 0], drum: [0, 0, 0, 0] };
  r.holder.traverse(node => {
    if (!(node instanceof THREE.Mesh) || !(node as THREE.SkinnedMesh).isSkinnedMesh) return;
    const mesh = node as THREE.SkinnedMesh;
    mesh.skeleton.update();
    const mats = (Array.isArray(node.material) ? node.material : [node.material]).map(m => m.name);
    const isBullet = mats.some(m => /Bullet/.test(m));
    const index = node.geometry.index!;
    const si = node.geometry.getAttribute('skinIndex');
    const sw = node.geometry.getAttribute('skinWeight');
    const seen = new Set<number>();
    for (let k = 0; k < index.count; k++) {
      const i = index.getX(k);
      if (seen.has(i)) continue;
      seen.add(i);
      let drumWeight = 0;
      for (let j = 0; j < 4; j++) if (mesh.skeleton.bones[si.getComponent(i, j)]?.name === 'Drum') drumWeight += sw.getComponent(i, j);
      const target = isBullet ? acc.bullets : drumWeight > 0.3 ? acc.drum : null;
      if (!target) continue;
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(node.matrixWorld);
      target[0] += v.x; target[1] += v.y; target[2] += v.z; target[3]++;
    }
  });
  const c = (a: number[]) => new THREE.Vector3(a[0] / a[3], a[1] / a[3], a[2] / a[3]);
  return { bullets: c(acc.bullets), drum: c(acc.drum) };
}

/** 弹巢 8 个孔的角相位（holder 空间 x/y 平面，按 45° 八重对称折算），由弹巢端面顶点密度测得。 */
const EXPECTED_HOLE_PHASE = 22.3 * Math.PI / 180;

/** 逐个子弹网格取蒙皮中心，配对成 8 发后求圆环中心与八重对称相位。 */
function bulletRing(r: Awaited<ReturnType<typeof rig>>, p: number) {
  r.sample('reload', p);
  r.holder.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const heads: THREE.Vector3[] = [];
  r.holder.traverse(node => {
    if (!(node instanceof THREE.Mesh) || !(node as THREE.SkinnedMesh).isSkinnedMesh) return;
    const mesh = node as THREE.SkinnedMesh;
    mesh.skeleton.update();
    const mats = (Array.isArray(node.material) ? node.material : [node.material]).map(m => m.name);
    if (!mats.includes('BulletYellow') || node.geometry.index!.count >= 40) return;
    const index = node.geometry.index!;
    const seen = new Set<number>();
    const center = new THREE.Vector3();
    let count = 0;
    for (let k = 0; k < index.count; k++) {
      const i = index.getX(k);
      if (seen.has(i)) continue;
      seen.add(i);
      mesh.getVertexPosition(i, v);
      center.add(v.applyMatrix4(node.matrixWorld)); count++;
    }
    heads.push(center.divideScalar(count));
  });
  const remaining = heads.slice();
  const bullets: THREE.Vector3[] = [];
  while (remaining.length >= 2) {
    const a = remaining.shift()!;
    const j = remaining.reduce((best, q, i) => q.distanceToSquared(a) < remaining[best].distanceToSquared(a) ? i : best, 0);
    bullets.push(a.add(remaining.splice(j, 1)[0]).multiplyScalar(.5));
  }
  const center = bullets.reduce((sum, q) => sum.add(q), new THREE.Vector3()).divideScalar(bullets.length);
  const phase = bullets.reduce((sum, q) => {
    const angle = Math.atan2(q.y - center.y, q.x - center.x);
    return sum.add(new THREE.Vector2(Math.cos(angle * 8), Math.sin(angle * 8)));
  }, new THREE.Vector2()).angle() / 8;
  return { center, phase, radius: bullets.reduce((sum, q) => sum + Math.hypot(q.x - center.x, q.y - center.y), 0) / bullets.length };
}

describe('左轮换弹：八发子弹对准弹巢', () => {
  it('装填中段两圈同心，不再浮在枪管上方', async () => {
    const r = await rig();
    for (const p of [0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8]) {
      const { bullets, drum } = centers(r, 'reload', p);
      const distance = bullets.distanceTo(drum);
      // 前段子弹仍在飞入，只要求入巢阶段与弹巢同心。
      if (p >= 0.55 && p <= 0.8) expect(distance, `p=${p} 子弹与弹巢中心距 ${distance.toFixed(4)}`).toBeLessThan(0.012);
    }
  });

  it('八发子弹的角相位与弹巢八孔对齐，不再卡在孔与孔之间', async () => {
    const r = await rig();
    const ring = bulletRing(r, 0.62);
    expect(ring.radius).toBeGreaterThan(0.025);
    const delta = Math.atan2(Math.sin(8 * (ring.phase - EXPECTED_HOLE_PHASE)), Math.cos(8 * (ring.phase - EXPECTED_HOLE_PHASE))) / 8;
    expect(Math.abs(delta) * 180 / Math.PI, `弹头与孔位角相位差 ${(Math.abs(delta) * 180 / Math.PI).toFixed(2)}°`).toBeLessThan(4);
  });

  it('待机与开火时弹药仍藏在远处，修正没有漏进别的动作', async () => {
    const r = await rig();
    for (const [kind, p] of [['idle', 0], ['fire', 0.5]] as const) {
      const { bullets, drum } = centers(r, kind, p);
      expect(bullets.distanceTo(drum), `${kind} 时弹药不该出现在枪身上`).toBeGreaterThan(1);
    }
  });

  it('只平移 Reload 片段的 Bullets 位移轨，其余关键帧保持原样', async () => {
    const { animations } = await rawAnimations();
    const source = new Map(animations.flatMap(clip => clip.tracks.map(track => [clip.name + '/' + track.name, Array.from(track.values)] as const)));
    const r = await rig();
    const changed: string[] = [];
    for (const [kind, clip] of Object.entries(r.clips)) {
      for (const track of clip.tracks) {
        const clipName = animations.find(c => c.name === clip.name)?.name ?? clip.name;
        const before = source.get(clipName + '/' + track.name);
        if (!before) continue;
        const now = Array.from(track.values);
        if (now.length !== before.length || now.some((value, i) => Math.abs(value - before[i]) > 1e-5)) changed.push(kind + '/' + track.name);
      }
    }
    // 射击片段被过滤/重定时，这里只断言换弹片段中除 Bullets.position 外没有额外改写。
    expect(changed.filter(name => name.startsWith('reload/'))).toEqual(['reload/Bullets.position']);
  });
});
