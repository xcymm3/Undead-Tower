import * as THREE from 'three';
import { cube } from './geometry';

/**
 * 一次性特效（弹道、火花、枪口烟、抛壳、技能冲击、闪电）的实例池。
 *
 * 原来每个特效都是独立的 `THREE.Mesh`：一次开火要建十几个对象，密集交火时同时存在
 * 一百多个网格，每次都是一条 draw call，还都带一份受光材质。这里改成三个固定容量的
 * `InstancedMesh`，按材质语义分层：
 *
 * - `lit`：受光的实体碎块（火花、枪口烟、抛壳、技能碎片），和原来的 `material(color)` 一致；
 * - `unlit`：不受光、参与色调映射的弹道与技能冲击，对应原来的 `tracerMaterial` / 技能材质；
 * - `glow`：不受光、不参与色调映射的闪电，对应原来的 `lightningMaterial`。
 *
 * 每层都是一条 draw call，未使用的槽位缩放为 0，不产生可见几何。
 * 位置 / 速度 / 缩放 / 朝向由调用方传入（调用方本来就各自新建向量，这里直接接管所有权）。
 */

export type EffectLayer = 'lit' | 'unlit' | 'glow';

export interface EffectSpec {
  position: THREE.Vector3;
  velocity?: THREE.Vector3;
  scale: THREE.Vector3;
  color: number;
  /** 存活时间（秒）。 */
  life: number;
  gravity?: number;
  spin?: boolean;
  shrink?: boolean;
  layer?: EffectLayer;
  /** 朝向；不给就是轴对齐。 */
  quaternion?: THREE.Quaternion;
}

interface LiveEffect {
  layer: EffectLayer;
  index: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  scale: THREE.Vector3;
  quaternion: THREE.Quaternion;
  life: number;
  gravity: number;
  spin: boolean;
  shrink: boolean;
}

/** 单层容量。三层合计远高于旧数组 200 的上限，正常玩法不会打满。 */
export const EFFECT_LAYER_CAPACITY = 160;
/** 同时存在的特效总数上限：超了就回收最早的一个，避免连爆时无限增长。 */
export const EFFECT_TOTAL_CAPACITY = 200;

export class EffectPool {
  readonly lit: THREE.InstancedMesh;
  readonly unlit: THREE.InstancedMesh;
  readonly glow: THREE.InstancedMesh;

  private readonly meshes: Record<EffectLayer, THREE.InstancedMesh>;
  private readonly slots: Record<EffectLayer, (LiveEffect | null)[]>;
  private readonly free: Record<EffectLayer, number[]>;
  private readonly dirty: Record<EffectLayer, boolean> = { lit: false, unlit: false, glow: false };
  private readonly live: LiveEffect[] = [];
  /** 每层当前活跃数量：为 0 时整批隐藏，空池不占 draw call 也不跑顶点。 */
  private readonly active: Record<EffectLayer, number> = { lit: 0, unlit: 0, glow: 0 };
  private readonly matrix = new THREE.Matrix4();
  private readonly spinX = new THREE.Quaternion();
  private readonly spinZ = new THREE.Quaternion();
  private readonly axisX = new THREE.Vector3(1, 0, 0);
  private readonly axisZ = new THREE.Vector3(0, 0, 1);
  private readonly color = new THREE.Color();

  constructor(capacity = EFFECT_LAYER_CAPACITY) {
    this.lit = this.build(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, flatShading: true }), capacity);
    this.unlit = this.build(new THREE.MeshBasicMaterial({ color: 0xffffff }), capacity);
    // 闪电要保持刺眼：不参与 ACES 色调映射，和原来的 lightningMaterial 一致。
    this.glow = this.build(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), capacity);
    this.meshes = { lit: this.lit, unlit: this.unlit, glow: this.glow };
    this.slots = {
      lit: new Array<LiveEffect | null>(capacity).fill(null),
      unlit: new Array<LiveEffect | null>(capacity).fill(null),
      glow: new Array<LiveEffect | null>(capacity).fill(null),
    };
    this.free = {
      lit: Array.from({ length: capacity }, (_, i) => capacity - 1 - i),
      unlit: Array.from({ length: capacity }, (_, i) => capacity - 1 - i),
      glow: Array.from({ length: capacity }, (_, i) => capacity - 1 - i),
    };
    this.matrix.makeScale(0, 0, 0);
    for (const mesh of Object.values(this.meshes)) {
      for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, this.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = false;
    }
  }

  private build(material: THREE.Material, capacity: number) {
    const mesh = new THREE.InstancedMesh(cube, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 特效散布在整个场景里，逐实例剔除反而更贵；整批剔除也没有意义。
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  }

  get count() {
    return this.live.length;
  }

  spawn(spec: EffectSpec) {
    const layer = spec.layer ?? 'lit';
    // 先按总数上限回收最早的，再取槽位：这样连爆时表现和旧的「超过上限就丢最老的」一致。
    if (this.live.length >= EFFECT_TOTAL_CAPACITY) this.release(this.live.shift()!);
    const index = this.free[layer].pop();
    if (index === undefined) return;
    const effect: LiveEffect = {
      layer, index,
      position: spec.position,
      velocity: spec.velocity ?? new THREE.Vector3(),
      scale: spec.scale,
      quaternion: spec.quaternion ?? new THREE.Quaternion(),
      life: spec.life,
      gravity: spec.gravity ?? 0,
      spin: spec.spin ?? false,
      shrink: spec.shrink ?? true,
    };
    this.slots[layer][index] = effect;
    this.live.push(effect);
    this.active[layer]++;
    this.color.setHex(spec.color);
    this.meshes[layer].setColorAt(index, this.color);
    this.dirty[layer] = true;
    this.write(effect);
  }

  update(delta: number) {
    if (!this.live.length || delta <= 0) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const effect = this.live[i];
      effect.life -= delta;
      if (effect.life <= 0) { this.release(effect); this.live.splice(i, 1); continue; }
      effect.velocity.y -= effect.gravity * delta;
      effect.position.addScaledVector(effect.velocity, delta);
      if (effect.spin) {
        this.spinX.setFromAxisAngle(this.axisX, delta * 8);
        this.spinZ.setFromAxisAngle(this.axisZ, delta * 5);
        effect.quaternion.multiply(this.spinX).multiply(this.spinZ);
      }
      if (effect.shrink) effect.scale.multiplyScalar(Math.exp(-delta * 3));
      this.write(effect);
    }
    this.upload();
  }

  clear() {
    for (const effect of this.live) this.release(effect);
    this.live.length = 0;
    this.upload();
  }

  /**
   * 把最近生成的一个特效沿某个方向挪开并抬高。
   * 死神之枪的四条弹道靠它错位，避免四条完全重合看起来像一条。
   */
  offsetLast(direction: THREE.Vector3, distance: number, lift: number) {
    const effect = this.live[this.live.length - 1];
    if (!effect) return;
    effect.position.addScaledVector(direction, distance);
    effect.position.y += lift;
    this.write(effect);
  }

  /** 把槽位写进实例矩阵；槽位归还时缩放清零，实例就不可见了。 */
  private write(effect: LiveEffect) {
    this.matrix.compose(effect.position, effect.quaternion, effect.scale);
    this.meshes[effect.layer].setMatrixAt(effect.index, this.matrix);
    this.dirty[effect.layer] = true;
  }

  private release(effect: LiveEffect) {
    this.matrix.makeScale(0, 0, 0);
    this.meshes[effect.layer].setMatrixAt(effect.index, this.matrix);
    this.slots[effect.layer][effect.index] = null;
    this.free[effect.layer].push(effect.index);
    this.active[effect.layer]--;
    this.dirty[effect.layer] = true;
  }

  private upload() {
    for (const layer of ['lit', 'unlit', 'glow'] as const) {
      if (!this.dirty[layer]) continue;
      const mesh = this.meshes[layer];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      // 空池整批隐藏：主界面/选枪界面没有特效时，这三层不产生任何绘制。
      mesh.visible = this.active[layer] > 0;
      this.dirty[layer] = false;
    }
  }

  /** 释放实例缓冲与材质；共享的立方体几何由 geometry 模块持有，不在这里销毁。 */
  dispose() {
    for (const mesh of Object.values(this.meshes)) {
      mesh.dispose();
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => material.dispose());
    }
    this.live.length = 0;
    this.active.lit = 0; this.active.unlit = 0; this.active.glow = 0;
  }
}
