import * as THREE from 'three';
import { SURVIVAL, zombieScale } from './config';
import type { Encounter } from './encounter';
import type { EffectPool } from './effectPool';

const ICE_SHELL = 0x8fdcff;
const ICE_CORE = 0xe9fbff;
const ICE_SHARD = 0xbdefff;

/**
 * 冰壳几何：二十面体转成非索引，再给每个三角面写一个固定的亮度。
 *
 * 夜景里只有很弱的环境光，靠光照算明暗的话整块冰会变成一坨均匀发光的蓝。
 * 把明暗直接烘进顶点色，棱面就一定看得见，而且不增加任何 draw call。
 */
function shellGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const tint = new THREE.Color(ICE_SHELL);
  for (let i = 0; i < position.count; i += 3) {
    const face = i / 3;
    const hash = Math.abs(Math.sin(face * 12.9898) * 43758.5453) % 1;
    const shade = 0.55 + hash * 0.5;
    for (let v = 0; v < 3; v++) {
      colors[(i + v) * 3] = tint.r * shade;
      colors[(i + v) * 3 + 1] = tint.g * shade;
      colors[(i + v) * 3 + 2] = tint.b * shade;
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * P90 冰冻视觉：把 frozenRemaining > 0 的僵尸整个封进一块半透明冰晶。
 *
 * 外层冰壳与内层亮芯各是一条 InstancedMesh draw call，位置每帧只来源于
 * `Encounter.zombies`；冻结开始与解冻各补几片碎冰，不新建 renderer 或 RAF。
 */
export class FrostPrisons extends THREE.Group {
  private readonly shell: THREE.InstancedMesh;
  private readonly core: THREE.InstancedMesh;
  private readonly transform = new THREE.Object3D();
  private readonly frozen = new Set<number>();
  private blocks = 0;
  private shatters = 0;

  constructor() {
    super();
    const capacity = SURVIVAL.maxZombies;
    this.shell = new THREE.InstancedMesh(
      shellGeometry(),
      new THREE.MeshBasicMaterial({
        // 面片亮度已经烘在顶点色里；这里只负责半透明与不加光照，夜景里棱面也清楚。
        vertexColors: true, transparent: true, opacity: 0.34,
        side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
      }),
      capacity,
    );
    this.core = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({
        color: ICE_CORE, transparent: true, opacity: 0.05, depthWrite: false,
        side: THREE.DoubleSide, toneMapped: false,
      }),
      capacity,
    );
    for (const mesh of [this.shell, this.core]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.add(mesh);
    }
    this.visible = false;
  }

  get frozenCount() { return this.blocks; }
  get shatterCount() { return this.shatters; }

  private shards(point: THREE.Vector3, effects: EffectPool | undefined, extraLife: number) {
    if (!effects) return;
    for (let n = 0; n < 7; n++) {
      const angle = n * Math.PI * 2 / 7;
      effects.spawn({
        position: point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 1.4, (Math.random() - 0.5) * 0.8)),
        velocity: new THREE.Vector3(Math.cos(angle) * (1.1 + Math.random()), 0.7 + Math.random() * 1.3, Math.sin(angle) * (1.1 + Math.random())),
        scale: new THREE.Vector3(0.08 + Math.random() * 0.09, 0.12 + Math.random() * 0.1, 0.08 + Math.random() * 0.09),
        color: ICE_SHARD, life: 0.34 + extraLife, gravity: 3.2, spin: true, layer: 'glow',
      });
    }
  }

  sync(encounter: Encounter, time: number, effects?: EffectPool) {
    const living = new Set<number>();
    let count = 0;
    for (const zombie of encounter.zombies) {
      if (zombie.health <= 0 || (zombie.frozenRemaining ?? 0) <= 0) continue;
      if (count >= SURVIVAL.maxZombies) break;
      living.add(zombie.id);
      const scale = zombieScale(zombie.kind);
      const height = 1.05 * scale;
      const bob = Math.sin(time * 2.2 + zombie.id * 1.7) * 0.025;
      this.transform.position.set(zombie.x, height + bob, zombie.z);
      this.transform.rotation.set(0, time * 0.22 + zombie.id * 0.73, 0.06 * Math.sin(time + zombie.id));
      this.transform.scale.set(0.78 * scale, 1.24 * scale, 0.78 * scale);
      this.transform.updateMatrix();
      this.shell.setMatrixAt(count, this.transform.matrix);
      this.transform.scale.set(0.5 * scale, 0.92 * scale, 0.5 * scale);
      this.transform.updateMatrix();
      this.core.setMatrixAt(count, this.transform.matrix);
      count++;
      if (!this.frozen.has(zombie.id)) this.shards(new THREE.Vector3(zombie.x, height, zombie.z), effects, 0);
    }
    for (const id of this.frozen) {
      if (living.has(id)) continue;
      this.shatters++;
      const spot = encounter.zombies.find(z => z.id === id);
      this.shards(new THREE.Vector3(spot?.x ?? 0, 1.1, spot?.z ?? -14), effects, 0.12);
    }
    this.frozen.clear();
    for (const id of living) this.frozen.add(id);
    this.blocks = count;
    this.shell.count = count;
    this.core.count = count;
    this.shell.instanceMatrix.needsUpdate = true;
    this.core.instanceMatrix.needsUpdate = true;
    this.shell.visible = count > 0;
    this.core.visible = count > 0;
    this.visible = count > 0;
  }

  reset() {
    this.frozen.clear();
    this.blocks = 0;
    this.shatters = 0;
    this.shell.count = 0;
    this.core.count = 0;
    this.shell.visible = false;
    this.core.visible = false;
    this.visible = false;
  }
}
