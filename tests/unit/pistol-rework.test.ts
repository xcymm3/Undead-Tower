import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createShot, hitWithShot, pistolRampScale } from '../../src/game/combat';
import { Encounter } from '../../src/game/encounter';
import { UPGRADES, freshLevels, upgradePreview, weaponStats } from '../../src/game/upgrades';

/** 血量足够高的靶子：一发打不死，才能读到完整伤害。 */
const arena = () => {
  const encounter = new Encounter();
  encounter.reset('survival', 'hard');
  encounter.zombies = [{ id: 1, kind: 'normal', health: 1e9, maxHealth: 1e9, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 } as never];
  return encounter;
};

const gameSource = () => readFileSync(resolve(process.cwd(), 'src/game/Game.ts'), 'utf8');

describe('手枪改版：连锁反应与越战越勇', () => {
  it('越战越勇是神话专属，只出一级，卡面写清每秒与上限', () => {
    expect(UPGRADES.pistol_momentum.name).toBe('越战越勇');
    expect(UPGRADES.pistol_momentum.max).toBe(1);
    expect(UPGRADES.pistol_momentum.rarity).toBe('mythic');
    expect(UPGRADES.pistol_momentum.skill).toBe(true);
    expect(UPGRADES.pistol_momentum.detail).toContain('每过 1 秒');
    expect(UPGRADES.pistol_momentum.detail).toContain('50%');
    expect(UPGRADES.pistol_momentum.detail).toContain('最多 500%');
  });

  it('越战越勇的增伤走特殊技能乘区：开火倍率直接乘进最终伤害', () => {
    const levels = { ...freshLevels(), pistol_momentum: 1 };
    const hitAt = (scale: number) => hitWithShot(
      arena(),
      createShot(weaponStats('pistol', levels), levels, false, () => .99, { specialScale: scale }),
      1, false,
    )!.damage;
    const base = hitAt(1);
    // 技能满 10 秒：×6（+500%）。
    expect(hitAt(pistolRampScale(1, 10)) / base).toBeCloseTo(6, 6);
    // 5 秒：×3.5。
    expect(hitAt(pistolRampScale(1, 5)) / base).toBeCloseTo(3.5, 6);
    // 没拿到升级：任何秒数都不加成。
    expect(pistolRampScale(0, 30)).toBe(1);
  });

  it('越战越勇的卡片指标：每秒 +50%、上限 +500%', () => {
    expect(upgradePreview('pistol', freshLevels(), 'pistol_momentum')).toEqual([
      { label: '每秒增伤', before: 0, after: 50, digits: 0, unit: '%' },
      { label: '增伤上限', before: 0, after: 500, digits: 0, unit: '%' },
    ]);
  });

  it('连锁反应不再要求技能期间：判定里没有 active 条件，卡面同步', () => {
    expect(UPGRADES.pistol_chain.detail).toContain('击毁机器人后');
    expect(UPGRADES.pistol_chain.detail).toContain('残骸处');
    expect(UPGRADES.pistol_chain.detail).not.toContain('技能期间');
    const source = gameSource();
    expect(source).toContain("if (killed && weaponId === 'pistol' && levels.pistol_chain > 0");
    expect(source).not.toContain("weaponId === 'pistol' && active && levels.pistol_chain > 0");
  });

  it('战争之王爆炸也会触发连锁反应', () => {
    const source = gameSource();
    const at = source.indexOf('// 战争之王：蓄满一秒');
    expect(at, '没有找到战争之王爆炸调用').toBeGreaterThan(0);
    const call = source.slice(at, at + 420);
    // 第四个参数是 chain：必须为 true，战争之王炸死的目标才会继续按概率续链。
    expect(call).toContain('warlordDamageScale(ammoBefore), true)');
  });

  it('越战越勇不再改射速，旧弹耗叠层已移除', () => {
    const source = gameSource();
    expect(source).not.toContain('momentumShots');
    expect(source).toContain('pistolRampScale(levels.pistol_momentum, this.momentumSeconds)');
  });
});
