import { describe, expect, it } from 'vitest';
import enemies from '../../configs/enemies.json';
import weapons from '../../configs/weapons.json';
import upgrades from '../../configs/upgrades.json';
import waves from '../../configs/waves.json';
import { ENEMY_RULES, ROGUE_RULES, SURVIVAL, ZOMBIE_TYPES, zombieScale, zombieSpeed } from '../../src/game/config';
import { WEAPONS } from '../../src/game/weapons';
import { RARITIES, SKILLS, UPGRADES, criticalStats, freshLevels, skillStats, waveCounts, waveRate, weaponStats } from '../../src/game/rogue';

const weaponTable = weapons.list as Record<string, { damage: number; capacity: number }>;

describe('四类可调参数直接生效', () => {
  it('敌人生命、护甲、移速、体型与特殊规则来自 enemies.json', () => {
    expect(ZOMBIE_TYPES.giant.health).toBe(enemies.types.giant.health);
    expect(ZOMBIE_TYPES.giant.armor).toBe(enemies.types.giant.armor);
    expect(zombieScale('giant')).toBe(enemies.types.giant.scale);
    expect(zombieSpeed('football')).toBe(enemies.types.football.speed);
    expect(ENEMY_RULES.charger.staggerDuration).toBe(enemies.rules.charger.staggerDuration);
    expect(ENEMY_RULES.berserker.threshold).toBe(enemies.rules.berserker.threshold);
    expect(SURVIVAL.maxZombies).toBe(enemies.survival.maxZombies);
  });

  it('武器基础属性来自 weapons.json 且顺序固定', () => {
    // 顺序按解锁门槛排列：步枪无门槛，之后依次 5 / 10 / 20 / 50 波。
    expect(WEAPONS.map(gun => gun.id)).toEqual(['rifle', 'sniper', 'revolver', 'pistol', 'p90']);
    for (const gun of WEAPONS) {
      expect(gun.damage).toBe(weaponTable[gun.id].damage);
      expect(gun.capacity).toBe(weaponTable[gun.id].capacity);
    }
  });

  it('所有武器都是全自动，可按住连续射击', () => {
    for (const gun of WEAPONS) expect(gun.automatic).toBe(true);
  });

  it('升级上限、品质权重、每级加成与技能基础值来自 upgrades.json', () => {
    expect(UPGRADES.damage.max).toBe(Infinity); // max 为负数表示不限级
    expect(UPGRADES.reload.max).toBe(Infinity); // 装填不再限级，与攻速一致
    expect(RARITIES.common.weight).toBe(upgrades.rarities.common.weight);
    expect(RARITIES.legendary.multiplier).toBe(upgrades.rarities.legendary.multiplier);
    expect(upgrades.bonuses.laserTick).toBe(0.1);
    expect(upgrades.bonuses.laserDamageShare).toBe(0.2);

    const levels = freshLevels();
    expect(weaponStats('rifle', { ...levels, damage: 1 }).damage)
      .toBeCloseTo(weaponTable.rifle.damage * (1 + upgrades.bonuses.damagePerLevel));
    expect(weaponStats('revolver', { ...levels, revolver_draw: 1 }).capacity)
      .toBe(Math.round(weaponTable.revolver.capacity * (1 + upgrades.bonuses.revolverCapacityPerLevel)));
    expect(criticalStats('pistol', { ...levels, critical_chance: 1 }).chance)
      .toBeCloseTo(upgrades.bonuses.baseCriticalChance + upgrades.bonuses.criticalChancePerLevel);
    expect(skillStats('rifle', levels).duration).toBe(SKILLS.rifle.duration);
    expect(SKILLS.pistol.cooldown).toBe(upgrades.skills.pistol.cooldown);
    expect(ROGUE_RULES.rerollsPerRun).toBe(upgrades.rerollsPerRun);
  });

  it('正式配置里不锁暴击率：baseCriticalChance 生效，不被调试开关盖掉', () => {
    // 这里直接读配置文件（绕过 tests/setup.ts 关掉的内存副本）：
    // debug.lockCriticalChance 一旦是 true，所有武器的暴击率下限都会被抬到 100%，改基础值也不会生效。
    expect((upgrades as { debug?: { lockCriticalChance?: boolean } }).debug?.lockCriticalChance).toBe(false);
    expect(upgrades.bonuses.baseCriticalChance).toBeLessThan(1);
    expect(criticalStats('rifle', freshLevels()).chance).toBeCloseTo(upgrades.bonuses.baseCriticalChance);
  });

  it('每波僵尸组成与刷新率来自 waves.json', () => {
    expect(waveCounts(1).normal).toBe(waves.base.wave1.normal);
    expect(waveCounts(4).cone).toBe(waves.inserted.wave4.cone);
    expect(waveCounts(6).bucket).toBe(waves.inserted.wave6.bucket);
    expect(waveRate(1)).toBe(Math.min(SURVIVAL.maxSpawnRate,
      Math.max(waves.minRate, (waves.base.wave1.normal - 1) / waves.rateWindow)));
    expect(waves.intel.giant.wave).toBeGreaterThan(1);
  });
});
