import { afterEach, describe, expect, it } from 'vitest';
import {
  criticalStats, debugOverrides, eligibleUpgrades, freshLevels, isExclusive, RARITIES, UPGRADES,
  rollQualities, setDebugOverrides, setTalentModifiers, upgradeChoices, upgradeRarity, UPGRADE_IDS,
} from '../../src/game/upgrades';
import type { UpgradeId } from '../../src/game/upgrades';
import { seededRandom } from '../../src/game/geometry';

/** 每个用例结束都恢复正式规则，避免调试状态串到别的文件。 */
afterEach(() => {
  setDebugOverrides({ lockCriticalChance: false });
  // 天赋修正是全局单例，每个用例跑完复位，避免串味。
  setTalentModifiers({ damageScale: 1, criticalBonus: 0, luckScale: 1, exclusiveGuarantee: false });
});

const WEAPONS = ['rifle', 'p90', 'pistol', 'revolver', 'sniper'] as const;

describe('升级池、品质规则与调试开关', () => {
  it('调试开关默认关闭，暴击率来自基础公式', () => {
    expect(debugOverrides()).toEqual({ lockCriticalChance: false });
    // 基础暴击率 5%：不点升级时只有二十分之一的子弹暴击。
    expect(criticalStats('rifle', freshLevels()).chance).toBeCloseTo(.05);
    expect(isExclusive('damage')).toBe(false);
  });

  it('候选池是「本武器专属 + 通用升级」，不含别的枪的专属', () => {
    for (const weapon of WEAPONS) {
      const pool = eligibleUpgrades(weapon);
      expect(pool.length).toBeGreaterThan(0);
      for (const id of pool) {
        // 通用升级没有 weapon 字段，剩下的必须正好是本武器。
        if (!isExclusive(id)) { expect(UPGRADES[id].weapon).toBeUndefined(); continue; }
        expect(UPGRADES[id].weapon).toBe(weapon);
      }
    }
    // 通用升级对所有枪都在池里；别的枪的专属一条都不在。
    expect(eligibleUpgrades('rifle')).toContain('damage');
    expect(eligibleUpgrades('revolver')).toContain('critical_chance');
    expect(eligibleUpgrades('rifle')).not.toContain('revolver_reaper');
    expect(eligibleUpgrades('revolver')).not.toContain('rifle_core');
  });

  it('抽取多轮只出现本武器专属与通用升级，两者都会抽到', () => {
    for (const weapon of WEAPONS) {
      const pool = new Set(eligibleUpgrades(weapon));
      let general = 0, exclusive = 0;
      for (let seed = 0; seed < 120; seed++) {
        const choices = upgradeChoices(freshLevels(), seededRandom(seed * 31 + 7), weapon);
        for (const id of choices) {
          expect(pool.has(id)).toBe(true);
          if (isExclusive(id)) exclusive++; else general++;
        }
      }
      expect(general).toBeGreaterThan(0);
      expect(exclusive).toBeGreaterThan(0);
    }
  });

  it('保底天赋点亮后，第 5/10/15… 波必出专属，其它波次不强制', () => {
    const withExclusive = (wave: number) => {
      let hits = 0;
      for (let seed = 0; seed < 200; seed++) {
        const choices = upgradeChoices(freshLevels(), seededRandom(seed), 'rifle', wave);
        if (choices.some(id => isExclusive(id))) hits++;
      }
      return hits;
    };
    // 没点天赋时，5 的倍数和其它波次一样：只是概率，不是保底。
    expect(withExclusive(5)).toBeLessThan(200);
    setTalentModifiers({ exclusiveGuarantee: true });
    expect(withExclusive(5)).toBe(200);
    expect(withExclusive(10)).toBe(200);
    expect(withExclusive(15)).toBe(200);
    expect(withExclusive(20)).toBe(200);
    // 无尽模式第 21 波往后照样每五波一次，25、30 也要保底。
    expect(withExclusive(25)).toBe(200);
    expect(withExclusive(30)).toBe(200);
    // 3 不是 5 的倍数，仍然会出现三张全通用。
    expect(withExclusive(3)).toBeLessThan(200);
    // 旧规则里的 1/6/11 不再特殊。
    expect(withExclusive(6)).toBeLessThan(200);
  });

  it('专属品质由等级上限决定：能升多级的是传奇，只能升 1 级的是神话', () => {
    for (const id of UPGRADE_IDS) {
      // 通用升级正常没有固定品质，只有「传奇档」那几条例外。
      if (!isExclusive(id)) {
        expect(upgradeRarity(id)).toBe(UPGRADES[id].max === 1 && UPGRADES[id].rarity === 'legendary' ? 'legendary' : undefined);
        continue;
      }
      expect(upgradeRarity(id)).toBe(UPGRADES[id].max > 1 ? 'legendary' : 'mythic');
    }
    expect(upgradeRarity('sniper_nano')).toBe('legendary');
    expect(upgradeRarity('sniper_retaliate')).toBe('mythic');
    expect(upgradeRarity('rifle_double')).toBe('legendary');
    expect(upgradeRarity('rifle_rhythm')).toBe('mythic');
  });

  it('专属品质固定，不参与随机滚品质', () => {
    expect(rollQualities(['sniper_nano'], () => .99).sniper_nano).toBe('legendary');
    expect(rollQualities(['sniper_retaliate'], () => .01).sniper_retaliate).toBe('mythic');
  });

  it('普通升级只出普通/稀有/史诗，传奇与神话权重为 0', () => {
    expect(Object.values(RARITIES).map(r => r.weight)).toEqual([55, 25, 20, 0, 0]);
    expect(RARITIES.mythic.multiplier).toBe(3.5);
    // 通用升级即便滚到 0.99 也不会越到传奇/神话。
    const rarity = rollQualities(['damage'], () => .99);
    expect(['common', 'rare', 'epic']).toContain(rarity.damage);
  });

  it('神话专属前 4 波不进池，第 5 波起才可能出现', () => {
    const levels = freshLevels();
    const mythicIds = (weapon: typeof WEAPONS[number], wave: number) => {
      const seen = new Set<string>();
      for (let seed = 0; seed < 400; seed++) {
        for (const id of upgradeChoices(levels, seededRandom(seed), weapon, wave)) seen.add(id);
      }
      return [...seen].filter(id => upgradeRarity(id as UpgradeId) === 'mythic');
    };
    for (const weapon of WEAPONS) {
      expect(mythicIds(weapon, 4)).toEqual([]);
      expect(mythicIds(weapon, 5).length).toBeGreaterThan(0);
    }
  });

  it('新手前两局第 5 波保底：三选一里必定有神话', () => {
    const levels = freshLevels();
    for (let seed = 0; seed < 200; seed++) {
      const choices = upgradeChoices(levels, seededRandom(seed), 'rifle', 5, true);
      expect(choices.some(id => upgradeRarity(id) === 'mythic')).toBe(true);
      expect(choices).toHaveLength(3);
    }
    // 第三局起或不在第 5 波时不强制。
    expect(upgradeChoices(levels, seededRandom(1), 'rifle', 6, false)).toHaveLength(3);
  });

  it('lockCriticalChance 打开后所有武器暴击率至少 100%，溢出层不被吞掉', () => {
    setDebugOverrides({ lockCriticalChance: true });
    for (const weapon of WEAPONS) expect(criticalStats(weapon, freshLevels()).chance).toBe(1);
    // 调试锁定把下限抬到 100%，但超载的溢出层照旧叠加：基础 5% + 120% = 125%。
    expect(criticalStats('rifle', { ...freshLevels(), rifle_overcharge: 3 }).chance).toBeCloseTo(1.25);
  });
});
