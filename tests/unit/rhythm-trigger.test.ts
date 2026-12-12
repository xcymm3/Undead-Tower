import { describe, expect, it } from 'vitest';
import { createShot, hitWithShot } from '../../src/game/combat';
import { Encounter } from '../../src/game/encounter';
import { UPGRADES, freshLevels, weaponStats } from '../../src/game/upgrades';
import type { UpgradeLevels } from '../../src/game/upgrades';
import { LIGHTNING_DAMAGE_PERCENT } from '../../src/game/config';

/**
 * 惩戒降临的触发闸门：走真实的 createShot → hitWithShot → Encounter.hit，
 * 不靠读源码字符串。四种「暴击 × 爆头」组合单独结算，证明非暴击不落雷、
 * 而暴击之后打身体和爆头都会落雷（爆头不再是闸门）。
 */
const MAX = 100_000;

function arena() {
  const encounter = new Encounter();
  const zombie = encounter.zombies[0];
  zombie.health = MAX;
  zombie.maxHealth = MAX;
  return { encounter, id: zombie.id };
}

type TriggerCase = { name: string; roll: number; head: boolean; critical: boolean; lightning: boolean };
const cases: TriggerCase[] = [
  { name: '不暴击 + 打身体', roll: .9, head: false, critical: false, lightning: false },
  { name: '不暴击 + 爆头', roll: .9, head: true, critical: false, lightning: false },
  { name: '暴击 + 打身体', roll: 0, head: false, critical: true, lightning: true },
  { name: '暴击 + 爆头', roll: 0, head: true, critical: true, lightning: true },
];

/** 一次完整命中结算：roll < 基础暴击率即暴击，head 由射线命中部位决定。 */
function fire(weapon: 'rifle' | 'pistol', withUpgrade: boolean, roll: number, head: boolean) {
  const levels = { ...freshLevels(), ...(withUpgrade ? { rifle_rhythm: 1 } : {}) } as UpgradeLevels;
  const { encounter, id } = arena();
  const shot = createShot(weaponStats(weapon, levels), levels, false, () => roll);
  const hit = hitWithShot(encounter, shot, id, head);
  return {
    rolledCritical: shot.projectiles[0],
    critical: hit?.critical ?? false,
    lightning: hit?.lightning ?? false,
    damage: hit?.shotDamage ?? 0,
    dealt: MAX - encounter.zombies[0].health,
  };
}

describe('惩戒降临：只要暴击就触发（打身体也算）', () => {
  it.each(cases)('$name → 闪电 $lightning', (c) => {
    const result = fire('rifle', true, c.roll, c.head);
    // 先确认夹具真造出了预期的暴击状态，否则下面的 lightning 断言没有意义。
    expect(result.rolledCritical).toBe(c.critical);
    expect(result.critical).toBe(c.critical);
    expect(result.lightning).toBe(c.lightning);
  });

  it.each(cases)('$name：只有暴击才多结算 5% 最大生命', (c) => {
    const withSkill = fire('rifle', true, c.roll, c.head);
    const without = fire('rifle', false, c.roll, c.head);
    const bonus = c.lightning ? MAX * LIGHTNING_DAMAGE_PERCENT : 0;
    // 结算出来的伤害与实际扣血都要对上：闪电不是只亮一道特效、伤害照样进账。
    expect(withSkill.damage - without.damage).toBeCloseTo(bonus, 3);
    expect(withSkill.dealt - without.dealt).toBeCloseTo(bonus, 3);
  });

  it('打身体与爆头的子弹伤害仍按爆头倍率区分，闪电只认暴击', () => {
    const body = fire('rifle', true, 0, false);
    const head = fire('rifle', true, 0, true);
    // 两者都落雷；差别只在子弹本身的爆头倍率。
    expect(body.lightning).toBe(true);
    expect(head.lightning).toBe(true);
    expect(head.damage).toBeGreaterThan(body.damage);
    expect(head.damage - body.damage).toBeCloseTo(body.damage - MAX * LIGHTNING_DAMAGE_PERCENT, 3);
  });

  it('没装惩戒降临、或换成别的武器，暴击（含打身体）也不落雷', () => {
    expect(fire('rifle', false, 0, true).lightning).toBe(false);
    expect(fire('rifle', false, 0, false).lightning).toBe(false);
    expect(fire('pistol', true, 0, true).lightning).toBe(false);
    expect(fire('pistol', true, 0, false).lightning).toBe(false);
  });

  it('卡面说明写清了「暴击时」与「打身体也算」', () => {
    expect(UPGRADES.rifle_rhythm.detail).toContain('暴击时降下金色闪电');
    expect(UPGRADES.rifle_rhythm.detail).toContain('打身体也算');
    expect(UPGRADES.rifle_rhythm.detail).toContain('5%');
  });
});
