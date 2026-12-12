import { describe, expect, it } from 'vitest';
import { applyUpgrade, freshLevels, rerollChoices, UPGRADE_IDS, upgradeChoices, UPGRADES } from '../../src/game/rogue';
import type { UpgradeId } from '../../src/game/rogue';
import { ROGUE_RULES } from '../../src/game/config';
import { TALENTS, freshTalentLevels, talentEffects } from '../../src/game/talents';
import { seededRandom } from '../../src/game/geometry';

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id));

describe('三选一刷新', () => {
  it('池充足时刷新一定换掉整组选项且不重复', () => {
    const levels = freshLevels(), random = seededRandom(11);
    let previous = upgradeChoices(levels, random, 'rifle');
    for (let round = 0; round < 20; round++) {
      const next = rerollChoices(levels, random, 'rifle', previous);
      expect(next).toHaveLength(3);
      expect(new Set(next).size).toBe(3);
      expect(sameSet(next, previous)).toBe(false);
      previous = next;
    }
  });

  it('可选池只剩三项时仍返回可用选项，不无限重试', () => {
    const levels = freshLevels();
    // 三选一只出本武器专属：留三条没升满的步枪专属，其余（含通用）全部关掉。
    const keep: UpgradeId[] = ['rifle_rhythm', 'rifle_thunder', 'rifle_endless'];
    for (const id of UPGRADE_IDS) if (!keep.includes(id)) levels[id] = UPGRADES[id].max;
    // 超载暴击会放开致命概率的等级上限：这里把致命概率也点满（20 级），池子才真的只剩这三条。
    levels.critical_chance = 20;
    const random = seededRandom(5);
    const first = upgradeChoices(levels, random, 'rifle');
    expect([...first].sort()).toEqual([...keep].sort());
    const next = rerollChoices(levels, random, 'rifle', first);
    expect([...next].sort()).toEqual([...keep].sort());
  });

  it('刷新出来的选项都能正常应用', () => {
    const levels = freshLevels(), random = seededRandom(3);
    const choices = rerollChoices(levels, random, 'pistol', upgradeChoices(levels, random, 'pistol'));
    expect(choices.length).toBeGreaterThan(0);
    for (const id of choices) expect(applyUpgrade('pistol', levels, choices, id)).not.toBeNull();
  });

  it('基础额度为 0 次，刷新次数全部来自天赋', () => {
    expect(ROGUE_RULES.rerollsPerRun).toBe(0);
    // 天赋「刷新」5 级 = 5 次，和生命同一套价格。
    const reroll = TALENTS.find(item => item.id === 'reroll')!;
    expect(reroll.maxLevel).toBe(5);
    expect(reroll.prices).toEqual([20, 50, 100, 500, 1000]);
    expect(talentEffects({ ...freshTalentLevels(), reroll: 5 }).rerolls).toBe(5);
    expect(talentEffects(freshTalentLevels()).rerolls).toBe(0);
  });
});
