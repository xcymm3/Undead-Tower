import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import upgrades from '../../configs/upgrades.json';
import {
  ACHIEVEMENTS, ACHIEVEMENT_GOALS, achievementProgress, freshLifetimeStats, runAchievements,
} from '../../src/game/achievements';
import { laserShare } from '../../src/game/combat';
import {
  LASER_DAMAGE_SHARE, LASER_TICK, MARKSMAN_DAMAGE_SHARE, UPGRADES, freshLevels,
} from '../../src/game/upgrades';

/** 控制配置里的数值与升级配置同源：config:export 前后都必须是 0.2。 */
type ControlEntry = {
  schema: string;
  control: { default: number; origin: number; value: number };
};
const controlEntries = JSON.parse(
  readFileSync(resolve(process.cwd(), 'unified_data_control_config.json'), 'utf8'),
) as ControlEntry[];
const shareControl = controlEntries.find(item => item.schema === 'upgrades.bonuses.laserDamageShare')?.control;
const gameSource = readFileSync(resolve(process.cwd(), 'src/game/Game.ts'), 'utf8');

describe('激光伤害与成就阈值', () => {
  it('激情四射：9999 不解锁，达到 10000 才解锁', () => {
    expect(ACHIEVEMENTS.find(item => item.id === 'laser-lover')?.condition).toBe('用激光造成 10000 点伤害');
    expect(ACHIEVEMENT_GOALS['laser-lover']).toBe(10000);
    const almost = { ...freshLifetimeStats(), laserDamage: 9999 };
    const context = { lifetimeKills: 0, clearedWaves: 0, stats: almost };
    expect(achievementProgress('laser-lover', context, false)).toEqual({ current: 9999, goal: 10000 });
    expect(runAchievements({ reachedWave: 1, aimAssist: true, skillUses: 1, stats: almost })).not.toContain('laser-lover');
    expect(runAchievements({
      reachedWave: 1, aimAssist: true, skillUses: 1,
      stats: { ...almost, laserDamage: 10000 },
    })).toContain('laser-lover');
  });

  it('两种形态按 0.1 秒一次得到 20% / 100%，纳米科技线性加成', () => {
    expect(LASER_TICK).toBeCloseTo(0.1);
    expect(upgrades.bonuses.laserTick).toBeCloseTo(0.1);
    expect(LASER_DAMAGE_SHARE).toBeCloseTo(0.2);
    expect(upgrades.bonuses.laserDamageShare).toBeCloseTo(0.2);
    expect(MARKSMAN_DAMAGE_SHARE).toBeCloseTo(1);
    const levels = freshLevels();
    expect(laserShare(levels, false)).toBeCloseTo(0.2);
    expect(laserShare(levels, true)).toBeCloseTo(1);
    const nano = 1 + 3 * upgrades.bonuses.laserNanoPerLevel;
    expect(laserShare({ ...levels, sniper_nano: 3 }, false)).toBeCloseTo(0.2 * nano);
    expect(laserShare({ ...levels, sniper_nano: 3 }, true)).toBeCloseTo(1 * nano);
  });

  it('卡面写出新数值，旧占比不再留在说明里', () => {
    expect(UPGRADES.sniper_laser.detail).toContain('每 0.1 秒对直线敌人造成 20% 狙击伤害');
    expect(UPGRADES.sniper_laser.detail).toContain('无法用技能');
    expect(UPGRADES.sniper_laser.detail).not.toContain('狙击伤害的 10%');
    expect(UPGRADES.sniper_marksman.detail).toContain('每 0.1 秒对直线敌人造成狙击伤害 100%');
    expect(UPGRADES.sniper_marksman.detail).not.toContain('狙击伤害 50%');
  });

  it('百步穿杨改为每秒判定，不再按开火次数触发', () => {
    expect(gameSource).toContain('private marksmanRoll = 0;');
    expect(gameSource).toContain('this.marksmanRoll += delta;');
    expect(gameSource).toContain('while (this.marksmanRoll >= 1)');
    expect(gameSource).toContain('this.laserRemaining = Math.max(this.laserRemaining, MARKSMAN_DURATION);');
    expect(gameSource).not.toContain('百步穿杨：技能期每次射击有概率');
  });

  it('控制值与运行链路保持同步，直线全体和不暴击不爆头机制不变', () => {
    expect(shareControl).toEqual(expect.objectContaining({ default: 0.2, origin: 0.2, value: 0.2 }));
    expect(gameSource).toContain('if (this.laserTickCharge < LASER_TICK) return;');
    expect(gameSource).toContain('projectileHits(intersections, hit => this.zombieField.decode(hit), Infinity)');
    expect(gameSource).toContain('laserShare(this.levels, this.laserMarksman) * (1 + this.genericBonus())');
    expect(gameSource).toContain('laserBonusScale(this.levels,');
    expect(gameSource).toContain('this.encounter.hit(zombie.id, false, damage)');
  });
});
