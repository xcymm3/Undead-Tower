import * as THREE from 'three';
import { SURVIVAL, zombieScale, type ZombieKind } from './config';
import type { Encounter, Zombie } from './encounter';
import { SWALLOW_TIME, SUMMON_RISE_TIME } from './encounter';
import { ZombieModels, type ZombieAppearance } from './zombieAppearance';
import { bodyHits, bodyHitsFor, gearHits, makePose, poseZombie } from './zombieRig';

const unitBox = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));

/** 渲染和命中共用世界姿态。射线只查询骨骼命中盒，忽略外观几何及其透明边缘。 */
export class ZombieField extends THREE.BatchedMesh {
  private enemies: Zombie[] = [];
  private encounter?: Encounter;
  private poses = new Map<number, THREE.Matrix4[]>();
  private posePool: THREE.Matrix4[][] = [];
  private shift = new THREE.Matrix4();
  private shiftStep = new THREE.Matrix4();
  private transform = new THREE.Matrix4();
  private inverse = new THREE.Matrix4();
  private localRay = new THREE.Ray();
  private point = new THREE.Vector3();
  private box = new THREE.Box3();

  constructor(private readonly appearance: ZombieAppearance = new ZombieModels()) {
    super(
      SURVIVAL.maxZombies * appearance.maxParts,
      appearance.geometries.reduce((v, g) => v + g.attributes.position.count, 0),
      appearance.geometries.reduce((v, g) => v + (g.index?.count ?? 0), 0),
      appearance.material,
    );
    for (const geometry of appearance.geometries) this.addGeometry(geometry);
    this.frustumCulled = false;
    this.perObjectFrustumCulled = false;
    this.sortObjects = appearance.material.transparent;
    this.castShadow = true;
    this.receiveShadow = true;
  }

  sync(encounter: Encounter, breachProgress = 0) {
    this.syncCollision(encounter);
    for (const z of this.enemies) {
      const pose = this.poseOf(z, breachProgress * 2);
      // 召唤破土：riseRemaining 从 1.8 秒递减到 0，模型从地下 2.4 米线性升到地面。
      if ((z.riseRemaining ?? 0) > 0) {
        const emerged = 1 - Math.min(1, z.riseRemaining! / SUMMON_RISE_TIME);
        this.shift.makeTranslation(0, -2.4 * (1 - emerged), 0);
        for (const bone of pose) bone.premultiply(this.shift);
      }
      // 被黑洞吞噬：0.9 秒内绕自身轴旋转着沉进地面，再由上层把尸体移出场景。
      if (z.swallowed && z.downTime > 0) {
        const progress = Math.max(0, Math.min(1, 1 - z.downTime / SWALLOW_TIME));
        this.shift
          .makeTranslation(z.x, -progress * 1.9, z.z)
          .multiply(this.shiftStep.makeRotationY(progress * Math.PI * 3))
          .multiply(this.shiftStep.makeTranslation(-z.x, 0, -z.z));
        for (const bone of pose) bone.premultiply(this.shift);
      }
    }
    this.appearance.sync(this, encounter, this.poses, breachProgress);
  }

  /** 回放跳帧只在射线通过粗筛后采样原始骨骼，不写入渲染批次。 */
  syncCollision(encounter: Encounter) {
    this.enemies = encounter.zombies;
    this.encounter = encounter;
    this.poses.clear();
  }

  private poseOf(z: Zombie, breachTime = 0) {
    let pose = this.poses.get(z.id);
    if (!pose) {
      // 每帧按首次访问顺序复用槽位，避免切换皮肤或跳过绘制时反复分配矩阵。
      pose = this.posePool[this.poses.size] ??= makePose();
      poseZombie(z, this.encounter!, pose, breachTime);
      this.poses.set(z.id, pose);
    }
    return pose;
  }

  captureArmor(id: number, kind: ZombieKind) {
    const z = this.enemies.find((z) => z.id === id);
    if (!z) return [];
    const pose = this.poseOf(z);
    // 必须用调用方给的 kind：护甲打穿后僵尸已经降级成普通僵尸，模型命中体会跟着变。
    return bodyHits(kind)
      .filter((h) => h.armor)
      .map((h) => ({ matrix: new THREE.Matrix4().multiplyMatrices(pose[h.bone], h.local), color: h.color }));
  }
  override raycast(raycaster: THREE.Raycaster, intersections: THREE.Intersection[]) {
    this.enemies.forEach((z, index) => {
      if (z.health <= 0) return;
      const k = zombieScale(z.kind);
      this.box.min.set(z.x - 1.7 * k, -0.2, z.z - 1.7 * k);
      this.box.max.set(z.x + 1.7 * k, 3.4 * k, z.z + 1.7 * k);
      if (!raycaster.ray.intersectsBox(this.box)) return;
      const pose = this.poseOf(z);
      let nearest: THREE.Intersection | undefined;
      for (const set of [bodyHitsFor(z), gearHits(z.kind)])
        for (const h of set) {
          if (h.armor && z.armorHealth <= 0) continue;
          this.transform.multiplyMatrices(pose[h.bone], h.local);
          this.localRay.copy(raycaster.ray).applyMatrix4(this.inverse.copy(this.transform).invert());
          if (!this.localRay.intersectBox(unitBox, this.point)) continue;
          this.point.applyMatrix4(this.transform);
          const distance = this.point.distanceTo(raycaster.ray.origin);
          if (
            distance < raycaster.near ||
            distance > raycaster.far ||
            (nearest && nearest.distance <= distance)
          )
            continue;
          nearest = {
            distance,
            point: this.point.clone(),
            object: this,
            instanceId: index * 2 + Number(h.head),
          };
        }
      if (nearest) intersections.push(nearest);
    });
  }
  decode(hit: THREE.Intersection | undefined) {
    if (hit?.object !== this || hit.instanceId === undefined) return null;
    const z = this.enemies[Math.floor(hit.instanceId / 2)];
    return z ? { id: z.id, head: hit.instanceId % 2 === 1 } : null;
  }
}
