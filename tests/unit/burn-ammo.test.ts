import { describe, expect, it } from 'vitest';
import { burnRadiusScale, createShot, hitWithShot, warlordDamageScale } from '../../src/game/combat';
import { Encounter } from '../../src/game/encounter';
import { freshLevels, upgradePreview, weaponStats, WARLORD_BASE_RADIUS } from '../../src/game/upgrades';

describe('爆燃弹药：爆炸范围 +50%/级', () => {
  it('1 级 ×1.5、3 级 ×2.5', () => {
    expect(burnRadiusScale(0)).toBe(1);
    expect(burnRadiusScale(1)).toBeCloseTo(1.5);
    expect(burnRadiusScale(3)).toBeCloseTo(2.5);
  });

  it('不再提升子弹本体伤害', () => {
    const arena = () => {
      const encounter = new Encounter();
      encounter.reset('survival', 'hard');
      encounter.zombies = [{ id: 1, kind: 'normal', health: 1e9, maxHealth: 1e9, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 } as never];
      return encounter;
    };
    const damageWith = (burn: number) => {
      const levels = { ...freshLevels(), pistol_burn: burn };
      const shot = createShot(weaponStats('pistol', levels), levels, false, () => .99, {});
      return hitWithShot(arena(), shot, 1, false, 0, 1)!.damage;
    };
    expect(damageWith(3)).toBeCloseTo(damageWith(0), 6);
  });

  it('战争之王：当前弹匣每剩 1 发，爆炸伤害 +10%', () => {
    expect(warlordDamageScale(0)).toBe(1);
    expect(warlordDamageScale(5)).toBeCloseTo(1.5);
    expect(warlordDamageScale(15)).toBeCloseTo(2.5);
  });

  it('卡片与图鉴写的是爆炸半径，不再是「子弹增伤」', () => {
    expect(WARLORD_BASE_RADIUS).toBe(6.5);
    expect(WARLORD_BASE_RADIUS / 5).toBeCloseTo(1.3, 6);
    expect(upgradePreview('pistol', freshLevels(), 'pistol_burn')).toEqual([
      { label: '爆炸半径', before: WARLORD_BASE_RADIUS, after: WARLORD_BASE_RADIUS * burnRadiusScale(1), digits: 1, unit: '米' },
    ]);
  });
});
