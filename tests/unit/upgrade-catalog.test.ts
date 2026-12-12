import { describe, expect, it } from 'vitest';
import { UPGRADES, UPGRADE_IDS, eligibleUpgrades, freshLevels, upgradePreview } from '../../src/game/upgrades';

/**
 * 已下线的专属升级不能再回流到抽取池或图鉴。
 *
 * 删除一条专属时，除了配置条目本身，还要清掉代码里的取值分支、验收探针与图标。
 * 这里只锁住「目录层」的结果：id 不在目录里，就不会出现在三选一，也不会出现在图鉴。
 */
const RETIRED = ['pistol_deterrence', 'revolver_quickdraw', 'sniper_calm'];

describe('升级目录：已下线的专属不再出现', () => {
  it.each(RETIRED)('%s 已从目录与配置中移除', id => {
    expect(UPGRADE_IDS).not.toContain(id);
    expect(UPGRADES).not.toHaveProperty(id);
  });

  it('通用升级不写「每级 +X」：数值随品质变化，只靠卡面的当前 → 升级后', () => {
    let checked = 0;
    for (const id of UPGRADE_IDS) {
      if ('weapon' in UPGRADES[id]) continue;
      checked++;
      // 「每级 +20%」这类写法会跟品质冲突（普通只加 30%，史诗加 50%）。
      // 两个例外：强力射击的换算基准要写清楚；传奇通用品质固定，写具体数值不会歧义。
      if (id === 'vigor_shot') {
        expect(UPGRADES[id].detail).toContain('每 10 点生命');
        expect(UPGRADES[id].detail).toContain('1%');
      } else if (id === 'burn_soul') {
        // 燃烧之魂的 30% 上限是固定规则，必须写在卡面上。
        expect(UPGRADES[id].detail).toContain('封顶 30%');
      } else if (UPGRADES[id].rarity === 'legendary') {
        expect(UPGRADES[id].detail.length).toBeGreaterThan(8);
      } else {
        expect(UPGRADES[id].detail).not.toContain('每级');
        expect(UPGRADES[id].detail).not.toMatch(/[+\-]\d/);
        expect(UPGRADES[id].detail).not.toContain('%');
      }
      // 每一条通用升级都必须有可展示的数值预览，否则卡面就空了。
      for (const weapon of ['rifle', 'sniper', 'revolver', 'pistol', 'p90'] as const) {
        expect(upgradePreview(weapon, freshLevels(), id).length).toBeGreaterThan(0);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('每条目录项的说明都写清了具体效果，不是占位文案', () => {
    for (const id of UPGRADE_IDS) {
      expect(UPGRADES[id].name.length, id).toBeGreaterThan(0);
      expect(UPGRADES[id].detail.length, id).toBeGreaterThanOrEqual(5);
    }
  });

  it('所有升级正文不超过 60 字，手机端卡片能完整放下', () => {
    for (const id of UPGRADE_IDS) {
      const length = Array.from(UPGRADES[id].detail).length;
      expect(length, `${UPGRADES[id].name}（${length} 字）：${UPGRADES[id].detail}`).toBeLessThanOrEqual(60);
    }
  });

  it('每把武器仍保留足够组成三选一的专属数量', () => {
    // 候选池 = 本武器专属 + 通用升级：这里只锁专属的条数，通用条数按目录算。
    const general = UPGRADE_IDS.filter(id => !('weapon' in UPGRADES[id]) && UPGRADES[id].pending !== true).length;
    const exclusives = (weapon: 'rifle' | 'p90' | 'pistol' | 'revolver' | 'sniper') =>
      eligibleUpgrades(weapon).filter(id => 'weapon' in UPGRADES[id]).length;
    expect(general).toBeGreaterThan(0);
    expect(exclusives('rifle')).toBe(7);
    expect(exclusives('p90')).toBe(7);
    expect(exclusives('pistol')).toBe(7);
    expect(exclusives('revolver')).toBe(7);
    expect(exclusives('sniper')).toBe(7);
    // 每条专属都够组成三张不同的卡。
    for (const weapon of ['rifle', 'p90', 'pistol', 'revolver', 'sniper'] as const) {
      expect(eligibleUpgrades(weapon)).toHaveLength(exclusives(weapon) + general);
    }
  });
});

describe('卡面数值行', () => {
  it('P90 的持久战术只显示「持续」，不再多列一行「余效」', () => {
    const rows = upgradePreview('p90', freshLevels(), 'duration');
    expect(rows.map(row => row.label)).toEqual(['持续']);
    expect(rows[0].before).toBeCloseTo(5);
    expect(rows[0].after).toBeGreaterThan(rows[0].before);
    // 整张卡面上都不该再出现「余效」这个标签。
    for (const id of UPGRADE_IDS) {
      for (const weapon of ['rifle', 'sniper', 'revolver', 'pistol', 'p90'] as const) {
        expect(upgradePreview(weapon, freshLevels(), id).map(row => row.label)).not.toContain('余效');
      }
    }
  });
});
