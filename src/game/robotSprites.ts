import * as T from 'three';
import { CONFIG, SURVIVAL, zombieScale, type ZombieKind } from './config';
import { SUMMON_RISE_TIME, SWALLOW_TIME, type Encounter, type Zombie } from './encounter';
import { bodyHitsFor } from './zombieRig';
import type { ZombiePoses } from './zombieAppearance';
import { robotSeries } from './robotPortrait';
import { RobotBatch, RobotPlane } from './robotBatch';
import { ARMOR_FX_TIME, RobotAnimator, RobotMotion } from './robotAnimation';

const orange = new T.Color(0xffac43);
const mint = new T.Color(0x6bf1d3);
const ice = new T.Color(0x8cdaff);
const beat = new T.Color(0xff58dc);
const lock = new T.Color(0xff372d);
const phase = new T.Color(0x9d65ff);
const placeholder = [0,0,1,1] as const;

function load(url: URL) {
  return typeof document === 'undefined' || !document.createElementNS
    ? new T.Texture() : new T.TextureLoader().load(url.href);
}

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
  private armorBreaks = 0;

  constructor(
    private readonly rig = load(new URL('../assets/robots/rig.png', import.meta.url)),
    private readonly effects = load(new URL('../assets/robots/effects.png', import.meta.url)),
    private readonly extra: readonly [T.Texture, T.Texture] = [
      load(new URL('../assets/robots/heavy.png', import.meta.url)),
      load(new URL('../assets/robots/elite.png', import.meta.url)),
    ],
  ) {
    super();
    this.addPage();
  }

  private addPage() {
    const page = new RobotPage(this.rig, this.effects, this.extra);
    this.pages.push(page);
    this.add(page);
  }

  shows(kind: ZombieKind) {
    const series = robotSeries[kind];
    const sheet = series === 'rig' ? this.rig : this.extra[series === 'heavy' ? 0 : 1];
    return !!sheet.image;
  }

  resetArmorStats() {
    this.armorBreaks = 0;
  }

  armorDiagnostics() {
    const positions = this.active.filter(a => this.time - a.brokenAt < ARMOR_FX_TIME).map(a => a.head.toArray());
    return { active: positions.length, released: this.armorBreaks, positions };
  }

  sync(encounter: Encounter, poses: ZombiePoses, breachProgress = 0) {
    this.active.length = 0;
    this.time = encounter.elapsed;
    for (const z of encounter.zombies) {
      let a = this.actors.get(z);
      if (!a) {
        a = new Actor(z, z.kind);
        a.head.set(z.x, 1.8 * zombieScale(z.kind), z.z);
        this.actors.set(z, a);
      }
      const attacker = encounter.failed && encounter.breachedId === z.id;
      a.breach = attacker ? breachProgress : 0;
      a.dim = encounter.failed && !attacker;
      a.shielded = !!z.boss && encounter.bossInvulnerable;
      if (a.armor > 0 && z.armorHealth <= 0) this.armorBreaks++;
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
    // 常规上限为 256 台，节拍主宰召唤的援军按需加批次，波次结束后复用。
    while (this.active.length > this.pages.length * SURVIVAL.maxZombies) this.addPage();
    for (let i = 0; i < this.pages.length; i++) {
      this.pages[i].draw(this.eye, this.active, i * SURVIVAL.maxZombies, this.time);
    }
  }
}

class RobotPage extends T.Group {
  private readonly bodies: Record<'rig'|'heavy'|'elite', RobotBatch>;
  private readonly backup = new RobotBatch(null, SURVIVAL.maxZombies * 6);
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
  constructor(rig: T.Texture, effects: T.Texture, [heavy,elite]: readonly [T.Texture,T.Texture]) {
    super();
    // 同图集的所有部件合批。每台机体最多 10 个部件，破甲加爆炸最多 11 个特效。
    const capacity = SURVIVAL.maxZombies * 10;
    this.bodies = {
      rig: new RobotBatch(rig,capacity),
      heavy: new RobotBatch(heavy,capacity,.45,1086,1448),
      elite: new RobotBatch(elite,capacity,.45,1086,1448),
    };
    this.effects = new RobotBatch(effects, SURVIVAL.maxZombies * 12, .22);
    this.animator = new RobotAnimator(this.bodies.rig, this.effects, this.plane);
    for (const mesh of [this.shadows, this.signals]) {
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
    }
    this.add(this.shadows, this.signals, ...Object.values(this.bodies), this.effects, this.backup);
  }

  // 图集尚未解码或读取失败时也标出真实的头部中心，绝不让目标隐形。
  private standby(a: Actor, scale: number) {
    if (a.enemy.health <= 0) return;
    const batch = this.backup;
    const panel = (color: number, x: number, y: number, w: number, h: number, layer: number) => {
      batch.tint.setHex(color);
      batch.part(this.plane,placeholder,x*scale,y*scale,w*scale,h*scale,0,layer);
    };
    panel(0x272349,0,-.7,.72,1.24,0);
    for (const side of [-1,1]) panel(0x505580,side*.22,-1.42,.36,.78,-1);
    panel(0xffa338,0,-.1,1.03,.95,1);
    panel(0x242242,0,0,.89,.43,2);
    panel(0x60faff,0,0,.51,.18,3);
  }

  draw(eye: T.Vector3, actors: readonly Actor[], start: number, time: number) {
    this.shadows.count = this.signals.count = 0;
    const end = Math.min(start + SURVIVAL.maxZombies, actors.length);
    for (let i = start; i < end; i++) {
      const a = actors[i];
      const z = a.enemy;
      this.plane.face(eye, a.head, a.foot);
      const scale = zombieScale(a.kind);
      const body = this.bodies[robotSeries[a.kind]];
      if (body.material.map?.image) this.animator.draw(a, time, body);
      else this.standby(a,scale);
      const radius = a.kind === 'bucket' ? 1.02 : a.kind === 'charger' ? .86 : .68;
      const size = radius * scale * Math.max(0, 1 - a.death * 2.6);
      if (size > 0 && a.foot.y >= 0) {
        // 骑行道标线最高 .0575 米。阴影需要浮在标线上方，避免远处闪烁。
        this.scratch.makeScale(size, 1, size * .67).setPosition(z.x, .066, z.z);
        this.shadows.setMatrixAt(this.shadows.count++, this.scratch);
      }
      const warning = z.specialState === 'windup';
      const signal = a.shielded ? ice : z.teleportAt !== undefined ? phase
        : warning ? (z.kind === 'dancer' ? beat : z.kind === 'howler' ? mint : z.kind === 'sniper' ? lock : orange)
        : (z.commandRemaining ?? 0) > 0 ? mint : (z.slowRemaining ?? 0) > 0 ? ice : z.enraged ? lock : null;
      if (signal && z.health > 0 && a.foot.y >= 0) {
        const radius = scale * (warning ? 1 + .08 * Math.sin(a.time * 21) : 1);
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
    for (const batch of Object.values(this.bodies)) batch.finish();
    this.backup.finish();
    this.effects.finish();
    if (!this.effects.material.map?.image) this.effects.visible = false;
  }
}
