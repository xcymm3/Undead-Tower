import { describe, expect, it } from 'vitest';
import { Encounter } from '../../src/game/encounter';
import { LIGHTNING_DAMAGE_PERCENT, THUNDER_DAMAGE_PERCENT } from '../../src/game/config';

/** 舞王免疫按生命百分比结算的伤害；燃烧状态可以挂上，但 DOT 仍为 0。 */
describe('舞王：百分比伤害全部无效，燃烧状态可挂', () => {
  const spawn = (boss: boolean) => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.zombies = [{
      id: 1, kind: boss ? 'dancer' : 'normal', boss, health: 100000, maxHealth: 100000,
      armorHealth: 0, x: 0, z: -13, bornAt: 0, downTime: 0,
    } as never];
    return encounter;
  };

  it('hitWithPercent：舞王只吃固定值，百分比部分为 0', () => {
    const boss = spawn(true);
    expect(boss.hitWithPercent(1, 0, 0.05)).toBeNull();
    expect(boss.zombies[0].health).toBe(100000);
    // 固定部分仍然生效
    expect(boss.hitWithPercent(1, 50, 0.05)?.damage).toBe(50);
  });

  it('普通僵尸照常吃百分比（对照）', () => {
    const normal = spawn(false);
    expect(normal.hitWithPercent(1, 0, LIGHTNING_DAMAGE_PERCENT)?.damage).toBeCloseTo(5000);
    // 雷霆领域：500 固定 + 20%
    const normal2 = spawn(false);
    expect(normal2.hitWithPercent(1, 500, THUNDER_DAMAGE_PERCENT)?.damage).toBeCloseTo(20500);
  });

  it('燃烧：舞王可挂火但不掉血，普通僵尸能点着并掉血', () => {
    const boss = spawn(true);
    expect(boss.ignite(1, 10000, 3)).toBe(true);
    expect(boss.zombies[0].burnRemaining ?? 0).toBeGreaterThan(0);
    expect(boss.zombies[0].burnDps).toBe(0);
    boss.update(1, () => null);
    expect(boss.zombies[0].health).toBe(100000);
    // 状态依然在（供趁热打铁、激光燃烧增伤判定），只是没有持续伤害。
    expect(boss.zombies[0].burnRemaining ?? 0).toBeGreaterThan(0);

    const normal = spawn(false);
    expect(normal.ignite(1, 10000, 3)).toBe(true);
    normal.update(1, () => null);
    expect(normal.zombies[0].health).toBeLessThan(100000);
  });

  it('趁热打铁：燃烧中的舞王吃到与普通僵尸一致的增伤', async () => {
    const { createShot, hitWithShot } = await import('../../src/game/combat');
    const { freshLevels, weaponStats } = await import('../../src/game/upgrades');
    const levels = { ...freshLevels(), hot_strike: 2 };
    const shot = createShot(weaponStats('pistol', levels), levels, false, () => .99);
    const measure = (isBoss: boolean, burning: boolean) => {
      const encounter = spawn(isBoss);
      // 跳过半血锁血 / 起舞无敌，只读这一发算出的伤害。
      encounter.bossPhaseLocked = true;
      encounter.bossInvulnerable = false;
      if (burning) expect(encounter.ignite(1, 10000, 3)).toBe(true);
      return hitWithShot(encounter, shot, 1, false)!.shotDamage;
    };
    const coldBoss = measure(true, false), hotBoss = measure(true, true);
    const coldNormal = measure(false, false), hotNormal = measure(false, true);
    expect(hotBoss / coldBoss).toBeGreaterThan(1.5);
    expect(hotBoss / coldBoss).toBeCloseTo(hotNormal / coldNormal, 6);
  });
});
