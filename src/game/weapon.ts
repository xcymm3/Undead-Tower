import * as THREE from 'three';
import { loadGlbModel } from '../../runtime/lightgame/1.1.0/tools/glb.mjs';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import rifleModel from '../assets/models/rifle.glb?url';
import p90Model from '../assets/models/p90.glb?url';
import pistolModel from '../assets/models/pistol.glb?url';
import revolverModel from '../assets/models/revolver.glb?url';
import sniperModel from '../assets/models/sniper.glb?url';
import { WEAPONS } from './weapons';
import { weaponAssetUrl } from './weaponAssets';
import type { WeaponDefinition, WeaponId } from './weapons';

/** 模型作为打包资源与主包一起部署，不再经 configs/assets.json 的地址，避免平台改写成失效的版本路径。 */
export const WEAPON_MODEL_URLS: Record<WeaponId, string> = {
  rifle: rifleModel, p90: p90Model, pistol: pistolModel, revolver: revolverModel, sniper: sniperModel,
};

type Pose = { node: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 };
const smooth = (t: number) => { t = THREE.MathUtils.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export type WeaponAnimation = 'idle' | 'fire' | 'reload';
// FBX 导出的 Blender 材质在 Three.js 中只有白色漫反射；按原部件名重建本地配色。
const MATERIAL_COLORS: Record<string, number> = {
  Metal: 0x647078, DarkMetal: 0x3b464d, DarkerMetal: 0x30383e,
  Black: 0x20292c, Barrels: 0x343f45, Barrel: 0x343f45, Muzzle: 0x242e33,
  Magazine: 0x38444a, Trigger: 0x899397, LightWood: 0x9c6945, DarkWood: 0x583b29, Wood: 0x7d5135,
  BulletYellow: 0xcaa34c, BulletOrange: 0xb37845, BulletTip: 0xb58d57, BulletRed: 0x984038, Green: 0x53624b,
  'Material.001': 0x263438, 'Material.002': 0x697b74, 'Material.003': 0x4b5b50, 'Material.004': 0x303d36,
};

/**
 * 左轮弹药的装填对位修正，分两步，单位分别为 `Bullets` 骨骼局部坐标与绑定空间弧度。
 *
 * 原模型把 `Bullets`（弹药）与 `Drum`（弹巢）并列挂在 `Control` 下，导出时每个可动
 * 部件又是 `Control` 与自身骨骼各 50% 权重。换弹中段八发子弹围成的圆环比弹巢的八个
 * 孔位高约 0.022 个模型单位，且整圈正好错开半个孔位（22.5°）：画面上子弹浮在枪管
 * 上方、卡在孔与孔之间。这里给 Reload 片段的 Bullets 位移轨加常量平移让两圈同心，
 * 再把 Bullet* 顶点绕绑定空间的弹巢轴整圈转 22.5°，让弹头逐一落进孔里。
 * 平移量由 tests/unit/revolver-alignment.test.ts 用蒙皮顶点在 p=0.55 标定；50/50
 * 权重会吃掉一半骨骼位移，所以必须先求位移雅可比，不能把画面偏差直接当成骨骼偏差。
 */
const REVOLVER_BULLET_SEAT: readonly [number, number, number] = [0.23425, -0.35479, 0.67730];

/** 让出一帧，避免五把枪的解析与造型计算挤在同一帧里阻塞首屏。 */
const nextSlice = () => new Promise<void>(resolve => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
  else setTimeout(resolve, 0);
});
/** 单把枪最多尝试三次：重载页面或弱网时的一次失败不再直接判定模型不可用。 */
const LOAD_ATTEMPTS = 3;
const LOAD_BACKOFF_MS = 400;
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
/** 错误提示只保留一行可读原因（HTTP 状态、解析失败等），便于判断是网络还是资源问题。 */
const describeError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, ' ').trim().slice(0, 80);
};

/**
 * 左轮的 8 发子弹与弹巢的 8 个孔在绑定姿态里相差半个孔位（22.5°），
 * 换弹时弹头会整齐地卡在孔与孔之间。模型里每发子弹自身沿弹巢轴旋转对称，
 * 所以把 Bullet* 顶点绕绑定空间的弹巢轴（Y）整圈转 22.5° 就能对准孔位，
 * 不必改动画轨；环心不变，之前标定的位移修正仍然成立。
 */
const REVOLVER_BULLET_PHASE = 22.5 * Math.PI / 180;
function alignRevolverBullets(model: THREE.Group) {
  // FBX 导出的 60 个网格共用同一个 position 属性，各自只用索引切出一小块；
  // 先取所有 Bullet* 网格的索引并集，确保每一发子弹的顶点都恰好被转一次。
  const indices = new Set<number>();
  const attributes = new Set<THREE.BufferAttribute | THREE.InterleavedBufferAttribute>();
  model.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    if (!materials.some(material => /^Bullet/.test(material.name))) return;
    const position = node.geometry.attributes.position;
    attributes.add(position);
    const index = node.geometry.index;
    for (let k = 0; k < (index?.count ?? position.count); k++) indices.add(index ? index.getX(k) : k);
  });
  if (!indices.size || attributes.size !== 1) return;
  const position = [...attributes][0];
  let cx = 0, cz = 0;
  for (const i of indices) { cx += position.getX(i); cz += position.getZ(i); }
  cx /= indices.size; cz /= indices.size;
  const cos = Math.cos(REVOLVER_BULLET_PHASE), sin = Math.sin(REVOLVER_BULLET_PHASE);
  for (const i of indices) {
    const dx = position.getX(i) - cx, dz = position.getZ(i) - cz;
    position.setX(i, cx + dx * cos - dz * sin);
    position.setZ(i, cz + dx * sin + dz * cos);
  }
  for (const attribute of attributes) attribute.needsUpdate = true;
}

export function prepareWeapon(model: THREE.Group, definition: WeaponDefinition) {
  // 原资源的左轮网格与弹药骨骼同名，否则 AnimationMixer 会错误地移动整个网格。
  model.traverse(node => { if (node instanceof THREE.Mesh && node.name === 'Bullets') node.name = 'RevolverMesh'; });
  if (definition.id === 'revolver') alignRevolverBullets(model);
  const fireSource = model.animations.find(clip => clip.name.endsWith('|FireWOBullet'))
    ?? model.animations.find(clip => clip.name.includes('Armature|Fire'))!;
  const reloadSource = model.animations.find(clip => clip.name.endsWith('|Reload'))!;
  if (!fireSource || !reloadSource) throw new Error(`缺少枪械动画：${definition.id}`);
  const mixer = new THREE.AnimationMixer(model);
  const initial = mixer.clipAction(fireSource); initial.play(); mixer.update(0); model.updateMatrixWorld(true);
  const rest: Pose[] = [];
  model.traverse(node => rest.push({ node, position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() }));
  mixer.stopAllAction();
  const restore = () => rest.forEach(p => { p.node.position.copy(p.position); p.node.quaternion.copy(p.quaternion); p.node.scale.copy(p.scale); });
  restore(); model.updateMatrixWorld(true);
  const boneNames = new Set<string>(); model.traverse(node => { if (node instanceof THREE.Bone) boneNames.add(node.name); });
  const clip = (source: THREE.AnimationClip, firing: boolean) => new THREE.AnimationClip(source.name, source.duration,
    source.tracks.filter(track => { const name = track.name.slice(0, track.name.lastIndexOf('.')); return boneNames.has(name) && (!firing || name !== 'Control'); }).map(track => track.clone()));
  const clips = { fire: clip(fireSource, true), reload: clip(reloadSource, false) };
  if (definition.id === 'revolver') {
    for (const track of clips.reload.tracks) {
      if (track.name !== 'Bullets.position') continue;
      const values = track.values as Float32Array;
      for (let i = 0; i < values.length; i += 3) {
        values[i] += REVOLVER_BULLET_SEAT[0];
        values[i + 1] += REVOLVER_BULLET_SEAT[1];
        values[i + 2] += REVOLVER_BULLET_SEAT[2];
      }
    }
  }
  // 原包把狙击枪的枪栓运动放在 Reload 中；射击后也复用这些局部轨迹，不带动弹匣。
  const cycleBone = definition.id === 'sniper' ? 'Handle' : null;
  if (cycleBone) for (const track of reloadSource.tracks.filter(track => track.name.startsWith(`${cycleBone}.`))) {
    const cycle = track.clone();
    cycle.times = Float32Array.from(track.times, t => clips.fire.duration * (0.18 + 0.72 * t / reloadSource.duration));
    clips.fire.tracks = clips.fire.tracks.filter(existing => existing.name !== cycle.name);
    clips.fire.tracks.push(cycle);
  }
  const actions = { fire: mixer.clipAction(clips.fire), reload: mixer.clipAction(clips.reload) };
  const axisRotation = new THREE.Matrix4().makeRotationY(definition.rotationY);
  const oldMaterials = new Set<THREE.Material>();
  // 每个网格一次配好材质与变换矩阵；顶点扫描只复用同一个临时向量，避免逐顶点分配。
  const parts: { mesh: THREE.SkinnedMesh | THREE.Mesh; matrix: THREE.Matrix4; skin?: { index: THREE.BufferAttribute; weight: THREE.BufferAttribute; bones: THREE.Bone[] } }[] = [];
  model.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const convert = (material: THREE.Material) => {
      if (material instanceof THREE.MeshStandardMaterial && material.vertexColors) return material;
      oldMaterials.add(material);
      return new THREE.MeshStandardMaterial({ name: material.name, color: MATERIAL_COLORS[material.name] ?? 0x59636a,
        roughness: /Wood|Green|Material/.test(material.name) ? 0.9 : 0.55,
        metalness: /Wood|Green|Material/.test(material.name) ? 0 : 0.28, flatShading: true });
    };
    node.material = Array.isArray(node.material) ? node.material.map(convert) : convert(node.material);
    node.castShadow = false; node.receiveShadow = false; node.frustumCulled = false;
    const matrix = new THREE.Matrix4().multiplyMatrices(axisRotation, node.matrixWorld);
    const skin = node instanceof THREE.SkinnedMesh
      ? { index: node.geometry.attributes.skinIndex, weight: node.geometry.attributes.skinWeight, bones: node.skeleton.bones }
      : undefined;
    parts.push({ mesh: node, matrix, skin });
  });
  oldMaterials.forEach(material => material.dispose());
  const vertex = new THREE.Vector3();
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  /** 发射物/快速装填器在原始待机中藏在远处，不能参与枪身尺寸或枪口的计算。 */
  const bodyVertex = (part: typeof parts[number], index: number) => {
    if (!part.skin) return true;
    let bodyWeight = 0;
    for (let j = 0; j < 4; j++) {
      const bone = part.skin.bones[part.skin.index.getComponent(index, j)];
      if (bone && !['Bullet', 'Bullets', 'Quick'].includes(bone.name)) bodyWeight += part.skin.weight.getComponent(index, j);
    }
    return bodyWeight >= 0.5;
  };
  for (const part of parts) {
    const count = part.mesh.geometry.attributes.position.count;
    for (let i = 0; i < count; i++) {
      if (!bodyVertex(part, i)) continue;
      part.mesh.getVertexPosition(i, vertex).applyMatrix4(part.matrix);
      if (vertex.x < bounds.minX) bounds.minX = vertex.x;
      if (vertex.x > bounds.maxX) bounds.maxX = vertex.x;
      if (vertex.y < bounds.minY) bounds.minY = vertex.y;
      if (vertex.y > bounds.maxY) bounds.maxY = vertex.y;
      if (vertex.z < bounds.minZ) bounds.minZ = vertex.z;
      if (vertex.z > bounds.maxZ) bounds.maxZ = vertex.z;
    }
  }
  const length = bounds.maxZ - bounds.minZ;
  const frontZ = bounds.minZ + length * 0.015;
  const front = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const part of parts) {
    const count = part.mesh.geometry.attributes.position.count;
    for (let i = 0; i < count; i++) {
      if (!bodyVertex(part, i)) continue;
      part.mesh.getVertexPosition(i, vertex).applyMatrix4(part.matrix);
      if (vertex.z >= frontZ) continue;
      if (vertex.x < front.minX) front.minX = vertex.x;
      if (vertex.x > front.maxX) front.maxX = vertex.x;
      if (vertex.y < front.minY) front.minY = vertex.y;
      if (vertex.y > front.maxY) front.maxY = vertex.y;
      if (vertex.z < front.minZ) front.minZ = vertex.z;
      if (vertex.z > front.maxZ) front.maxZ = vertex.z;
    }
  }
  const frontCenter = Number.isFinite(front.minX)
    ? new THREE.Vector3((front.minX + front.maxX) / 2, (front.minY + front.maxY) / 2, (front.minZ + front.maxZ) / 2)
    : new THREE.Vector3();
  const scale = definition.length / length;
  const holder = new THREE.Group(), orientation = new THREE.Group();
  orientation.rotation.y = definition.rotationY; orientation.add(model); holder.add(orientation);
  holder.scale.setScalar(scale);
  const muzzleZ = -definition.length * 0.72;
  holder.position.set(-frontCenter.x * scale, -frontCenter.y * scale, muzzleZ - frontCenter.z * scale);
  let lastKind = '', lastProgress = -1;
  const sample = (kind: WeaponAnimation, progress = 0) => {
    if (lastKind === kind && lastProgress === progress) return;
    lastKind = kind; lastProgress = progress;
    mixer.stopAllAction(); restore();
    if (kind !== 'idle') {
      const action = actions[kind]; action.reset().setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true;
      const clamped = THREE.MathUtils.clamp(progress, 0, 1);
      action.play(); action.paused = true; action.time = clamped * clips[kind].duration; mixer.update(0);
      // 片段两端回到统一待机姿态，消除不同导出动作间的位姿跳变。
      const weight = smooth(clamped / 0.08) * smooth((1 - clamped) / 0.12);
      if (weight === 0) restore();
      else rest.forEach(p => {
        p.node.position.lerp(p.position, 1 - weight);
        // 从当前采样姿态向待机插值，避免 slerpQuaternions 的目标别名覆盖动画旋转。
        p.node.quaternion.slerp(p.quaternion, 1 - weight);
        p.node.scale.lerp(p.scale, 1 - weight);
      });
    }
    model.updateMatrixWorld(true);
  };
  sample('idle');
  return { holder, model, sample, muzzleZ, clips, mixer, rest, diagnostics: () => ({ kind: lastKind, progress: lastProgress, bones: rest.filter(p => p.node instanceof THREE.Bone).map(p => ({ name: p.node.name, position: p.node.position.toArray(), quaternion: p.node.quaternion.toArray() })) }) };
}

export class WeaponView {
  readonly root = new THREE.Group();
  readonly offhand = new THREE.Group();
  readonly offhandMuzzle = new THREE.Object3D();
  readonly offhandFlash = new THREE.Group();
  /** 倾泻火力：双枪变四枪时，左右两边各多出的一把。 */
  readonly extraLeft = new THREE.Group();
  readonly extraRight = new THREE.Group();
  readonly extraLeftMuzzle = new THREE.Object3D();
  readonly extraRightMuzzle = new THREE.Object3D();
  readonly extraLeftFlash = new THREE.Group();
  readonly extraRightFlash = new THREE.Group();
  readonly muzzle = new THREE.Object3D();
  readonly flash = new THREE.Group();
  readonly light = new THREE.PointLight(0xffc36b, 0, 8, 2);
  /** 当前优先枪械就绪；先让玩家能用第一把枪，而不是等五把全部解析完。 */
  readonly firstReady: Promise<void>;
  /** 全部枪械就绪；延迟加载时在 beginLoading 之后才有实际任务。 */
  ready: Promise<void> = Promise.resolve();
  private started = false;
  private resolveFirst: () => void = () => {};
  readonly failed = new Set<WeaponId>();
  /** 每把枪最后一次失败原因，用于错误提示里给出可判断的细节。 */
  readonly failures = new Map<WeaponId, string>();
  /** 任意一把就绪或失败后触发，调用方据此刷新开始按钮。 */
  onChange?: () => void;
  private rigs: (ReturnType<typeof prepareWeapon> | null)[];
  private offhandRig?: ReturnType<typeof prepareWeapon>;
  private extraLeftRig?: ReturnType<typeof prepareWeapon>;
  private extraRightRig?: ReturnType<typeof prepareWeapon>;
  private active = 0;
  /** 技能红光状态：null 表示恢复原样。 */
  private glow?: { color: number; strength: number };
  /** 所有枪械材质共享的边缘光强度（fresnel），只亮轮廓、不把枪身染色。 */
  private rimUniform = { value: 0 };
  /** 轮廓光颜色：步枪/西部快枪偏红、狙击偏蓝，走同一个 uniform。 */
  private rimColor = { value: new THREE.Color(0xb3241a) };
  private rimPatched = new WeakSet<THREE.Material>();
  private disposed = false;
  private order: number[];
  loaded = false;
  constructor(private renderer: THREE.WebGLRenderer, priority: WeaponId = 'pistol', autoStart = true) {
    this.root.add(this.muzzle); this.muzzle.add(this.flash, this.light);
    const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), new THREE.MeshBasicMaterial({ color: 0xffdd86, depthWrite: false }));
    flame.scale.set(0.75, 0.75, 2.6); flame.position.z = -0.065; this.flash.add(flame); this.flash.visible = false;
    this.offhand.add(this.offhandMuzzle); this.offhandMuzzle.add(this.offhandFlash);
    this.offhandFlash.add(flame.clone()); this.offhand.visible = false;
    this.extraLeft.add(this.extraLeftMuzzle); this.extraLeftMuzzle.add(this.extraLeftFlash);
    this.extraLeftFlash.add(flame.clone()); this.extraLeft.visible = false;
    this.extraRight.add(this.extraRightMuzzle); this.extraRightMuzzle.add(this.extraRightFlash);
    this.extraRightFlash.add(flame.clone()); this.extraRight.visible = false;
    this.rigs = WEAPONS.map(() => null);
    const first = WEAPONS.findIndex(gun => gun.id === priority);
    this.order = [first, ...WEAPONS.map((_, index) => index)].filter((value, index, all) => value >= 0 && all.indexOf(value) === index);
    this.firstReady = new Promise<void>(resolve => { this.resolveFirst = resolve; });
    if (autoStart) this.beginLoading();
  }

  /** 首页只显示静态立绘：真正开始游戏时才下载并解析模型；优先加载当前选中的枪。 */
  beginLoading(priority?: WeaponId) {
    if (this.started || this.disposed) return;
    this.started = true;
    const first = priority ? WEAPONS.findIndex(gun => gun.id === priority) : -1;
    if (first >= 0) this.order = [first, ...WEAPONS.map((_, index) => index)].filter((value, index, all) => value >= 0 && all.indexOf(value) === index);
    this.ready = this.loadAll(this.resolveFirst);
  }

  get loading() { return this.started; }

  private async loadAll(firstReady: () => void) {
    let resolved = false;
    for (const index of this.order) {
      await this.loadOne(index);
      if (this.disposed) return;
      if (!resolved && this.rigs[index]) { resolved = true; firstReady(); }
      await nextSlice();
      if (this.disposed) return;
    }
    this.loaded = true;
    this.onChange?.();
  }

  private async loadOne(index: number) {
    const definition = WEAPONS[index];
    const source = WEAPON_MODEL_URLS[definition.id];
    for (let attempt = 0; attempt < LOAD_ATTEMPTS; attempt++) {
      try {
        const gltf = await loadGlbModel(THREE, this.renderer, weaponAssetUrl(source, attempt, document.baseURI));
        if (this.disposed) return;
        const model = gltf.scene;
        model.animations = gltf.animations;
        if (definition.id === 'pistol' && !this.offhandRig) {
          // 双枪与四枪共用同一套手枪模型：一次多解析两份，倾泻火力期间直接切出来。
          const copies = [clone(model) as THREE.Group, clone(model) as THREE.Group, clone(model) as THREE.Group];
          for (const copy of copies) copy.animations = model.animations;
          const offhand = prepareWeapon(copies[0], definition);
          if (this.disposed) { disposeModel(offhand.holder); return; }
          this.offhandRig = offhand; this.offhand.add(offhand.holder); this.offhandMuzzle.position.z = offhand.muzzleZ;
          const extraLeft = prepareWeapon(copies[1], definition);
          const extraRight = prepareWeapon(copies[2], definition);
          if (this.disposed) { disposeModel(extraLeft.holder); disposeModel(extraRight.holder); return; }
          this.extraLeftRig = extraLeft; this.extraLeft.add(extraLeft.holder); this.extraLeftMuzzle.position.z = extraLeft.muzzleZ;
          this.extraRightRig = extraRight; this.extraRight.add(extraRight.holder); this.extraRightMuzzle.position.z = extraRight.muzzleZ;
        }
        const rig = prepareWeapon(model, definition);
        if (this.disposed) { disposeModel(rig.holder); return; }
        rig.holder.visible = false; this.rigs[index] = rig; this.root.add(rig.holder);
        if (index === this.active) this.select(this.active);
        this.failures.delete(definition.id);
        this.onChange?.();
        return;
      } catch (error) {
        const reason = describeError(error);
        console.error(`[weapon] ${definition.id} 第 ${attempt + 1}/${LOAD_ATTEMPTS} 次加载失败`, error);
        if (this.disposed) return;
        if (attempt < LOAD_ATTEMPTS - 1) await wait(LOAD_BACKOFF_MS * (attempt + 1));
        else this.failures.set(definition.id, reason);
      }
    }
    if (this.disposed) return;
    this.failed.add(definition.id);
    this.onChange?.();
  }

  isReady(index: number) { return this.rigs[index] !== null; }

  /** 重新加载失败过的枪械，返回仍然失败的列表。 */
  async retryFailed() {
    if (this.disposed) return [];
    const pending = [...this.failed];
    if (!pending.length) return [];
    this.failed.clear();
    for (const id of pending) {
      const index = WEAPONS.findIndex(gun => gun.id === id);
      if (index < 0) continue;
      this.failures.delete(id);
      await this.loadOne(index);
    }
    return [...this.failed];
  }

  /** 当前枪械最后一次加载失败的原因，没有失败时为空串。 */
  failureReason(id: WeaponId) { return this.failures.get(id) ?? ''; }
  get(index: number) { return this.rigs[index] ?? undefined; }
  /**
   * 技能期间的枪身轮廓光：给材质注入 fresnel 边缘项，只让轮廓发亮，枪身本身不染色。
   * 强度与颜色各走一个共享 uniform，逐帧调用只改数字，不用重建材质。
   */
  setSkillGlow(color?: number, strength = 0.9) {
    const next = color === undefined ? undefined : { color, strength };
    if (JSON.stringify(next) === JSON.stringify(this.glow)) return;
    this.glow = next;
    this.rimUniform.value = next ? strength : 0;
    if (next) {
      this.rimColor.value.setHex(color!);
      this.rigs.forEach(rig => rig?.holder.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) if (material instanceof THREE.MeshStandardMaterial) this.patchRim(material);
      }));
    }
  }

  /** 枪身材质的原始颜色，染色时从这里插值回去，不会越染越偏。 */
  private tintBase = new WeakMap<THREE.MeshStandardMaterial, THREE.Color>();

  /**
   * 杀戮时刻的枪身染色：把当前这把枪的所有材质基色向目标色插值。
   *
   * 不传参数就恢复原色；传 from/to/progress 时按进度在两种颜色之间过渡，
   * 所以「每击杀一只就变金一点」只需要递增 progress，不用为每一档准备材质。
   */
  /** 当前的枪身染色目标色（null 表示未染色），只读给验收用。 */
  private tint: number | null = null;
  /** 正在被染色的那把枪。切枪后 active 已经变了，恢复原色必须作用回它。 */
  private tintedRig = -1;
  setBodyTint(from?: number, to?: number, progress = 0) {
    const index = from === undefined && this.tintedRig >= 0 ? this.tintedRig : this.active;
    const rig = this.rigs[index];
    if (!rig) return;
    this.tintedRig = from === undefined ? -1 : index;
    this.tint = from === undefined ? null : new THREE.Color(from).lerp(new THREE.Color(to ?? from), THREE.MathUtils.clamp(progress, 0, 1)).getHex();
    const target = from === undefined ? null
      : new THREE.Color(from).lerp(new THREE.Color(to ?? from), THREE.MathUtils.clamp(progress, 0, 1));
    rig.holder.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue;
        let base = this.tintBase.get(material);
        if (!base) { base = material.color.clone(); this.tintBase.set(material, base); }
        material.color.copy(base);
        if (target) material.color.lerp(target, .82);
      }
    });
  }

  private patchRim(material: THREE.MeshStandardMaterial) {
    if (this.rimPatched.has(material)) return;
    this.rimPatched.add(material);
    const uniform = this.rimUniform, rimColor = this.rimColor;
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      previous?.call(material, shader, renderer);
      shader.uniforms.uRimStrength = uniform;
      shader.uniforms.uRimColor = rimColor;
      shader.fragmentShader = `uniform float uRimStrength;\nuniform vec3 uRimColor;\n` + shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `float weaponRim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
         gl_FragColor.rgb += uRimColor * pow(weaponRim, 2.4) * uRimStrength;
         #include <dithering_fragment>`,
      );
    };
    material.customProgramCacheKey = () => 'weapon-rim-glow';
    material.needsUpdate = true;
  }

  select(index: number) {
    this.active = index;
    this.rigs.forEach((rig, i) => { if (!rig) return; rig.holder.visible = i === index; if (i === index) rig.sample('idle'); });
    this.muzzle.position.set(0, 0, this.rigs[index]?.muzzleZ ?? -0.65);
    this.flash.visible = false; this.light.intensity = 0;
  }
  /** 双持时只让开火的那只手做动作，另一只立刻回待机，两把枪不会同时播出射击动作。 */
  animate(kind: WeaponAnimation, progress: number, hand: 'primary' | 'offhand' | 'both' = 'both') {
    const primary = this.rigs[this.active], offhand = this.offhand.visible ? this.offhandRig : undefined;
    if (hand !== 'offhand') primary?.sample(kind, progress);
    if (hand !== 'primary') offhand?.sample(kind, progress);
    if (kind === 'fire' && hand !== 'both') {
      if (hand === 'primary') offhand?.sample('idle');
      else primary?.sample('idle');
    }
  }
  /** 倾泻火力：四枪时左右各多出一把，由这里统一切换显示。 */
  setBarrage(visible: boolean) {
    this.extraLeft.visible = visible;
    this.extraRight.visible = visible;
  }
  /** 同侧那把副枪跟着主枪一起播放同一个动作，另一侧由调用方保持待机。 */
  animateExtra(kind: WeaponAnimation, progress: number, side: 'left' | 'right') {
    (side === 'left' ? this.extraLeftRig : this.extraRightRig)?.sample(kind, progress);
  }
  diagnostics() {
    const rig = this.rigs[this.active];
    return { loaded: this.isReady(this.active), model: WEAPONS[this.active].model, readyCount: this.rigs.filter(Boolean).length, failed: [...this.failed], failures: Object.fromEntries(this.failures), tint: this.tint,
      visibleModels: this.rigs.filter(rig => rig?.holder.visible).length, ...rig?.diagnostics() };
  }
  dispose() { this.disposed = true; [...this.rigs, this.offhandRig, this.extraLeftRig, this.extraRightRig].forEach(rig => {
    if (!rig) return;
    rig.mixer.stopAllAction(); rig.mixer.uncacheRoot(rig.model);
    rig.model.traverse(node => { if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose(); });
  }); }
}
function disposeModel(root: THREE.Object3D) {
  root.traverse(node => { if (node instanceof THREE.Mesh) { if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose(); node.geometry.dispose(); (Array.isArray(node.material) ? node.material : [node.material]).forEach(m => m.dispose()); } });
}
