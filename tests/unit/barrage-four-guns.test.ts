import { describe, expect, it } from 'vitest';
import { ammoCostPerShot, createShot, finishShot, projectileCount } from '../../src/game/combat';
import { freshLevels, weaponStats } from '../../src/game/upgrades';

/**
 * 倾泻火力：四把枪各打一发。
 *
 * 之前 projectileCount 只返回 2（同侧两把开火），弹药却按 4 发扣；
 * 这里钉住三条：四条弹道、每次扣 4 发、四发消耗后时来运转仍能补满。
 */
const levels = { ...freshLevels(), pistol_barrage: 1, pistol_luck: 3 };
const gun = (ammo: number, capacity: number) => ({ ammo, definition: { capacity } } as never);
const ammoOf = (target: unknown) => (target as { ammo: number }).ammo;

describe('倾泻火力：四把枪各打一发', () => {
  it('四条弹道，每次开火扣 4 发弹药', () => {
    expect(projectileCount('pistol', true, levels)).toBe(4);
    expect(ammoCostPerShot('pistol', levels, true)).toBe(4);
    // 没技能、没这条升级、或换别的枪都只有一发。
    expect(projectileCount('pistol', false, levels)).toBe(1);
    expect(projectileCount('pistol', true, freshLevels())).toBe(1);
    expect(projectileCount('revolver', true, levels)).toBe(1);
  });

  it('四枪消耗 4 发后，时来运转仍会把弹匣补满', () => {
    const stats = weaponStats('pistol', levels);
    const shot = createShot(stats, levels, true, () => .99);
    expect(shot.projectiles).toHaveLength(4);

    const lucky = gun(stats.capacity - 4, stats.capacity);
    finishShot(shot, lucky, () => 0);
    expect(ammoOf(lucky)).toBe(stats.capacity);

    const unlucky = gun(stats.capacity - 4, stats.capacity);
    finishShot(shot, unlucky, () => .99);
    expect(ammoOf(unlucky)).toBe(stats.capacity - 4);
  });
});
