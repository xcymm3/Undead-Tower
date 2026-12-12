import { describe, expect, it } from 'vitest';
import { Encounter } from '../../src/game/encounter';
import { hellHealthScale, ZOMBIE_TYPES } from '../../src/game/config';
import { freshLevels, weaponStats } from '../../src/game/upgrades';
import { laserShare, penetrationScale, swallowBonuses } from '../../src/game/combat';

/**
 * 第五步：长局与边界。这里跑长时间推演，确认叠加类收益不会溢出、
 * 固定伤害在 20 波后不会悄悄变成主力，穿透衰减不会反而越打越高。
 */

describe('吞噬叠加：长时间开火不溢出', () => {
  it('吞噬 100 次后攻速 ×2.00、白洞 3 级伤害 ×4.00，数值保持有限', () => {
    const levels = { ...freshLevels(), revolver_blackhole: 1, revolver_whitehole: 3 };
    expect(swallowBonuses(levels, 1).rate).toBeCloseTo(1.01);
    const hundred = swallowBonuses(levels, 100);
    expect(hundred.rate).toBeCloseTo(2);
    expect(hundred.damage).toBeCloseTo(4);
    expect(Number.isFinite(hundred.rate)).toBe(true);
    expect(Number.isFinite(hundred.damage)).toBe(true);
    // 负数被钳到 0（不会倒扣），小数按整数次吞噬计。
    expect(swallowBonuses(levels, -5)).toEqual({ rate: 1, damage: 1 });
    expect(swallowBonuses(levels, 2.9).rate).toBeCloseTo(1.02);
  });

  it('真实 Encounter 连续吞噬 60 只：每次只加一只，击杀数与吞噬数一致', () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.zombies = Array.from({ length: 60 }, (_, id) => ({
      id, kind: 'normal' as const, health: 1000, maxHealth: 1000, armorHealth: 0, x: id * .1, z: -20, bornAt: 0, downTime: 0,
    }));
    let swallowed = 0;
    for (let id = 0; id < 60; id++) if (encounter.swallow(id)) swallowed++;
    expect(swallowed).toBe(60);
    expect(encounter.kills).toBe(60);
    expect(swallowBonuses(freshLevels(), swallowed).rate).toBeCloseTo(1.6);
  });
});

describe('激光：长循环伤害恒定', () => {
  it('60 次 tick（30 秒）累计伤害等于单次 ×60，没有衰减或漂移', () => {
    const levels = { ...freshLevels(), sniper_laser: 1 };
    const stats = weaponStats('sniper', levels);
    const tick = stats.damage * laserShare(levels, false);
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.zombies = [{ id: 0, kind: 'giant', health: 10_000_000, maxHealth: 10_000_000, armorHealth: 0, x: 0, z: -20, bornAt: 0, downTime: 0 }];
    for (let i = 0; i < 60; i++) encounter.hit(0, false, tick);
    expect(encounter.zombies[0].health).toBeCloseTo(10_000_000 - tick * 60);
    // 纳米科技把激光从 20% 抬到 80% 时会翻四倍，且仍低于一次普通狙击命中。
    const nano = { ...freshLevels(), sniper_laser: 1, sniper_nano: 3 };
    const nanoTick = weaponStats('sniper', nano).damage * laserShare(nano, false);
    expect(nanoTick / tick).toBeCloseTo(4);
    expect(nanoTick).toBeLessThan(weaponStats('sniper', nano).damage);
  });
});

describe('20 波之后的血量与技能强度', () => {
  it('25 波巨人吃 1.5⁵ 倍血；500 点固定闪电只占很小一部分', () => {
    expect(hellHealthScale(25)).toBeCloseTo(1.5 ** 5, 6);
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.startWave(['giant', 'normal'], 10, hellHealthScale(25));
    encounter.update(1, () => ({ x: 0, z: -60 }));
    const giant = encounter.zombies.find(z => z.kind === 'giant');
    expect(giant?.maxHealth).toBe(Math.round(ZOMBIE_TYPES.giant.health * hellHealthScale(25)));

    // 惩戒降临：500 点固定伤害，25 波巨人身上只占 2% 出头。
    const rhythmShare = 500 / giant!.maxHealth;
    expect(rhythmShare).toBeLessThan(.05);
    // 雷霆领域：每秒 5 道 × 500 = 2500，占比仍低于四分之一。
    expect(2500 / giant!.maxHealth).toBeLessThan(.25);
    // 30 波 ×1.5¹⁰：固定伤害占比继续下降，属于设计预期而不是溢出。
    expect(hellHealthScale(30)).toBeCloseTo(1.5 ** 10, 6);
  });

  it('第 20 波仍是原血量，第 21 波才开始按 1.5 倍抬血', () => {
    const last = new Encounter();
    last.reset('survival', 'hard');
    last.startWave(['giant'], 10, hellHealthScale(20));
    last.update(1, () => ({ x: 0, z: -60 }));
    expect(last.zombies[0].maxHealth).toBe(ZOMBIE_TYPES.giant.health);

    const first = new Encounter();
    first.reset('survival', 'hard');
    first.startWave(['giant'], 10, hellHealthScale(21));
    first.update(1, () => ({ x: 0, z: -60 }));
    expect(first.zombies[0].maxHealth).toBe(Math.round(ZOMBIE_TYPES.giant.health * 1.5));
  });
});

describe('以暴制暴：穿透累计伤害收敛', () => {
  it('连续 10 个目标的总倍率趋近 2 倍，远距离目标趋近 0', () => {
    const total = Array.from({ length: 10 }, (_, index) => penetrationScale(1, index)).reduce((sum, value) => sum + value, 0);
    expect(total).toBeCloseTo(1.998, 3);
    expect(penetrationScale(1, 40)).toBeLessThan(1e-6);
    // 未选这条时完全不衰减。
    expect(penetrationScale(0, 40)).toBe(1);
  });
});
