import * as THREE from 'three';
import { SURVIVAL, zombieScale, type ZombieKind } from './config';
import type { Encounter, Zombie } from './encounter';
import { SWALLOW_TIME, SUMMON_RISE_TIME } from './encounter';
import {
  bodyHits,
  bodyHitsFor,
  gearHits,
  look,
  makePose,
  pieces,
  poseZombie,
  signalMask,
  shapes,
  type Piece,
} from './zombieRig';

const unitBox = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
const icy = new THREE.Color(0x85daff),
  command = new THREE.Color(0x81dbce),
  warning = new THREE.Color(0xffba69);
interface Actor {
  skin: string;
  slots: number[];
  parts: Piece[];
  pose: THREE.Matrix4[];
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

/** All visible rigid joints share a geometry batch. Hit volumes follow those exact joints. */
export class ZombieField extends THREE.BatchedMesh {
  private enemies: Zombie[] = [];
  private encounter?: Encounter;
  private actors = new Map<number, Actor>();
  private queryPose = makePose();
  private queryCache = new Map<number, THREE.Matrix4[]>();
  private collisionOnly = false;
  private transform = new THREE.Matrix4();
  private inverse = new THREE.Matrix4();
  private localRay = new THREE.Ray();
  private point = new THREE.Vector3();
  private box = new THREE.Box3();
  private color = new THREE.Color();

  constructor() {
    super(
      SURVIVAL.maxZombies * 28,
      shapes.reduce((v, g) => v + g.attributes.position.count, 0),
      shapes.reduce((v, g) => v + g.index!.count, 0),
      material(),
    );
    for (const g of shapes) this.addGeometry(g);
    this.frustumCulled = false;
    this.perObjectFrustumCulled = false;
    this.sortObjects = false;
    this.castShadow = true;
    this.receiveShadow = true;
  }
  sync(encounter: Encounter, breachProgress = 0) {
    this.enemies = encounter.zombies;
    this.encounter = encounter;
    this.collisionOnly = false;
    const present = new Set(this.enemies.map((z) => z.id));
    for (const [id, a] of this.actors)
      if (!present.has(id)) {
        for (const slot of a.slots) this.deleteInstance(slot);
        this.actors.delete(id);
      }
    for (const z of this.enemies) {
      const skin = z.kind + '/' + look(z) + '/' + signalMask(z);
      let a = this.actors.get(z.id);
      if (!a || a.skin !== skin) {
        if (a) for (const slot of a.slots) this.deleteInstance(slot);
        const parts = pieces(z);
        a = { skin, parts, slots: parts.map((p) => this.addInstance(p.mesh)), pose: makePose(), tint: '' };
        this.actors.set(z.id, a);
      }
      poseZombie(z, encounter, a.pose, breachProgress * 2);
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
        for (const slot of a.slots) this.setColorAt(slot, this.color);
        a.tint = key;
      }
      // 召唤破土：riseRemaining 从 1.8 秒递减到 0，模型从地下 2.4 米线性升到地面。
      if ((z.riseRemaining ?? 0) > 0) {
        const emerged = 1 - Math.min(1, z.riseRemaining! / SUMMON_RISE_TIME);
        const lift = new THREE.Matrix4().makeTranslation(0, -2.4 * (1 - emerged), 0);
        for (const bone in a.pose) a.pose[bone].premultiply(lift);
      }
      // 被黑洞吞噬：0.9 秒内绕自身轴旋转着沉进地面，再由上层把尸体移出场景。
      if (z.swallowed && z.downTime > 0) {
        const progress = Math.max(0, Math.min(1, 1 - z.downTime / SWALLOW_TIME));
        const sink = new THREE.Matrix4()
          .makeTranslation(z.x, -progress * 1.9, z.z)
          .multiply(new THREE.Matrix4().makeRotationY(progress * Math.PI * 3))
          .multiply(new THREE.Matrix4().makeTranslation(-z.x, 0, -z.z));
        for (const bone in a.pose) a.pose[bone].premultiply(sink);
      }
      a.parts.forEach((p, i) => this.setMatrixAt(a.slots[i], a.pose[p.bone]));
    }
  }
  syncCollision(encounter: Encounter) {
    this.enemies = encounter.zombies;
    this.encounter = encounter;
    this.collisionOnly = true;
    this.queryCache.clear();
  }
  private poseOf(z: Zombie) {
    if (!this.collisionOnly) return this.actors.get(z.id)?.pose ?? this.queryPose;
    let pose = this.queryCache.get(z.id);
    if (!pose) {
      pose = makePose();
      poseZombie(z, this.encounter!, pose);
      this.queryCache.set(z.id, pose);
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
