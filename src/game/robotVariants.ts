import { ENEMY_RULES } from './config';
import type { RobotAnimator, RobotMotion } from './robotAnimation';
import { fx, type Frame } from './robotBatch';
import type { RobotKind } from './robotPortrait';

type Variant = Exclude<RobotKind, 'normal' | 'bucket' | 'charger'>;
const sides = [-1, 1] as const;
const { sin, cos, max } = Math;

// eye 是原图传感器的像素坐标。部件在这个点周围旋转，头盔、天线与皇冠不改变爆头位置。
export const cores = {
  cone:      { frame: [79,2,402,366],     eye: [241,228],  w: 1.13, h: 1.30 },
  football:  { frame: [60,398,425,698],   eye: [243,558],  w: 1.14, h: .98 },
  giant:     { frame: [44,723,440,1071],  eye: [242,826],  w: 1.45, h: 1.26 },
  berserker: { frame: [56,1084,433,1439], eye: [246,1278], w: 1.26, h: 1.24 },
  wizard:    { frame: [35,6,358,354],     eye: [197,154],  w: 1.16, h: 1.29 },
  howler:    { frame: [35,365,357,709],   eye: [197,544],  w: 1.09, h: 1.14 },
  sniper:    { frame: [34,711,355,1029],  eye: [197,889],  w: 1.08, h: 1.07 },
  dancer:    { frame: [20,1031,381,1440], eye: [200,1222], w: 1.51, h: 1.75 },
} as const satisfies Record<Variant, {frame: Frame; eye: readonly [number, number]; w: number; h: number}>;

const limbs = {
  cone:      { arm: [488,3,691,361],     thigh: [803,2,994,234],     boot: [803,177,994,363] },
  football:  { arm: [499,370,692,714],   thigh: [822,376,977,573],   boot: [822,486,977,712] },
  giant:     { arm: [483,723,694,1065],  thigh: [783,728,1015,933],  boot: [783,863,1015,1067] },
  berserker: { arm: [466,1080,714,1443], thigh: [779,1080,1019,1296], boot: [779,1218,1019,1438] },
} as const;
const ring: Frame = [400,4,715,361];
const crystal: Frame = [778,6,1013,354];
const speaker: Frame = [388,380,703,702];
const tripod: Frame = [725,752,1071,1009];
const rifle: Frame = [357,742,722,967];
const wings: Frame = [401,1040,750,1435];
const glove: Frame = [801,1034,1028,1433];

export function drawVariant(a: RobotAnimator, m: RobotMotion, kind: Variant, t: number, step: number,
  attack: number, load: number) {
  const { frame, eye: [x,y], w, h } = cores[kind];
  const [l, top, r, bottom] = frame;
  a.part(frame, ((l+r)/2-x)*w/(r-l), (y-(top+bottom)/2)*h/(bottom-top), w, h, 0);

  const z = m.enemy;
  const dead = z.health <= 0;
  switch (kind) {
    case 'cone':
    case 'giant':
    case 'football':
    case 'berserker': {
      const giant = kind === 'giant', fast = kind === 'football', hot = kind === 'berserker' && z.enraged;
      const { arm, thigh, boot } = limbs[kind];
      const armored = z.armorHealth > 0;
      a.stride(thigh, boot, step, giant ? .36 : .27, giant ? .72 : fast ? .43 : .56, giant ? .65 : .26, dead);
      const width = giant ? (armored ? .86 : .67) : fast ? (armored ? .56 : .44) : hot ? .85 : kind === 'cone' ? .57 : .72;
      for (const side of sides) {
        const swing = side * step;
        const reach = max(0, swing) * (fast ? .32 : .14) + attack * .43;
        const shoulder = giant ? .69 : fast ? .46 : hot ? .63 : .51;
        const lift = (giant ? -.27 : -.19) + reach + (hot ? .26 : .035 * sin(t*4));
        const angle = .11 + (fast ? .47 : .18) * swing + attack * .53 + (hot ? .61 : 0);
        a.part(arm, side * shoulder, lift, -side * width, giant ? 1.26 : 1.07,
          swing > .4 || attack > 0 ? 1 : -1, side * angle, -side * .12 * width, .34);
        if (fast && z.walking && !dead && !z.frozenRemaining) {
          a.effect(fx.flame, side*.39, -1.46 + max(0, swing)*.31, .21, .6+.1*sin(t*39), -4, side*.47);
        }
        if (hot && !dead) a.effect(fx.sparks, side*.75, -.24, side*.77, .87+.18*sin(t*24), -4);
      }
      if (hot && !dead) a.effect(fx.flare, 0, -.38, .69+.17*sin(t*16), .38, 3);
      break;
    }
    case 'wizard': {
      const shift = z.teleportAt === undefined || dead ? 0 : 1 - Math.min(1, max(0,z.teleportAt-m.time)*2);
      a.part(ring, 0, -.32, 1.66 + shift*.44, 2.14 + shift*.24, -2, .12*sin(t*2)+shift*3);
      for (const side of sides) {
        const angle = t*2.7 + shift*5;
        const dx = side*(.71+.12*cos(angle)), dy = -.45+side*.29*sin(angle);
        a.part(crystal, dx, dy, .41, .68, 1, -side*(.23+shift));
        if (shift) a.effect(fx.arc, dx, dy, side*.56, 1.2+shift*.59, 2, side*shift);
      }
      break;
    }
    case 'howler': {
      a.stride([815,366,976,580], [815,505,976,705], step, .27, .5, .32, dead);
      const pulse = load * (.5 + .5*sin(t*34));
      const size = .7 + load*.19 + pulse*.14;
      for (const side of sides) {
        const dx = side*(.66 + load*.18), dy = -.37 + side*step*.12 + load*.18;
        a.part(speaker, dx, dy, size, size, -1);
        if (load) a.effect(fx.flare, dx, dy, .36 + pulse*.54, .18 + pulse*.3, 2);
      }
      break;
    }
    case 'sniper': {
      const kick = max(0, 1 - (ENEMY_RULES.sniper.cooldown - (z.specialCooldown ?? 0)) / .18);
      const height = -.68 + .13*load + .12*kick;
      const angle = -.17*(1-load) - .22*kick;
      a.part(tripod, 0, -1.13, 1.67, 1.38, -2);
      a.part(rifle, -.21, height, 1.25, .77, 1, angle);
      if (!dead && (load || kick)) {
        // 图集炮口中心 (422,884) 相对炮管中心的偏移，随举枪和后坐旋转。
        const dx = -.403, dy = -.101;
        a.effect(fx.flare, -.21 + dx*cos(angle) - dy*sin(angle), height + dx*sin(angle) + dy*cos(angle),
          .21 + .6*load + .94*kick, .14 + .21*load + .5*kick, 2, angle);
      }
      break;
    }
    case 'dancer': {
      const beat = sin(m.time*7);
      const dance = z.dancing && !dead;
      if (m.shielded) a.part(ring, 0, -.29, 2.95, 3.03, -4, m.time*1.4);
      for (const side of sides) {
        const wave = side * beat;
        const x = side*(dance ? 1.19 : .93);
        const y = dance ? .19+.28*wave : -.14+.07*wave;
        const size = dance ? 1.08+.08*beat : .94;
        a.part(wings, x, y, size, size*1.2, -3, side*(dance ? -.21 : -.13));
        const pump = dance ? .56+.5*wave : .1+.09*wave+attack*.56;
        a.part(glove, side*.63, -.38+.32*pump, -side*.64, 1.12, 1, side*(.08+1.26*pump), -side*.08, .36);
        if (dance) a.effect(fx.flare, x, y+.24, .46+.18*beat, .27, -2);
        if (m.shielded) a.effect(fx.arc, side*1.22, -.27, side*.95, 2+.25*wave, 3, side*.12);
        if (!dead) a.effect(fx.flame, side*.33, -.96, .25, .65+.12*wave, -1);
      }
      break;
    }
  }
}
