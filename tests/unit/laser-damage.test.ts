import { describe, expect, it } from 'vitest';
import { Encounter } from '../../src/game/encounter';
import { laserBonusScale, laserShare } from '../../src/game/combat';
import { freshLevels } from '../../src/game/upgrades';
import { HOT_STRIKE_PER_LEVEL, upgradePower } from '../../src/game/upgrades';

describe('激光伤害：护甲与增伤', () => {
  const armored = () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.zombies = [{ id: 1, kind: 'cone', health: 200, maxHealth: 200, armorHealth: 100, x: 0, z: -14, bornAt: 0, downTime: 0 } as never];
    return encounter;
  };

  it('带护甲敌人：伤害数字只算扣掉的血量，不把护甲重复计入', () => {
    const encounter = armored();
    const result = encounter.hit(1, false, 30)!;
    // 30 点伤害：护甲 100→70，血 200→170，报出来的伤害应当是 30 而不是 60。
    expect(result.damage).toBe(30);
    expect(encounter.zombies[0].health).toBe(170);
    expect(encounter.zombies[0].armorHealth).toBe(70);
  });

  it('激光吃燃烧增伤：打燃烧目标按级数加成，普通目标不变', () => {
    const levels = { ...freshLevels(), hot_strike: 2 };
    const plain = laserBonusScale(levels, false);
    const burning = laserBonusScale(levels, true);
    expect(plain).toBe(1);
    expect(burning).toBeCloseTo(1 + HOT_STRIKE_PER_LEVEL * upgradePower(levels, 'hot_strike'), 5);
    expect(burning).toBeGreaterThan(1.5);
    // 没有该升级时不加成
    expect(laserBonusScale(freshLevels(), true)).toBe(1);
  });

  it('激光倍率本身只由形态与纳米科技决定（暴击/爆头不参与）', () => {
    const levels = { ...freshLevels(), sniper_nano: 2 };
    const plain = laserShare(levels, false);
    expect(laserShare(levels, true) / plain).toBeCloseTo(5, 6); // 1 / 0.2
    expect(laserShare({ ...freshLevels(), sniper_nano: 0 }, false)).toBeCloseTo(0.2, 6);
  });
});
