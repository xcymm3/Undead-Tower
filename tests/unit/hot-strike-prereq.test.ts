import { describe, expect, it } from 'vitest';
import { UPGRADES, freshLevels, prerequisiteMet, upgradeChoices } from '../../src/game/upgrades';

describe('趁热打铁：需要先点出燃烧之魂', () => {
  it('未获得燃烧之魂时不满足前置', () => {
    expect(UPGRADES.hot_strike.requires).toEqual(['burn_soul']);
    expect(prerequisiteMet(freshLevels(), 'hot_strike')).toBe(false);
  });

  it('拿到燃烧之魂后才进抽取池', () => {
    const levels = { ...freshLevels(), burn_soul: 1 };
    expect(prerequisiteMet(levels, 'hot_strike')).toBe(true);
    // 抽取池按 prerequisites 过滤：未点亮燃烧之魂时，抽多少次都不会出现趁热打铁。
    const without = new Set<string>();
    const withBurn = new Set<string>();
    for (let i = 0; i < 200; i++) {
      for (const id of upgradeChoices(freshLevels(), () => (i % 89) / 89, 'rifle')) without.add(id);
      for (const id of upgradeChoices(levels, () => (i % 89) / 89, 'rifle')) withBurn.add(id);
    }
    expect(without.has('hot_strike')).toBe(false);
    expect(withBurn.has('hot_strike')).toBe(true);
  });

  it('卡面写明了前置', () => {
    expect(UPGRADES.hot_strike.detail).toContain('需先获得燃烧之魂');
  });
});
