import * as T from 'three';
import { CONFIG, SURVIVAL, type ZombieKind } from './config';
import { SUMMON_RISE_TIME, SWALLOW_TIME, type Encounter, type Zombie } from './encounter';
import { bodyHitsFor } from './zombieRig';
import type { ZombiePoses } from './zombieAppearance';
import { isRobotKind, type RobotKind } from './robotPortrait';
import { RobotBatch, RobotPlane } from './robotBatch';
import { RobotAnimator, RobotMotion } from './robotAnimation';

const orange = new T.Color(0xffac43);
const mint = new T.Color(0x6bf1d3);
const ice = new T.Color(0x8cdaff);

class Actor extends RobotMotion {
  readonly head = new T.Vector3();
  readonly foot = new T.Vector3();
}

/** 精灵不会进入 world.surfaces。摄像机运动只影响绘制，不回写姿态或活动状态。 */
export class RobotSprites extends T.Group {
  private readonly pages: RobotPage[] = [];
  private readonly eye = new T.Vector3();
  private readonly scratch = new T.Matrix4();
  // 回合重启会复用数字 id，破甲和受击时间只跟随这一只实际的敌人。
  private readonly actors = new WeakMap<Zombie, Actor>();
  private readonly active: Actor[] = [];
  private time = 0;

  constructor(
    private readonly rig: T.Texture = new T.TextureLoader().load(new URL('../assets/robots/rig.png', import.meta.url).href),
    private readonly effects: T.Texture = new T.TextureLoader().load(new URL('../assets/robots/effects.png', import.meta.url).href),
  ) {
    super();
    this.addPage();
  }

  private addPage() {
    const page = new RobotPage(this.rig, this.effects);
    this.pages.push(page);
    this.add(page);
  }

  shows(kind: ZombieKind): kind is RobotKind {
    // 本地图集解码前沿用模型，避免慢设备首次进入或文件异常时敌人隐形。
    return isRobotKind(kind) && !!this.rig.image && !!this.effects.image;
  }

  sync(encounter: Encounter, poses: ZombiePoses, breachProgress = 0) {
    this.active.length = 0;
    this.time = encounter.elapsed;
    for (const z of encounter.zombies) {
      if (!this.shows(z.kind)) continue;
      let a = this.actors.get(z);
      if (!a) {
        a = new Actor(z, z.kind);
        a.head.set(z.x, 1.8, z.z);
        this.actors.set(z, a);
      }
      const attacker = encounter.failed && encounter.breachedId === z.id;
      a.breach = attacker ? breachProgress : 0;
      a.dim = encounter.failed && !attacker;
      a.update(z.kind, this.time + a.breach * 2);
      const life = z.swallowed ? SWALLOW_TIME : encounter.mode === 'practice' ? CONFIG.target.respawn : .85;
      a.death = z.health > 0 ? 0 : Math.max(0, life - z.downTime);
      const lift = -2.4 * Math.min(1, (z.riseRemaining ?? 0) / SUMMON_RISE_TIME);
      a.foot.set(z.x, lift, z.z);
      if (z.health > 0) {
        const head = bodyHitsFor(z).find(part => part.head && !part.armor)!;
        this.scratch.multiplyMatrices(poses.get(z.id)![head.bone], head.local);
        a.head.setFromMatrixPosition(this.scratch);
      }
      this.active.push(a);
    }
  }

  draw(camera: T.Camera) {
    camera.getWorldPosition(this.eye);
    // 256 限制普通刷怪，舞王额外召唤的机器人仍须显示。按需加批次，波次结束后复用。
    while (this.active.length > this.pages.length * SURVIVAL.maxZombies) this.addPage();
    for (let i = 0; i < this.pages.length; i++) {
      this.pages[i].draw(this.eye, this.active, i * SURVIVAL.maxZombies, this.time);
    }
  }
}

class RobotPage extends T.Group {
  private readonly body: RobotBatch;
  private readonly effects: RobotBatch;
  private readonly plane = new RobotPlane();
  private readonly animator: RobotAnimator;
  private readonly scratch = new T.Matrix4();
  private readonly shadows = new T.InstancedMesh(
    new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x160f2e, transparent: true, opacity: .50, depthWrite: false }),
    SURVIVAL.maxZombies,
  );
  private readonly signals = new T.InstancedMesh(
    new T.RingGeometry(.89, .96, 36).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ toneMapped: false }),
    SURVIVAL.maxZombies,
  );
  constructor(rig: T.Texture, effects: T.Texture) {
    super();
    // 各机型共用两个批次。火花和电弧的透明边缘较细，保留更低透明度的像素。
    this.body = new RobotBatch(rig, SURVIVAL.maxZombies * 10);
    this.effects = new RobotBatch(effects, SURVIVAL.maxZombies * 12, .22);
    this.animator = new RobotAnimator(this.body, this.effects, this.plane);
    for (const mesh of [this.shadows, this.signals]) {
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
    }
    this.add(this.shadows, this.signals, this.body, this.effects);
  }

  draw(eye: T.Vector3, actors: readonly Actor[], start: number, time: number) {
    this.shadows.count = this.signals.count = 0;
    const end = Math.min(start + SURVIVAL.maxZombies, actors.length);
    for (let i = start; i < end; i++) {
      const a = actors[i];
      const z = a.enemy;
      this.plane.face(eye, a.head, a.foot);
      this.animator.draw(a, time);
      const radius = a.kind === 'bucket' ? 1.02 : a.kind === 'charger' ? .86 : .68;
      const size = radius * Math.max(0, 1 - a.death * 2.6);
      if (size > 0 && a.foot.y >= 0) {
        // 骑行道标线最高 .0575 米。阴影需要浮在标线上方，避免远处闪烁。
        this.scratch.makeScale(size, 1, size * .67).setPosition(z.x, .066, z.z);
        this.shadows.setMatrixAt(this.shadows.count++, this.scratch);
      }
      const warning = z.specialState === 'windup';
      const signal = warning ? orange : (z.commandRemaining ?? 0) > 0 ? mint : (z.slowRemaining ?? 0) > 0 ? ice : null;
      if (signal && z.health > 0 && a.foot.y >= 0) {
        const radius = warning ? 1 + .08 * Math.sin(a.time * 21) : 1;
        this.scratch.makeScale(radius, 1, radius).setPosition(z.x, .075, z.z);
        this.signals.setColorAt(this.signals.count, signal);
        this.signals.setMatrixAt(this.signals.count++, this.scratch);
      }
    }
    for (const mesh of [this.shadows, this.signals]) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    this.body.finish();
    this.effects.finish();
  }
}
