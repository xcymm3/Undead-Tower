import { MathUtils } from 'three';
import type { BugKind } from './bugPortrait';
import { distanceToBreach, SWALLOW_TIME, type Zombie } from './encounter';
import { ENEMY_RULES } from './config';
import { BugBatch, BugPlane, fx, parts } from './bugBatch';

// 正面图集的眼线为局部零点。天线和舌头的关节在身体上，用各自的旋转中心摆动。
const shapes = {
  normal:  { width: 1.40, top: .43, eyeX: .37, socketX: .28, socketY: .30, mouth: .79 },
  bucket:  { width: 1.98, top: .73, eyeX: .32, socketX: .28, socketY: .57, mouth: .69 },
  charger: { width: 1.70, top: 1.37, eyeX: .34, socketX: .38, socketY: .29, mouth: .68 },
};
const sides = [-1, 1] as const;
const { sin, cos, max, min, PI } = Math;
const saturate = (v: number) => MathUtils.clamp(v, 0, 1);
const bellyDepth = 1.50;

export class BugMotion {
  kind: BugKind;
  health: number;
  armor: number;
  time = 0;
  hitAt = -Infinity;
  brokenAt = -Infinity;
  death = 0;
  breach = 0;
  dim = false;

  constructor(readonly enemy: Zombie, kind: BugKind) {
    this.kind = kind;
    this.health = enemy.health;
    this.armor = enemy.armorHealth;
  }

  update(kind: BugKind, now: number) {
    const z = this.enemy;
    // 练习模式复用原目标，且不推进生存计时。
    if (this.health <= 0 && z.health > 0) this.hitAt = this.brokenAt = -Infinity;
    if (z.health < this.health || z.armorHealth < this.armor) this.hitAt = now;
    if (this.kind === 'bucket' && kind === 'normal') this.brokenAt = now;
    this.kind = kind;
    this.health = z.health;
    this.armor = z.armorHealth;
    if ((z.frozenRemaining ?? 0) <= 0 || z.health <= 0) this.time = now;
  }
}

/** 每个部件都绕自己的关节摆动，步相由移动系统的实际路程给出。身体旋转轴穿过原头部命中点。 */
export class BugAnimator {
  private cos = 1;
  private sin = 0;
  private size = 1;
  private shift = 0;
  private tilt = 0;

  constructor(private readonly body: BugBatch, private readonly effects: BugBatch, private readonly plane: BugPlane) {}

  private joint(frame: typeof parts[keyof typeof parts], x: number, y: number, width: number, height: number,
    angle: number, layer: number, pivotX = 0, pivotY = 0) {
    const c = cos(angle), s = sin(angle);
    const a = x - pivotX * c + pivotY * s;
    const b = y - pivotX * s - pivotY * c;
    this.body.part(this.plane, frame, a * this.cos - b * this.sin,
      this.shift + a * this.sin + b * this.cos, width * this.size, height * this.size, this.tilt + angle, layer);
  }

  draw(m: BugMotion, now: number) {
    const { enemy: z, kind, death, breach } = m;
    const face = shapes[kind], tank = kind === 'bucket', charger = kind === 'charger';
    const dead = z.health <= 0;
    const stunned = z.specialState === 'staggered' && !dead;
    const charging = z.specialState === 'charging' && !dead;
    const winding = z.specialState === 'windup' && !dead;
    const load = winding ? saturate(1 - (z.specialRemaining ?? 0) / ENEMY_RULES.charger.windup) : 0;
    const frozen = (z.frozenRemaining ?? 0) > 0 && !dead;
    const walking = z.walking === true && !frozen && !dead && !stunned && !winding && breach === 0;
    const t = m.time + z.id * .137;
    const phase = (z.gait ?? 0) * (charging ? .64 : 1) + z.id * 2;
    const step = walking ? sin(phase) : 0;
    const bounce = walking ? Math.abs(step) : 0;
    const idle = sin(t * 3.8);
    const recoil = dead ? 0 : saturate(1 - (now - m.hitAt) / .14);
    // 只提前做探身动作。是否咬到玩家、扣血和击退仍由 Encounter 结算。
    const bite = breach > 0 ? sin(breach * PI * 4) ** 4
      : walking ? smooth(1 - distanceToBreach(z) / (charging ? 2 : .85)) : 0;
    const p = this.plane;
    const ground = -p.footY;
    const absorb = dead && z.swallowed;
    const fade = dead ? smooth(death / (absorb ? SWALLOW_TIME : .34)) : 0;
    const fit = MathUtils.clamp(ground / 1.8, .48, 1.12);
    this.size = fit * (1 - fade) * (1 + .016 * idle * (walking ? 0 : 1) + bite * .06);
    this.tilt = MathUtils.clamp(p.footX / max(.5, ground), -.22, .22)
      + step * (tank ? .035 : .075) + (stunned ? .15 * sin(t * 12) : 0)
      + (winding ? load * .035 * sin(t * 47) : 0) + recoil * .085 + fade * (absorb ? 8 : .58);
    this.shift = dead ? (absorb ? -ground * fade : .18 * sin(fade * PI) - .45 * fade) : 0;
    this.cos = cos(this.tilt) * this.size;
    this.sin = sin(this.tilt) * this.size;

    const tint = this.body.tint;
    if (recoil > 0) tint.setRGB(1 + recoil * 2, 1 + recoil, 1 + recoil * 1.4);
    else if (frozen || (z.slowRemaining ?? 0) > 0) tint.setRGB(.58, 1.3, 1.9);
    else if (winding) tint.setRGB(1.3 + load * .9, .85, .7);
    else if ((z.commandRemaining ?? 0) > 0) tint.setRGB(.77, 1.5, 1.1);
    else tint.setRGB(1, 1, 1);
    if (m.dim) tint.multiplyScalar(.42);
    this.effects.tint.setScalar(m.dim ? .42 : 1);

    if (fade < 1) {
      for (const side of sides) {
        // 交替抬脚，承重脚底始终落在真实足点。抬脚时脚尖向外翻。
        const lift = max(0, step * side);
        const footH = .49 * this.size;
        const footX = .6 * p.footX + .4 * bellyDepth * this.sin;
        if (dead) {
          this.joint(parts.foot, .30 * side, -1.53, -.52 * side, .49, 0, -2);
        } else {
          this.body.part(p, parts.foot, footX + side * (.30 + lift * .065) * this.size,
            p.footY + footH * .51 + this.size * (lift * .20 + .02),
            -side * (.52 + lift * .07) * this.size, footH, side * lift * .38, -2);
        }
        const flick = .16 * sin(t * 5 + side) + .21 * step + (stunned ? .35 : 0);
        // 图集左触角的根在右下角。重甲有独立的插孔，普通虫的根藏在脑袋后面。
        this.joint(parts.antenna, face.socketX * side, face.socketY, -.52 * side, .51,
          -side * (flick + (charger ? .48 : 0) + (charging ? .40 : 0)), tank ? 1 : -1, -.165 * side, -.19);
      }
      this.joint(parts[kind], 0, (face.top - bellyDepth) * .5, face.width, face.top + bellyDepth, 0, 0);
      for (const side of sides) {
        for (let pair = 0; pair < 2; pair++) {
          const swing = step * side * (pair ? -1 : 1);
          const raise = charging || winding ? .31 + bite * .13 : bite * .44;
          const x = tank ? .55 : (charger ? .71 : .65) - pair * .045;
          this.joint(parts.hand, side * (x + .04 * swing), -.67 - pair * .38 + .043 * swing + raise,
            -side * (tank ? .25 : .32), tank ? .21 : .26, side * (.42 * swing + raise), 2);
        }
      }
      const pant = .055 * sin(t * 6.4 + .8) + bounce * .08;
      this.joint(parts.tongue, .09, -face.mouth + pant + recoil * .12,
        tank ? .66 : .71, .53 + bite * .12, .18 * sin(t * 4.2) - .18 * step, 3, .12, .14);
      if (dead || stunned) {
        for (const side of sides) this.effects.part(p, fx.cross, side * face.eyeX * this.cos,
          this.shift + side * face.eyeX * this.sin, .17 * this.size, .17 * this.size, this.tilt, 5);
      }
    }

    const shellAge = now - m.brokenAt;
    if (shellAge >= 0 && shellAge < .55) {
      for (const side of sides) {
        const size = fit * (1 - smooth((shellAge - .32) / .23));
        this.effects.part(p, fx.shell, side * (.55 + shellAge * 1.65) * fit,
          (-.3 + shellAge * (3 - 9 * shellAge)) * fit, -side * .5 * size, .76 * size,
          -side * shellAge * 6, 6);
      }
    }
    if (dead) {
      if (!absorb && death < .63) this.pop(death, fit);
      return;
    }
    if (winding) {
      const pulse = .5 + .5 * sin(t * 25);
      const light = (.19 + load * .32 + .09 * pulse) * fit;
      this.effects.part(p, fx.glint, -face.top * this.sin, face.top * this.cos, light, light, t * 4, 6);
      for (const side of sides) this.effects.part(p, fx.bolt, .43 * side * fit, (.8 + pulse * .16) * fit,
        side * light * .75, light, side * .23, 5);
    } else if (charging) {
      for (const side of sides) {
        const age = (.5 * phase / PI + (side > 0 ? .5 : 0)) % 1;
        this.effects.part(p, fx.dust, side * (.50 + age * .53) * fit, p.footY + (.14 + age * .23) * fit,
          .56 * (1 - age) * fit, .46 * (1 - age) * fit, side * age, -3);
        this.effects.part(p, fx.trail, side * .82 * fit, -.26 * fit, -side * .24 * fit, .64 * fit, -side * .36, -3);
      }
    } else if (stunned) {
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + i * PI * 2 / 3;
        this.effects.part(p, fx.star, .58 * cos(a) * fit, (1 + .18 * sin(a)) * fit,
          .23 * fit, .23 * fit, -a, 5);
      }
    }
  }

  private pop(age: number, fit: number) {
    const flash = .91 * fit * (1 - smooth(age / .24));
    if (flash > 0) this.effects.part(this.plane, fx.pop, 0, -.46 * fit, flash, flash, age, 7);
    const size = .27 * fit * (1 - smooth((age - .26) / .37));
    for (let i = 0; i < 6; i++) {
      const angle = i * PI / 3 + .14;
      const distance = (.24 + 1.4 * (1 - (1 - age) ** 3)) * fit;
      this.effects.part(this.plane, i % 2 ? fx.bubble : fx.star, cos(angle) * distance,
        sin(angle) * distance + fit * (-.6 + age * (1.7 - 3.4 * age)), size, size, age * 9, 6);
    }
  }
}

function smooth(value: number) {
  const t = saturate(value);
  return t * t * (3 - 2 * t);
}
