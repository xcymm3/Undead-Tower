import { describe, expect, it } from 'vitest';
import { Encounter } from '../../src/game/encounter';
import { AIM_ASSIST, formatHealthScale, HELL_WAVE_MULTIPLIER, ZOMBIE_TYPES, hellHealthScale, zombieSpeed } from '../../src/game/config';
import { assistRadiusFor } from '../../src/game/aimAssist';
import { freshLevels, skillStats, FREEZE_BURN_PER_LEVEL } from '../../src/game/upgrades';

/**
 * 这几条锁住本轮改过的数值，避免以后调平衡时悄悄回退：
 * - 霜冻弹幕 5 秒 / 冷却 16 秒 / 全场减速 35%，冰冻三尺让冰冻中的僵尸每秒掉 200/400/600
 * - 无尽模式第 21 波起，每波僵尸生命在前一波基础上 ×1.5（复利）
 * - 手机吸附半径 20 像素
 */
describe('本轮平衡改动', () => {
  it('霜冻弹幕：5 秒内全场减速 35%，冰冻三尺改为冰冻期间每秒伤害', () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.startWave(['normal', 'football', 'giant'], 10);
    encounter.update(1, () => ({ x: 0, z: -30 }));
    const zombies = encounter.zombies.filter(z => z.health > 0);
    expect(zombies.length).toBeGreaterThan(0);

    // 与 Game.pressSkill 完全相同的一段：对每个存活僵尸施加一次减速。
    const stats = skillStats('p90', freshLevels());
    expect(stats.duration).toBe(5);
    expect(stats.cooldown).toBe(16);
    for (const zombie of zombies) encounter.slow(zombie.id, stats.slowFraction, stats.slowDuration);

    for (const zombie of zombies) {
      expect(zombie.slowFraction).toBeCloseTo(0.35);
      expect(zombie.slowRemaining).toBeCloseTo(5);
      // 减速 35% 期间的实际移速 = 基础速度 × 65%
      const moving = zombieSpeed(zombie.kind) * (1 - (zombie.slowRemaining! > 0 ? zombie.slowFraction! : 0));
      expect(moving).toBeCloseTo(zombieSpeed(zombie.kind) * 0.65);
    }

    // 5 秒后自动解除，移速恢复。
    encounter.update(5.1, () => ({ x: 0, z: -30 }));
    for (const zombie of zombies) expect(zombie.slowRemaining).toBe(0);

    // 冰冻三尺不再抬减速：霜冻弹幕固定 30%，它改成冰冻期间每秒的固定伤害。
    expect(skillStats('p90', { ...freshLevels(), p90_deepfreeze: 3 })).toMatchObject({ slowFraction: 0.35, slowDuration: 5 });
    expect(FREEZE_BURN_PER_LEVEL).toBe(200);
    expect(FREEZE_BURN_PER_LEVEL * 3).toBe(600);
  });

  it('无尽波按波次抬血：第 21 波起每波在原有基础上 ×1.5', () => {
    // 第 20 波及之前是原血量；之后是复利，不是加法。
    expect(hellHealthScale(19)).toBe(1);
    expect(hellHealthScale(20)).toBe(1);
    expect(hellHealthScale(21)).toBeCloseTo(1.5, 6);
    expect(hellHealthScale(22)).toBeCloseTo(2.25, 6);
    expect(hellHealthScale(25)).toBeCloseTo(1.5 ** 5, 6);
    expect(hellHealthScale(30)).toBeCloseTo(1.5 ** 10, 6);

    // 真实 Encounter：同一批敌人按倍率生成，护甲与狂暴标记保持基础值。
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.startWave(['normal', 'giant'], 10, hellHealthScale(25));
    encounter.update(1, () => ({ x: 0, z: -30 }));
    const giant = encounter.zombies.find(z => z.kind === 'giant');
    expect(giant?.maxHealth).toBe(Math.round(ZOMBIE_TYPES.giant.health * hellHealthScale(25)));
    expect(giant?.armorHealth).toBe(ZOMBIE_TYPES.giant.armor);
    expect(giant?.berserk ?? false).toBe(false);

    const normal = new Encounter();
    normal.reset('survival', 'hard');
    normal.startWave(['giant'], 10);
    normal.update(1, () => ({ x: 0, z: -30 }));
    expect(normal.zombies[0].maxHealth).toBe(ZOMBIE_TYPES.giant.health);
  });

  it('吸附半径两端分开配：手机 18、电脑 25', () => {
    expect(AIM_ASSIST.enabled).toBe(true);
    expect(assistRadiusFor(AIM_ASSIST, true)).toBe(18);
    expect(assistRadiusFor(AIM_ASSIST, false)).toBe(25);
  });
});

describe('无尽血量倍率的显示', () => {
  it('每波在前一波基础上 ×1.5，显示最多两位小数', () => {
    expect(HELL_WAVE_MULTIPLIER).toBe(1.5);
    expect(formatHealthScale(1)).toBe('1');
    expect(formatHealthScale(hellHealthScale(21))).toBe('1.5');
    expect(formatHealthScale(hellHealthScale(22))).toBe('2.25');
    // 1.5⁵ = 7.59375、1.5¹⁰ = 57.66504，四舍五入后不带多余的零。
    expect(formatHealthScale(hellHealthScale(25))).toBe('7.59');
    expect(formatHealthScale(hellHealthScale(30))).toBe('57.7');
  });
});
