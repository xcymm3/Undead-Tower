import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/game/weapons';
import { freshLevels, weaponStats, skillStats, criticalStats, FREEZE_BURN_PER_LEVEL, setDebugOverrides, applyUpgrade } from '../../src/game/upgrades';
import { createShot, hitWithShot, slaughterBonus, stormScale } from '../../src/game/combat';
import { ActiveSkill } from '../../src/game/skills';
import { Encounter } from '../../src/game/encounter';
import { LIGHTNING_DAMAGE_FLAT, LIGHTNING_DAMAGE_PERCENT } from '../../src/game/config';

const gun = (id: 'rifle' | 'p90') => WEAPONS.find(w => w.id === id)!;
const level = (patch: Record<string, number>) => ({ ...freshLevels(), ...patch });
const base = (id: 'rifle' | 'p90') => weaponStats(id, freshLevels());

/** 造一个能挨打的场景：一只满血僵尸，命中后读它的掉血量。 */
function arena() {
  const encounter = new Encounter();
  const zombie = encounter.zombies[0];
  zombie.health = 1_000_000; zombie.maxHealth = 1_000_000;
  return { encounter, id: zombie.id };
}

describe('步枪专属逐条生效', () => {
  it('重型弹芯：每级 +80% 基础伤害', () => {
    expect(base('rifle').damage).toBeCloseTo(33);
    expect(weaponStats('rifle', level({ rifle_core: 1 })).damage).toBeCloseTo(33 * 1.8);
    expect(weaponStats('rifle', level({ rifle_core: 3 })).damage).toBeCloseTo(33 * 3.4);
  });

  it('惩戒降临：只要暴击就召唤金色闪电，按目标最大生命 5% 追加伤害（打身体也算）', () => {
    const levels = level({ rifle_rhythm: 1 });
    // 基线：同样暴击爆头，但不带这条升级
    const { encounter, id } = arena();
    const plain = createShot(base('rifle'), freshLevels(), false, () => 0);
    const before = encounter.zombies[0].health;
    const plainHit = hitWithShot(encounter, plain, id, true);
    const normalHeadCrit = before - encounter.zombies[0].health;
    expect(normalHeadCrit).toBeCloseTo(33 * 2 * 1.5);
    expect(plainHit?.lightning).toBe(false);

    // 带惩戒降临：子弹伤害不变，额外吃一发「目标最大生命 5%」的雷
    const { encounter: second, id: secondId } = arena();
    const rhythm = createShot(weaponStats('rifle', levels), levels, false, () => 0);
    const health = second.zombies[0].health;
    const maxHealth = second.zombies[0].maxHealth;
    const hit = hitWithShot(second, rhythm, secondId, true);
    expect(hit?.lightning).toBe(true);
    expect(health - second.zombies[0].health).toBeCloseTo(normalHeadCrit + maxHealth * LIGHTNING_DAMAGE_PERCENT);

    // 打身体不再挡落雷：同一发暴击、只把命中部位换成身体，也要有闪电。
    const { encounter: noHeadArena, id: noHeadId } = arena();
    const noHeadHit = hitWithShot(noHeadArena, createShot(weaponStats('rifle', levels), levels, false, () => 0), noHeadId, false);
    expect(noHeadHit?.lightning).toBe(true);
    // 「暴击 × 爆头」四种组合在 rhythm-trigger.test.ts 逐条实测。
  });

  it('超载暴击：暴击率 +40/80/120 个百分点，超过 100% 的部分成为超载暴击率', () => {
    // 1 级：5% + 40% = 45%，还不到 100%，没有超载层。
    const one = level({ rifle_overcharge: 1 });
    expect(criticalStats('rifle', one).chance).toBeCloseTo(.45);
    expect(createShot(base('rifle'), one, false, () => 0.19).overcharge).toBe(false);
    expect(createShot(base('rifle'), one, false, () => 0.19).projectiles[0]).toBe(true);
    expect(createShot(base('rifle'), one, false, () => 0.81).projectiles[0]).toBe(false);
    // 3 级：5% + 120% = 125% → 必定暴击，溢出 25 个百分点就是超载概率。
    const three = level({ rifle_overcharge: 3 });
    expect(criticalStats('rifle', three).chance).toBeCloseTo(1.25);
    expect(createShot(base('rifle'), three, false, () => 0.19).overcharge).toBe(true);
    expect(createShot(base('rifle'), three, false, () => 0.31).overcharge).toBe(false);
    // 125% 暴击率：任何随机数都必定暴击
    for (const roll of [0, 0.5, 0.99]) expect(createShot(base('rifle'), three, false, () => roll).projectiles[0]).toBe(true);

    const { encounter, id } = arena();
    const shot = createShot(base('rifle'), three, false, () => 0);
    const health = encounter.zombies[0].health;
    const damage = hitWithShot(encounter, shot, id, false);
    expect(health - encounter.zombies[0].health).toBeCloseTo(33 * 1.5 * 2);
    // 这一击是「超载」抽中的：HUD 要据此把准星换成红色。
    expect(damage?.overcharge).toBe(true);

    // 同样是暴击，但没抽中超载时不能标红。
    const { encounter: plain, id: plainId } = arena();
    const normalCrit = hitWithShot(plain, createShot(base('rifle'), one, false, () => 0.2), plainId, false);
    expect(normalCrit?.critical).toBe(true);
    expect(normalCrit?.overcharge).toBe(false);
  });

  it('调试锁定 100% 暴击时，超载层仍叠加在 100% 之上', () => {
    setDebugOverrides({ lockCriticalChance: true });
    try {
      // 没点超载：基础暴击率被调试开关抬到 100%，没有溢出层。
      expect(criticalStats('rifle', freshLevels()).chance).toBeCloseTo(1);
      // 3 级：5% + 120% → 125%，超载概率 25% 仍然必须摇得出超载。
      const three = level({ rifle_overcharge: 3 });
      expect(criticalStats('rifle', three).chance).toBeCloseTo(1.25);
      expect(createShot(base('rifle'), three, false, () => 0.19).overcharge).toBe(true);
      expect(createShot(base('rifle'), three, false, () => 0.41).overcharge).toBe(false);
    } finally { setDebugOverrides({ lockCriticalChance: false }); }
  });

  it('无尽领域：技能生效期间只要没暴击就 +0.2 秒，非生效时点不动', () => {
    const skill = new ActiveSkill();
    const stats = skillStats('rifle', level({ rifle_endless: 1 }));
    skill.press(stats, true);
    const start = skill.remaining;
    skill.extend(0.2);
    expect(skill.remaining).toBeCloseTo(start + 0.2);
    skill.end();
    skill.extend(0.2);
    expect(skill.remaining).toBe(0);
  });

  it('杀戮时刻：每杀 +20%/级，封顶 200%/级（最多 10 层）', () => {
    expect(slaughterBonus(0, 9)).toBe(1);
    expect(slaughterBonus(1, 0)).toBe(1);
    expect(slaughterBonus(1, 1)).toBeCloseTo(1.2);
    expect(slaughterBonus(3, 1)).toBeCloseTo(1.6);
    expect(slaughterBonus(3, 2)).toBeCloseTo(2.2);
    // 10 层封顶：3 级上限 600% → 倍率封顶 7 倍；1 级上限 200% → 3 倍
    expect(slaughterBonus(3, 999)).toBeCloseTo(7);
    expect(slaughterBonus(1, 999)).toBeCloseTo(3);
  });
});

describe('P90 专属逐条生效', () => {
  it('疾风枪机：每级 +150% 基础射速，间隔被压到 1/(1+1.5×等级)', () => {
    const baseInterval = base('p90').interval;
    expect(weaponStats('p90', level({ p90_bolt: 1 })).interval).toBeCloseTo(baseInterval / 2.5);
    expect(weaponStats('p90', level({ p90_bolt: 3 })).interval).toBeCloseTo(baseInterval / 5.5);
  });

  it('疾风枪机连续选三次仍按加算累计，不会把倍率再相乘', () => {
    let levels = freshLevels();
    const baseInterval = base('p90').interval;
    const rates: number[] = [];
    for (let pick = 0; pick < 3; pick++) {
      levels = applyUpgrade('p90', levels, ['p90_bolt'], 'p90_bolt', { p90_bolt: 'legendary' })!;
      rates.push(1 / weaponStats('p90', levels).interval);
    }
    expect(levels.p90_bolt).toBe(3);
    expect(levels.bonus?.p90_bolt ?? 0).toBe(0);
    expect(rates[0]).toBeCloseTo(1 / (baseInterval / 2.5));
    expect(rates[1]).toBeCloseTo(1 / (baseInterval / 4));
    expect(rates[2]).toBeCloseTo(1 / (baseInterval / 5.5));
  });

  it('冰冻三尺：减速固定 35%，冰冻期间每秒 200/400/600 伤害', () => {
    expect(skillStats('p90', freshLevels()).slowFraction).toBeCloseTo(0.35);
    expect(skillStats('p90', level({ p90_deepfreeze: 1 })).slowFraction).toBeCloseTo(0.35);
    expect(skillStats('p90', level({ p90_deepfreeze: 3 })).slowFraction).toBeCloseTo(0.35);
    expect(FREEZE_BURN_PER_LEVEL * 1).toBe(200);
    expect(FREEZE_BURN_PER_LEVEL * 2).toBe(400);
    expect(FREEZE_BURN_PER_LEVEL * 3).toBe(600);
  });

  it('极寒领域：技能期间命中即冰冻，持续到技能结束', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const game = fs.readFileSync('src/game/Game.ts', 'utf8');
    // 冻结时长取技能剩余时间，所以技能结束才会解冻；舞王不会被冻住，改为吃减速。
    expect(game).toContain('this.applyFreeze(targetHit.id, this.skill.remaining)');
    expect(game).toContain('if (target.boss) {');
    // 冰冻期间位置完全不变。
    const { encounter, id } = arena();
    encounter.freeze(id, 3);
    const x = encounter.zombies[0].x, z = encounter.zombies[0].z;
    encounter.update(1, () => null);
    expect(encounter.zombies[0].x).toBeCloseTo(x);
    expect(encounter.zombies[0].z).toBeCloseTo(z);
  });

  it('冰雪之怒：对已减速目标额外 +200%/级', () => {
    const levels = level({ p90_wrath: 2 });
    const plainHit = (() => {
      const { encounter, id } = arena();
      const shot = createShot(base('p90'), levels, false, () => 0.99);
      const health = encounter.zombies[0].health;
      hitWithShot(encounter, shot, id, false);
      return health - encounter.zombies[0].health;
    })();
    const slowedHit = (() => {
      const { encounter, id } = arena();
      encounter.slow(id, 0.5, 30);
      const shot = createShot(base('p90'), levels, false, () => 0.99);
      const health = encounter.zombies[0].health;
      hitWithShot(encounter, shot, id, false);
      return health - encounter.zombies[0].health;
    })();
    // 2 级 = +400%
    expect(slowedHit).toBeCloseTo(plainHit * 5);
  });

  it('狂风骤雨：连击同一目标每层 +5%，换目标由调用方清零', () => {
    expect(stormScale(0, 5)).toBe(1);
    expect(stormScale(1, 0)).toBe(1);
    expect(stormScale(1, 1)).toBeCloseTo(1.05);
    expect(stormScale(1, 4)).toBeCloseTo(1.2);
  });
});
