import { MathUtils } from 'three';
import type { RobotKind } from './robotPortrait';
import { distanceToBreach, SWALLOW_TIME, type Zombie } from './encounter';
import { BOSS_DANCE_TIME, ENEMY_RULES, zombieScale } from './config';
import { drawVariant } from './robotVariants';
import { RobotBatch, RobotPlane, fx, parts, type Frame } from './robotBatch';

const sides = [-1, 1] as const;
export const ARMOR_FX_TIME = .55;
const { sin, cos, max, PI } = Math;
const saturate = (v: number) => MathUtils.clamp(v, 0, 1);
function smooth(value: number) {
  const t = saturate(value);
  return t * t * (3 - 2 * t);
}

export class RobotMotion {
  kind: RobotKind;
  health: number;
  armor: number;
  time = 0;
  hitAt = -Infinity;
  brokenAt = -Infinity;
  death = 0;
  breach = 0;
  dim = false;
  shielded = false;

  constructor(readonly enemy: Zombie, kind: RobotKind) {
    this.kind = kind;
    this.health = enemy.health;
    this.armor = enemy.armorHealth;
  }

  update(kind: RobotKind, now: number) {
    const z = this.enemy;
    // 练习模式复用原目标，且不推进生存计时。
    if (this.health <= 0 && z.health > 0) this.hitAt = this.brokenAt = -Infinity;
    if (z.health < this.health || z.armorHealth < this.armor) this.hitAt = now;
    if (this.armor > 0 && z.armorHealth <= 0) this.brokenAt = now;
    this.kind = kind;
    this.health = z.health;
    this.armor = z.armorHealth;
    if ((z.frozenRemaining ?? 0) <= 0 || z.health <= 0) this.time = now;
  }
}

/** 局部原点是传感器中心。倾斜、后坐和攻击都围绕原来的头部命中点。 */
export class RobotAnimator {
  private cos = 1;
  private sin = 0;
  private size = 1;
  private shift = 0;
  private tilt = 0;
  private readonly tread: [number, number, number, number] = [957, 552, 1107, 700];

  constructor(private body: RobotBatch, private readonly effects: RobotBatch, private readonly plane: RobotPlane) {}

  part(frame: Frame, x: number, y: number, width: number, height: number, layer: number, angle = 0,
    pivotX = 0, pivotY = 0) {
    this.mount(this.body,frame,x,y,width,height,layer,angle,pivotX,pivotY);
  }

  effect(frame: Frame, x: number, y: number, width: number, height: number, layer: number, angle = 0) {
    this.mount(this.effects,frame,x,y,width,height,layer,angle);
  }

  private mount(batch: RobotBatch, frame: Frame, x: number, y: number, width: number, height: number,
    layer: number, angle = 0, pivotX = 0, pivotY = 0) {
    const c = cos(angle), s = sin(angle);
    const a = x - pivotX * c + pivotY * s;
    const b = y - pivotX * s - pivotY * c;
    batch.part(this.plane, frame, a * this.cos - b * this.sin,
      this.shift + a * this.sin + b * this.cos, width * this.size, height * this.size, this.tilt + angle, layer);
  }

  draw(m: RobotMotion, now: number, body: RobotBatch) {
    this.body = body;
    const { enemy: z, kind, death, breach } = m;
    const dead = z.health <= 0;
    const stunned = z.specialState === 'staggered' && !dead;
    const charging = z.specialState === 'charging' && !dead;
    const winding = z.specialState === 'windup' && !dead;
    const windup = kind === 'howler' ? ENEMY_RULES.howler.windup : kind === 'sniper'
      ? ENEMY_RULES.sniper.aimSeconds : kind === 'dancer' ? BOSS_DANCE_TIME : ENEMY_RULES.charger.windup;
    const load = winding ? saturate(1 - (z.specialRemaining ?? 0) / windup) : 0;
    const frozen = (z.frozenRemaining ?? 0) > 0 && !dead;
    const moving = z.walking === true && !frozen && !dead && !stunned && !winding && breach === 0;
    const t = m.time + z.id * .137;
    const phase = (z.gait ?? 0) + z.id * 2;
    const step = moving ? sin(phase) : 0;
    const recoil = dead ? 0 : saturate(1 - (now - m.hitAt) / .14);
    const attack = breach > 0 ? sin(breach * PI * 4) ** 4
      : moving ? smooth(1 - distanceToBreach(z) / (charging ? 2 : .85)) : 0;
    const p = this.plane;
    const ground = -p.footY;
    const absorb = dead && z.swallowed;
    const fade = dead ? smooth(death / (absorb ? SWALLOW_TIME : .31)) : 0;
    const scale = zombieScale(kind);
    const fit = scale * MathUtils.clamp(ground / (1.8 * scale), .48, 1.12);
    this.size = fit * (1 - fade);
    const bank = kind === 'charger' ? .09 * sin(t * 3) + step * .05 + (stunned ? .25 : 0)
      : step * (kind === 'bucket' ? .018 : .065);
    this.tilt = MathUtils.clamp(p.footX / max(.5, ground), -.22, .22) + bank
      + (winding && kind === 'charger' ? load * .035 * sin(t * 47) : 0)
      + recoil * .085 + fade * (absorb ? 8 : .58);
    this.shift = dead ? (absorb ? -ground * fade : .18 * sin(fade * PI) - .45 * fade) : 0;
    this.cos = cos(this.tilt) * this.size;
    this.sin = sin(this.tilt) * this.size;

    const tint = this.body.tint;
    if (recoil > 0) tint.setRGB(1 + recoil * 2, 1 + recoil, 1 + recoil * 1.4);
    else if (frozen || (z.slowRemaining ?? 0) > 0) tint.setRGB(.58, 1.3, 1.9);
    else if (m.shielded) tint.setRGB(.92,1.23,1.85);
    else if (z.enraged) tint.setRGB(1.6 + .33*sin(t*16),.77,.65);
    else if (z.teleportAt !== undefined) tint.setRGB(1.16,1.05,1.85);
    else if (winding && kind === 'howler') tint.setRGB(.85,1.65,1.32);
    else if (winding && kind === 'dancer') tint.setRGB(1.46,1.02,1.35);
    else if (winding) tint.setRGB(1.3 + load * .9, .85, .7);
    else if ((z.commandRemaining ?? 0) > 0) tint.setRGB(.77, 1.5, 1.1);
    else tint.setRGB(1, 1, 1);
    if (m.dim) tint.multiplyScalar(.42);
    this.effects.tint.setScalar(m.dim ? .42 : 1);
    if (fade < 1) {
      if (kind === 'normal') this.walker(t, step, attack, dead);
      else if (kind === 'bucket') this.dozer(t, phase, step, attack, dead);
      else if (kind === 'charger') this.interceptor(t, load, charging, stunned, frozen, dead, attack);
      else drawVariant(this, m, kind, t, step, attack, load);
    }
    const age = now - m.brokenAt;
    if (age >= 0 && age < ARMOR_FX_TIME) {
      // 破甲碎片跟随原敌人，兼容切回双足机和仅脱去外甲的两种情况。
      for (const side of sides) {
        const size = fit * (1 - smooth((age - .32) / .23));
        this.effects.part(p, fx.plate, side * (.55 + age * 1.8) * fit,
          (-.3 + age * (3 - 9 * age)) * fit, -side * .73 * size, .59 * size, -side * age * 6, 6);
        if (age < .24) this.effects.part(p, fx.sparks, side * .62 * fit, -.4 * fit,
          side * .86 * (1 - age / .24) * fit, .71 * (1 - age / .24) * fit, 0, 7);
      }
    }
    if (dead && !absorb && death < .63) this.explode(death, fit);
  }

  /** 连杆两端跟随关节，两张图在膝盖处有一段重叠，侧倾时也不会露出背景。 */
  private link(frame: Frame, x: number, y: number, endX: number, endY: number, width: number, layer: number) {
    const dx = endX - x, dy = y - endY;
    this.body.part(this.plane, frame, (x + endX) / 2, (y + endY) / 2, width, Math.hypot(dx, dy),
      Math.atan2(dx, dy), layer);
  }

  /** 机甲大腿和小腿在膝部重叠，各自跟随髋关节与投影足点。 */
  stride(thigh: Frame, boot: Frame, step: number, spread: number, width: number, hip: number, dead: boolean) {
    const p = this.plane;
    for (const side of sides) {
      const lift = max(0, side * step);
      const hipX = side * spread * .81 * this.cos + hip * this.sin;
      const hipY = side * spread * .81 * this.sin - hip * this.cos;
      const kneeX = hipX + p.footX * .36 + side * (.055 + .13 * lift) * this.size;
      const kneeY = p.footY + (.63 + .36 * lift) * this.size;
      const toeX = p.footX * .81 + side * (spread + .06 * Math.abs(step)) * this.size;
      if (dead) {
        this.part(thigh,side*spread,-.81,-side*width,.86,-3,side*.2);
        this.part(boot,side*(spread+.15),-1.4,-side*width,.8,-2,side*.28);
      } else {
        this.link(thigh,hipX,hipY,kneeX,kneeY-.1*this.size,-side*width*this.size,-3);
        this.link(boot,kneeX,kneeY+.12*this.size,toeX,p.footY+lift*.31*this.size,-side*width*this.size,-2);
      }
    }
  }

  private walker(t: number, step: number, attack: number, dead: boolean) {
    const p = this.plane;
    for (const side of sides) {
      // 髋部跟随机身，脚底约束在地面，摆动腿抬膝并向外踏步。
      const lift = max(0, step * side);
      const reach = max(0, -step * side);
      if (dead) {
        this.mount(this.body, parts.leg, side * .23, -1.03, -side * .55, 1.55, -2, side * .26);
      } else {
        const hipX = side * .205 * this.cos + .23 * this.sin;
        const hipY = side * .205 * this.sin - .23 * this.cos;
        const kneeX = hipX + .35 * p.footX + side * (.042 + .145 * lift) * this.size;
        const kneeY = p.footY + (.77 + lift * .40) * this.size;
        const toeX = .78 * p.footX + side * (.26 + lift * .045 + reach * .05) * this.size;
        this.link(parts.thigh, hipX, hipY, kneeX, kneeY - .105 * this.size, -side * .54 * this.size, -3);
        this.link(parts.boot, kneeX, kneeY + .084 * this.size, toeX, p.footY + lift * .32 * this.size,
          -side * (.56 + .075 * reach) * this.size, -2);
      }
    }
    // 圆形灯芯位于图集 (239, 246)，相对驾驶舱中心偏下。
    this.mount(this.body, parts.cabin, -.006, .106, 1.17, 1.26, 0);
    for (const side of sides) {
      const punch = attack * (side > 0 ? 1 : .46);
      const swing = step * side;
      const width = .59 + swing * .08 + punch * .24;
      const height = 1.02 + .07 * swing - punch * .15;
      this.mount(this.body, parts.fist, side * .46, -.15 + swing * .12 + punch * .25 + sin(t * 4) * .017,
        -side * width, height, 2, side * (-.18 + .1 * swing - .08 * punch), -side * .28 * width, .36 * height);
    }
  }

  private dozer(t: number, phase: number, step: number, attack: number, dead: boolean) {
    // 从相邻履带齿连续取样，步相只在实际发生位移时推进。
    const offset = (phase * 33) % 49;
    this.tread[1] = 602 - offset;
    this.tread[3] = 749 - offset;
    const baseX = dead ? 0 : this.plane.footX;
    const baseY = dead ? 0 : this.plane.footY;
    for (const side of sides) {
      const x = baseX + side * .66 * this.size;
      if (dead) {
        this.mount(this.body, parts.track, side * .66, -1.18, .68, 1.28, -3, side * .28);
      } else {
        this.body.part(this.plane, parts.track, x, baseY + .61 * this.size, .68 * this.size, 1.28 * this.size, 0, -3);
        this.body.part(this.plane, this.tread, x, baseY + .61 * this.size,
          .444 * this.size, .527 * this.size, 0, -2);
      }
    }
    this.mount(this.body, parts.turret, 0, -.105, 1.71, 1.60, 0);
    this.mount(this.body, parts.blade, 0, -1.21 + attack * .09 + step * .018, 1.58, .96, 1);
    for (const side of sides) {
      this.mount(this.body, parts.claw, side * .72, -.1 + step * side * .055,
        -side * .56, .95, 2, side * (.17 + .04 * sin(t * 3) + .28 * attack), 0, .29);
    }
  }

  private interceptor(t: number, load: number, charging: boolean, stunned: boolean, frozen: boolean,
    dead: boolean, attack: number) {
    const thrust = charging ? 1 : load * .7;
    const powered = !stunned && !dead && !frozen;
    const pulse = .5 + .5 * sin(t * 25);
    const diameter = .77 + .045 * thrust;
    const engineY = -.16 + .072 * sin(t * 4) - .14 * load - (stunned ? .15 : 0);
    // 机翼与两侧风扇围绕原头部 V 灯滚转，风扇转动时外壳不转。
    this.mount(this.body, parts.jet, 0, .338, 1.34 + .14 * attack, 1.28, 0);
    for (const side of sides) {
      const x = side * (.68 + .045 * thrust);
      this.mount(this.body, parts.engine, x, engineY, diameter, diameter, 1);
      this.mount(this.effects, fx.fan, x, engineY - .015, .66 * diameter, .66 * diameter, 2,
        side * (stunned ? .3 : t * (charging ? 15 : 4.5)));
      if (powered) {
        const height = .55 + thrust * .4 + .09 * pulse;
        this.mount(this.effects, fx.flame, x, engineY - .2 - height * .5, .19 + .16 * thrust, height,
          -3, side * .17);
      }
      if (stunned) this.mount(this.effects, fx.arc, x, engineY, .42, .71, 5, side * sin(t * 25));
      if (charging && powered) {
        const age = (t * 3 + (side > 0 ? .5 : 0)) % 1;
        this.effects.part(this.plane, fx.dust, side * (.64 + age * .48) * this.size,
          this.plane.footY + (.13 + age * .12) * this.size, side * .76 * (1 - age) * this.size,
          .51 * (1 - age) * this.size, 0, -3);
      }
    }
    if (load > 0 && powered) {
      const light = .42 + load * .59 + .14 * pulse;
      this.mount(this.effects, fx.flare, 0, 0, light, light * .58, 6);
    }
  }

  private explode(age: number, fit: number) {
    const flash = 1.45 * fit * (1 - smooth(age / .32));
    if (flash > 0) this.effects.part(this.plane, fx.blast, 0, -.46 * fit, flash, flash, age, 7);
    const size = .26 * fit * (1 - smooth((age - .26) / .37));
    for (let i = 0; i < 6; i++) {
      const angle = i * PI / 3 + .14;
      const distance = (.24 + 1.4 * (1 - (1 - age) ** 3)) * fit;
      this.effects.part(this.plane, i % 2 ? fx.nut : fx.sparks, cos(angle) * distance,
        sin(angle) * distance + fit * (-.6 + age * (1.7 - 3.4 * age)),
        size * (i % 2 ? .8 : 2), size * (i % 2 ? .8 : 2), angle + age * 9, 6);
    }
  }
}
