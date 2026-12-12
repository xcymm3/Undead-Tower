import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isExclusive, isPendingUpgrade, UPGRADE_IDS, UPGRADES, eligibleUpgrades } from '../../src/game/upgrades';
import { WEAPONS } from '../../src/game/weapons';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/**
 * 图鉴曾经只列「当前这把枪的专属 + 通用」：一直用步枪的玩家永远看不到左轮、狙击的条目，
 * 图鉴看起来像是只有步枪升级。这里钉住两件事：图鉴用全量名单，抽卡仍然只用本枪的池子。
 */
describe('升级图鉴的范围', () => {
  const dex = read('src/ui/UpgradeDex.tsx');

  it('图鉴列全部升级，不再按当前武器过滤', () => {
    expect(dex).not.toContain('eligibleUpgrades');
    expect(dex).toContain('UPGRADE_IDS.filter(id => !isPendingUpgrade(id))');
  });

  it('五把枪都有专属条目，且都在全量名单里', () => {
    for (const gun of WEAPONS) {
      const owned = UPGRADE_IDS.filter(id => UPGRADES[id].weapon === gun.id && !isPendingUpgrade(id));
      expect(owned.length, `${gun.label} 没有任何专属升级`).toBeGreaterThan(0);
    }
  });

  it('按武器分组并显示分组标题，滚动时知道在看哪把枪', () => {
    expect(dex).toContain('upgrade-dex-group');
    expect(dex).toContain("{ key: 'general', label: '通用'");
  });

  it('三选一抽取仍然只用本枪的池子', () => {
    // 图鉴变宽不能顺手把抽取池也放宽：别的枪的专属出现在卡池里就是 bug。
    expect(eligibleUpgrades('rifle')).not.toContain('revolver_reaper');
    expect(eligibleUpgrades('revolver')).not.toContain('rifle_thunder');
    const exclusive = UPGRADE_IDS.filter(id => isExclusive(id) && !isPendingUpgrade(id));
    expect(exclusive.length).toBeGreaterThan(WEAPONS.length);
  });
});
