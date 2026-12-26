import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ActiveSkill } from '../../src/game/skills';
import {
  formatMetricValue, freshLevels, skillStats, upgradePreview, UPGRADES, weaponStats,
  type RogueSnapshot, type UpgradeId,
} from '../../src/game/rogue';
import { UpgradePanel } from '../../src/ui/UpgradePanel';

function panel(choices: UpgradeId[], rerolls = 0) {
  const levels = { ...freshLevels(), rifle_double: 1 };
  const state: RogueSnapshot = {
    weapon: 'rifle', levels, wave: 6, completed: 6, total: 12, remaining: 0, countdown: 0,
    stats: weaponStats('rifle', levels), skillStats: skillStats('rifle', levels), skill: new ActiveSkill().snapshot(),
    choices, rerolls, qualities: { damage: 'epic', rate: 'rare' },
  };
  return renderToStaticMarkup(createElement(UpgradePanel, { state, onConfirm() {}, onReroll() {} }));
}

describe('漫画升级面板', () => {
  it('展示品质、专属升级和下一等级，选择前不能进入下一波', () => {
    const html = panel(['damage', 'rifle_double', 'rifle_thunder'], 2);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(3);
    expect(html).toContain('第 6 波完成');
    expect(html).toContain('史诗');
    expect(html).toContain('专属 · 传奇');
    expect(html).toContain('专属 · 神话');
    expect(html).toContain('2 / 3 级');
    expect(html).toContain('剩余 2 次');
    expect(html).toMatch(/aria-label="应用升级，开始第 7 波"[^>]*disabled/);
    expect(html).toContain('aria-label="本局构筑"');
    for (const id of ['damage', 'rifle_double', 'rifle_thunder'] as const) {
      expect(html).toContain(`data-upgrade-icon="${id}"`);
      expect(html).toContain(UPGRADES[id].detail);
    }
    const text = html.replace(/<[^>]*>/g, '');
    const [damage] = upgradePreview('rifle', freshLevels(), 'damage', 'epic');
    expect(text).toContain(`${damage.label}${formatMetricValue(damage.before, damage.digits)} → ${formatMetricValue(damage.after, damage.digits)}`);
  });

  it.each([['rate'], ['rate', 'damage']] as UpgradeId[][])('剩余卡片不足三张也可以正常显示（%s）', (...ids) => {
    const html = panel(ids);
    expect(html.match(/aria-pressed=/g)).toHaveLength(ids.length);
    expect(html).toContain('稀有');
    expect(html).toMatch(/data-testid="reroll-button"[^>]*disabled/);
  });

  it('升级已满时省略刷新和选项，可直接进入下一波', () => {
    const html = panel([]);
    expect(html.replace(/<[^>]*>/g, '')).toContain('升级已满');
    expect(html).not.toContain('reroll-button');
    expect(html).not.toContain('aria-pressed=');
    expect(html).toContain('aria-label="开始第 7 波"');
    expect(html).not.toMatch(/<button[^>]*disabled/);
  });
});
