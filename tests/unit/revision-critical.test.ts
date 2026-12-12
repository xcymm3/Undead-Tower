import { describe, expect, it, vi } from 'vitest';
import { Material, Raycaster, Vector3 } from 'three';
import { createShot, hitWithShot, criticalRandom, projectileHits } from '../../src/game/combat';
import { criticalStats, freshLevels, weaponStats, skillStats, upgradePreview, UPGRADES, eligibleUpgrades, upgradeMax, applyUpgrade, type UpgradeLevels } from '../../src/game/upgrades';
import { WEAPON_IDS, WEAPONS } from '../../src/game/weapons';
import { Encounter } from '../../src/game/encounter';
import { ZombieField } from '../../src/game/zombies';
import { seededRandom } from '../../src/game/geometry';
import { LeaderboardStore } from '../../src/game/leaderboard';
import { ROGUE_KEY } from '../../src/game/rogue';
import upgrades from '../../configs/upgrades.json';

/** 基础暴击率来自配置：改配置时这里的断言跟着走，不用再逐个改数字。 */
const BASE_CRIT = upgrades.bonuses.baseCriticalChance as number;

function arena() {
  const encounter = new Encounter(); encounter.mode = 'survival';
  encounter.zombies = [-15, -21].map((z, id) => ({ id, kind: 'normal' as const, health: 10000, maxHealth: 10000, armorHealth: 0, x: 0, z, bornAt: 0, downTime: 0 }));
  return encounter;
}
describe('致命概率：超载暴击后放开到 200%', () => {
  it('默认 10 级封顶；点出超载暴击后可以点到 20 级', () => {
    const plain = freshLevels();
    const overloaded = { ...freshLevels(), rifle_overcharge: 1 };
    expect(upgradeMax(plain, 'critical_chance')).toBe(10);
    expect(upgradeMax(overloaded, 'critical_chance')).toBe(20);

    // 10 级时无超载已经超过 100% 不再进池；有超载还能继续点。
    const ten = { ...overloaded, critical_chance: 10 } as UpgradeLevels;
    expect(applyUpgrade('rifle', ten, ['critical_chance'], 'critical_chance')).not.toBeNull();
    const full = { ...overloaded, critical_chance: 20 } as UpgradeLevels;
    expect(applyUpgrade('rifle', full, ['critical_chance'], 'critical_chance')).toBeNull();

    // 20 级 = 致命概率本身 +200%，基础与超载暴击附带的暴击率另计。
    expect(criticalStats('rifle', full).chance).toBeCloseTo(BASE_CRIT + 2 + 0.4, 6);
    expect(criticalStats('rifle', ten).chance - 1).toBeGreaterThan(0.4);
  });
});

describe('独立暴击成长', () => {
  it.each(WEAPON_IDS)('%s 身体可暴击，基础爆头不成长，预览与生产公式一致', weapon => {
    const levels = freshLevels(), base = WEAPONS.find(w => w.id === weapon)!;
    // 基础暴击率是配置里的 10%：不点升级时大多数子弹不暴击。
    expect(criticalStats(weapon, levels)).toEqual({ chance: BASE_CRIT, multiplier: 1.5 });
    for (let n = 0; n <= 5; n++) expect(criticalStats(weapon, { ...levels, critical_chance: n }).chance).toBeCloseTo(BASE_CRIT + .10 * n);
    for (let n = 0; n <= 4; n++) expect(criticalStats(weapon, { ...levels, critical_damage: n }).multiplier).toBe(1.5 + .5 * n);
    expect(criticalStats(weapon, { ...levels, critical_chance: 50, critical_damage: 40 })).toEqual({ chance: BASE_CRIT + 5, multiplier: 21.5 });
    // 暴击点满（+100 个百分点）后必定暴击，用来核对爆头与暴击倍率如何叠加。
    const grown = { ...levels, critical_chance: 10, critical_damage: 4, revolver_lock: 3, head: 99 };
    expect(weaponStats(weapon, grown).headMultiplier).toBe(base.headMultiplier ?? 2);
    // 候选池 = 本武器专属 + 通用升级：通用条目在池里，废弃的 head 不在。
    expect(eligibleUpgrades(weapon)).toContain('critical_chance');
    expect(eligibleUpgrades(weapon)).not.toContain('head');
    expect(eligibleUpgrades(weapon).length).toBeGreaterThanOrEqual(1);
    // 图鉴预览仍按同一套「当前 → 升级后」公式。
    expect(upgradePreview(weapon, levels, 'critical_damage')).toEqual([{ label: '暴击伤害', before: 1.5, after: 2.25, digits: 2, unit: '倍' }]);
    expect(UPGRADES.critical_chance.max).toBe(10);
    // 暴击率已经超过 100%，没有「这一发没暴击」的分支：只核对爆头与暴击倍率叠加。
    for (const head of [false, true]) {
      const e = arena(), shot = createShot(weaponStats(weapon, grown), grown, false, () => .99);
      expect(hitWithShot(e, shot, 0, head)?.critical).toBe(true);
      expect(10000 - e.zombies[0].health).toBeCloseTo(base.damage * (head ? base.headMultiplier ?? 2 : 1) * 3.5);
    }
  });
  it('左轮致命锁定只加暴击伤害，暴击率不再封顶（溢出部分留给超载暴击），旧head字段不参与计算', () => {
    const l = { ...freshLevels(), critical_chance: 5, revolver_lock: 3 };
    expect(criticalStats('revolver', l).chance).toBeCloseTo(BASE_CRIT + .5);
    // 致命锁定不再提供暴击率。
    expect(criticalStats('revolver', l, true).chance).toBeCloseTo(BASE_CRIT + .5);
    expect(skillStats('revolver', l).criticalChanceBonus).toBeCloseTo(0);
    expect(criticalStats('pistol', l, true).chance).toBeCloseTo(BASE_CRIT + .5);
    expect(criticalStats('revolver', { ...l, revolver_lock: 99 }, true).chance).toBeCloseTo(BASE_CRIT + .5);
    const old = { ...freshLevels(), head: 5 } as Record<string, number>; delete old.critical_chance; delete old.critical_damage;
    expect(criticalStats('pistol', old as UpgradeLevels)).toEqual({ chance: BASE_CRIT, multiplier: 1.5 });
    expect(weaponStats('pistol', old as UpgradeLevels).headMultiplier).toBe(2);
    const raw = JSON.stringify([{ rogue: { version: 2, levels: old } }]);
    const store = new LeaderboardStore({ getItem: () => raw, setItem: () => { throw new Error('read must not write'); } }, ROGUE_KEY);
    expect(store.read()).toEqual([]); expect(freshLevels()).not.toHaveProperty('head');
  });
});
describe('真实弹丸判定粒度与碰撞', () => {
  it('技能改为交替单发，爆头按基础倍率结算', () => {
    // 暴击点满（基础 10% + 100 个百分点）保证这一发必定暴击，伤害按 1.5 倍暴击倍率结算。
    const levels = { ...freshLevels(), critical_chance: 10 }, e = arena();
    const pistol = createShot(weaponStats('pistol', levels), levels, true, () => .99);
    expect(pistol.projectiles).toEqual([true]);
    const before = e.zombies[0].health;
    hitWithShot(e, pistol, 0, false, 0);
    expect(before - e.zombies[0].health).toBeCloseTo(pistol.weapon.damage * 1.5);
    const headShot = createShot(weaponStats('pistol', levels), levels, true, () => .99);
    const health = e.zombies[0].health;
    hitWithShot(e, headShot, 0, true, 0);
    // 技能爆头加成随旧专属一起移除，现在只吃基础爆头倍率（再叠暴击倍率）。
    expect(health - e.zombies[0].health).toBeCloseTo(headShot.weapon.damage * 2 * 1.5);
  });
  it('贯穿弹沿真实实例碰撞共享一次判定，不重复抽样；世界/未命中不返回伤害反馈', () => {
    const e = arena(), levels = freshLevels(), random = vi.fn(() => 0), field = new ZombieField(); field.sync(e);
    try {
      const shot = createShot(weaponStats('sniper', levels), levels, true, random);
      const ray = new Raycaster(new Vector3(0, 1.25, 9), new Vector3(0, 0, -1));
      const hits = projectileHits(ray.intersectObject(field), h => field.decode(h), 2);
      expect(hits.map(h => field.decode(h)?.id)).toEqual([0, 1]);
      hits.forEach((hit) => { const target = field.decode(hit)!; expect(hitWithShot(e, shot, target.id, target.head)?.critical).toBe(true); });
      expect(random).toHaveBeenCalledTimes(1);
      expect(10000 - e.zombies[0].health).toBe(shot.weapon.damage * 1.5);
      expect(10000 - e.zombies[1].health).toBeCloseTo(shot.weapon.damage * 1.5);
      expect(hitWithShot(e, shot, 999, true)).toBeNull(); e.hit(0, false, 99999); expect(hitWithShot(e, shot, 0, true)).toBeNull();
      createShot(weaponStats('rifle', levels), levels, false, random);
      expect(random).toHaveBeenCalledTimes(2);
    } finally { field.dispose(); (field.material as Material).dispose(); }
  });
  it('独立随机流可重放，刷怪/升级/命中决策采样不改变暴击序列', () => {
    const a = criticalRandom(42031), b = criticalRandom(42031), unrelated = seededRandom(42031);
    for (let i = 0; i < 1000; i++) { for (let j = 0; j < i % 7; j++) unrelated(); expect(a()).toBe(b()); }
    const sample = criticalRandom(55); let hits = 0; for (let i = 0; i < 100000; i++) if (sample() < .05) hits++;
    expect(hits / 100000).toBeCloseTo(.05, 2);
  });
  it('每次命中都带自己的伤害与暴击标记，爆头按独立倍率结算', () => {
    const e = arena(), levels = { ...freshLevels(), critical_chance: 10 };
    // 暴击率超过 100%：爆头与暴击是两个独立倍率，命中反馈里两个标记都为真。
    const plain = createShot(weaponStats('pistol', levels), levels, false, () => .99);
    const before = e.zombies[0].health;
    const headHit = hitWithShot(e, plain, 0, true);
    expect(headHit?.critical).toBe(true); expect(headHit?.damage).toBeGreaterThan(0);
    expect(before - e.zombies[0].health).toBeCloseTo(plain.weapon.damage * 2 * 1.5);
    const crit = createShot(weaponStats('pistol', levels), levels, false, () => 0);
    expect(hitWithShot(e, crit, 1, false)?.critical).toBe(true);
  });
});
