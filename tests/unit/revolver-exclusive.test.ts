import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/game/weapons';
import { freshLevels, weaponStats, criticalStats, skillStats } from '../../src/game/upgrades';
import { JUSTICE_WINDOW_SECONDS, createShot, hitWithShot, justiceBonus, justiceWindowAfter, projectileHits } from '../../src/game/combat';
import { Encounter } from '../../src/game/encounter';
import { seededRandom } from '../../src/game/geometry';

const revolver = WEAPONS.find(w => w.id === 'revolver')!;
const level = (patch: Record<string, number>) => ({ ...freshLevels(), ...patch });

/** 一只血量足够高的靶子，避免一击就死导致伤害读数被截断。 */
const arena = () => {
  const encounter = new Encounter();
  encounter.zombies = [{ id: 0, kind: 'giant', health: 100000, maxHealth: 100000, armorHealth: 0, x: 0, z: 0, bornAt: 0, downTime: 0 }];
  return encounter;
};

describe('左轮专属逐条生效', () => {
  it('死神之枪：弹容锁 1、伤害 +300%、不再锁暴击，每次攻击额外命中 3 个敌人', () => {
    const base = weaponStats('revolver', freshLevels());
    const levels = level({ revolver_reaper: 1 });
    const reaper = weaponStats('revolver', levels);
    expect(base.capacity).toBe(6);
    expect(reaper.capacity).toBe(1);
    // 伤害 +300%：武器面板直接抬到四倍。
    expect(reaper.damage).toBeCloseTo(base.damage * 4);
    // 不再锁暴击：随机数给 .99 时按基础 5% 判定，这一发不暴击。
    expect(createShot(reaper, levels, false, () => .99).chance).toBeCloseTo(.05);
    expect(createShot(reaper, levels, false, () => .99).projectiles).toEqual([false]);
    expect(createShot(reaper, levels, false, () => .01).projectiles).toEqual([true]);
    // 主弹道只结算一个目标；额外 3 发是独立索敌的子弹。
    const reaperShot = createShot(reaper, levels, false, () => .99);
    expect(reaperShot.targetLimit).toBe(1);
    expect(projectileHits([{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }], hit => hit, reaperShot.targetLimit)).toHaveLength(1);
    // 面板四倍；必暴没了，所以伤害就是四倍基础（这一发用随机数 0 保证暴击以核对倍率）。
    const encounter = arena(), shot = createShot(reaper, levels, false, () => 0);
    const before = encounter.zombies[0].health;
    hitWithShot(encounter, shot, 0, false);
    expect(before - encounter.zombies[0].health).toBeCloseTo(base.damage * 4 * 1.5);
  });

  it('最终正义是换弹后 2 秒的窗口，不是只算下一发', () => {
    expect(JUSTICE_WINDOW_SECONDS).toBe(2);
    // 窗口按游戏时钟递减：2 秒之后失效，中途封底到 0。
    expect(justiceWindowAfter(2, .5)).toBeCloseTo(1.5);
    expect(justiceWindowAfter(2, 1.99)).toBeGreaterThan(0);
    expect(justiceWindowAfter(2, 2)).toBe(0);
    expect(justiceWindowAfter(2, 5)).toBe(0);
    // 窗口内连续两发都拿得到加成：倍率完全相同。
    const levels = level({ revolver_justice: 1 });
    const first = createShot(revolver, levels, false, () => 0, { justice: true });
    const second = createShot(revolver, levels, false, () => 0, { justice: true });
    expect(first.criticalMultiplier).toBe(second.criticalMultiplier);
    // 1 级 +2 倍：窗口内 1.5 → 3.5。
    expect(first.criticalMultiplier).toBeCloseTo(1.5 + 2);
    // 窗口外没有这层加成。
    expect(createShot(revolver, levels, false, () => 0).criticalMultiplier).toBeCloseTo(1.5);
  });

  it('致命锁定：技能期间暴击伤害 +3 倍/级（不再加暴击率）', () => {
    const levels = level({ revolver_lock: 3 });
    const outside = criticalStats('revolver', levels, false);
    const inside = criticalStats('revolver', levels, true);
    // 暴击率不再由这条升级提供。
    expect(outside.chance).toBeCloseTo(.05);
    expect(inside.chance).toBeCloseTo(.05);
    expect(inside.multiplier).toBeCloseTo(outside.multiplier + 9);
    expect(skillStats('revolver', levels).criticalChanceBonus).toBeCloseTo(0);
    // 技能外不吃这份加成
    expect(criticalStats('revolver', level({ revolver_lock: 1 }), false).multiplier).toBeCloseTo(outside.multiplier);
    expect(criticalStats('revolver', level({ revolver_lock: 1 }), true).multiplier).toBeCloseTo(outside.multiplier + 3);
  });

  it('极速拔枪：每级 +50% 弹容、+50% 装填速度，且不再有上限', () => {
    const base = weaponStats('revolver', freshLevels());
    expect(weaponStats('revolver', level({ revolver_draw: 1 })).capacity).toBe(Math.round(base.capacity * 1.5));
    expect(weaponStats('revolver', level({ revolver_draw: 3 })).capacity).toBe(Math.round(base.capacity * 2.5));
    expect(weaponStats('revolver', level({ revolver_draw: 1 })).reloadDuration).toBeCloseTo(base.reloadDuration / 1.5);
    // 旧版 60% 封顶已删除：三级应当是 2.5 倍速
    expect(weaponStats('revolver', level({ revolver_draw: 3 })).reloadDuration).toBeCloseTo(base.reloadDuration / 2.5);
  });

  it('最终正义：换弹后的每一发必定暴击，每级 +2 倍暴击伤害', () => {
    for (const lv of [1, 2, 3]) {
      const levels = level({ revolver_justice: lv });
      const later = createShot(revolver, levels, false, () => .99);
      const first = createShot(revolver, levels, false, () => .99, { justice: true });
      // 目标上限不再受这条升级影响，改成了首击暴击强化
      expect(later.targetLimit).toBe(1);
      expect(first.targetLimit).toBe(1);
      expect(first.criticalMultiplier).toBeCloseTo(later.criticalMultiplier + 2 * lv);
    }
    // 窗口内必定暴击：随机数落在基础暴击率之外也照样暴击。
    const levels = level({ revolver_justice: 3 });
    const random = () => .35;
    expect(createShot(revolver, levels, false, random).projectiles[0]).toBe(false);
    expect(createShot(revolver, levels, false, random, { justice: true }).projectiles[0]).toBe(true);
    expect(justiceBonus('revolver', levels)).toEqual({ chance: 1, multiplier: 6 });
    // 没有这条升级时，换弹首击也不会凭空加成
    expect(createShot(revolver, freshLevels(), false, () => .99, { justice: true }).criticalMultiplier).toBeCloseTo(1.5);
  });
});
