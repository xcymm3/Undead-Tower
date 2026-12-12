import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createShot, hitWithShot } from '../../src/game/combat';
import { Encounter } from '../../src/game/encounter';
import { freshLevels, weaponStats } from '../../src/game/upgrades';

/**
 * 乘区结构：
 *   单发 = 面板 × 爆头 × 暴击 × 通用技能乘区（相加）× 特殊技能乘区（相乘）× 特殊减伤
 */
describe('乘区：通用相加、特殊相乘', () => {
  const arena = () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.zombies = [{ id: 1, kind: 'normal', health: 1e9, maxHealth: 1e9, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 } as never];
    return encounter;
  };
  const shoot = (genericBonus: number, specialScale: number, hitScale = 1) => {
    const levels = freshLevels();
    const shot = createShot(weaponStats('rifle', levels), levels, false, () => .99, { genericBonus, specialScale });
    return hitWithShot(arena(), shot, 1, false, 0, hitScale)!.damage;
  };
  const base = weaponStats('rifle', freshLevels()).damage;

  it('通用技能乘区：多个加成相加（+50% 而不是 ×1.5 再乘）', () => {
    expect(shoot(0.5, 1)).toBeCloseTo(base * 1.5, 4);
    // 两个 +50% 的通用升级叠起来是 1 + 1.0，不是 1.5 × 1.5
    expect(shoot(1, 1)).toBeCloseTo(base * 2, 4);
  });

  it('特殊技能乘区：多个相乘', () => {
    expect(shoot(0, 2)).toBeCloseTo(base * 2, 4);
    expect(shoot(0, 2 * 1.5)).toBeCloseTo(base * 3, 4);
  });

  it('通用与特殊之间是乘法', () => {
    expect(shoot(0.5, 2)).toBeCloseTo(base * 1.5 * 2, 4);
  });

  it('特殊减伤（以暴制暴）单独乘在最后', () => {
    expect(shoot(0, 1, 0.5)).toBeCloseTo(base * 0.5, 4);
  });

  it('通用升级在代码里是相加（bonus +=），不是相乘', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('let bonus = 0;');
    expect(game).toContain("bonus += CHARGE_DAMAGE_PER_LEVEL");
    expect(game).toContain("bonus += PURE_SHOT_PER_LEVEL");
    expect(game).toContain("bonus += VIGOR_DAMAGE_PER_TEN_HP");
  });
});
