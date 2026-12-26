import * as THREE from 'three';
import type { Encounter } from './encounter';
import type { RobotSprites } from './robotSprites';
import { look, pieces, signalMask, shapes, type Piece } from './zombieRig';

export interface ZombieBatch {
  addInstance(geometryId: number): number;
  deleteInstance(slot: number): void;
  setMatrixAt(slot: number, matrix: THREE.Matrix4): void;
  setColorAt(slot: number, color: THREE.Color): void;
}

export type ZombiePoses = ReadonlyMap<number, readonly THREE.Matrix4[]>;

/** 姿态只在当帧有效。外观可用着色器按当前相机转向，不能改动命中骨骼。 */
export interface ZombieAppearance {
  readonly geometries: readonly THREE.BufferGeometry[];
  readonly maxParts: number;
  readonly material: THREE.Material;
  sync(batch: ZombieBatch, encounter: Encounter, poses: ZombiePoses, breachProgress: number): void;
}

const icy = new THREE.Color(0x85daff),
  command = new THREE.Color(0x81dbce),
  warning = new THREE.Color(0xffba69);
interface Actor {
  skin: string;
  slots: number[];
  parts: Piece[];
  tint: string;
}
function material() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float metal; varying float enemyMetal;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n enemyMetal = metal;');
    shader.fragmentShader =
      'varying float enemyMetal;\n' +
      shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\n metalnessFactor = enemyMetal;',
      );
  };
  return m;
}

export class ZombieModels implements ZombieAppearance {
  readonly geometries = shapes;
  readonly maxParts = 28;
  readonly material = material();
  private actors = new Map<number, Actor>();
  private color = new THREE.Color();

  constructor(private readonly robots?: RobotSprites) {}

  sync(batch: ZombieBatch, encounter: Encounter, poses: ZombiePoses, breachProgress = 0) {
    this.robots?.sync(encounter, poses, breachProgress);
    for (const [id, a] of this.actors)
      if (!poses.has(id)) {
        for (const slot of a.slots) batch.deleteInstance(slot);
        this.actors.delete(id);
      }
    for (const z of encounter.zombies) {
      let a = this.actors.get(z.id);
      if (this.robots?.shows(z.kind)) {
        // 路障破甲后会沿用原 id 变为双足机，必须同时回收原来的所有模型槽。
        if (a) {
          for (const slot of a.slots) batch.deleteInstance(slot);
          this.actors.delete(z.id);
        }
        continue;
      }
      const skin = z.kind + '/' + look(z) + '/' + signalMask(z);
      if (!a || a.skin !== skin) {
        if (a) for (const slot of a.slots) batch.deleteInstance(slot);
        const parts = pieces(z);
        a = { skin, parts, slots: parts.map((p) => batch.addInstance(p.mesh)), tint: '' };
        this.actors.set(z.id, a);
      }
      const tint =
        (z.slowRemaining ?? 0) > 0
          ? 'ice'
          : z.specialState === 'windup'
            ? z.kind === 'howler'
              ? 'command'
              : 'warning'
            : (z.commandRemaining ?? 0) > 0
              ? 'command'
              : 'plain';
      const dim = encounter.failed && z.id !== encounter.breachedId;
      const key = tint + dim;
      if (key !== a.tint) {
        this.color.setHex(0xffffff);
        if (tint !== 'plain')
          this.color.lerp(tint === 'ice' ? icy : tint === 'command' ? command : warning, 0.72);
        if (dim) this.color.multiplyScalar(0.48);
        for (const slot of a.slots) batch.setColorAt(slot, this.color);
        a.tint = key;
      }
      const pose = poses.get(z.id)!;
      for (let i = 0; i < a.parts.length; i++) batch.setMatrixAt(a.slots[i], pose[a.parts[i].bone]);
    }
  }
}
