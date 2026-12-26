import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../../src/game/Game';
import { DEFAULT_WEAPON, WEAPONS } from '../../src/game/weapons';
import { ArmoryHeader } from '../../src/ui/ArmoryHeader';
import { DeploymentPanel } from '../../src/ui/SessionPanels';

describe('选枪主菜单', () => {
  it('保留五个功能入口，开局操作只留在武器面板', () => {
    const html = renderToStaticMarkup(createElement(ArmoryHeader, {
      onTalents: vi.fn(), onAchievements: vi.fn(), onLeaderboard: vi.fn(), onBestiary: vi.fn(), onSettings: vi.fn(),
    }));
    for (const label of ['天赋', '成就', '本机排行榜', '图鉴', '设置']) expect(html).toContain(label);
    expect(html.match(/<button /g)).toHaveLength(5);
  });

  it.each([[0, 1], [12, 3], [50, 5]])('累计 %i 波时可以选择 %i 把武器', (clearedWaves, unlocked) => {
    const html = renderToStaticMarkup(createElement(DeploymentPanel, {
      weapon: DEFAULT_WEAPON, mode: 'normal', clearedWaves, disabled: false,
      onStart: vi.fn(), onMode: vi.fn(), onWeapon: vi.fn(),
    }));
    expect(html.match(/aria-pressed=/g)).toHaveLength(WEAPONS.length);
    expect(html.match(/aria-disabled="false"/g) ?? []).toHaveLength(unlocked);
    expect(html).toContain('选择模式');
    expect(html).toContain('进入游戏');
    expect(html).not.toMatch(/序幕|重放|返回开始/);
  });

  it('重置进度后同一份快照中的武器索引和实际选枪都退回步枪', () => {
    const p90 = WEAPONS.findIndex(gun => gun.id === 'p90');
    const rifle = WEAPONS.findIndex(gun => gun.id === DEFAULT_WEAPON);
    const game = Object.assign(Object.create(Game.prototype), {
      phase: 'ready', selectedWeapon: 'p90', clearedWaves: 50, weapon: { select: vi.fn() },
      arsenal: { active: p90, requested: p90 }, publish: vi.fn(),
    });
    vi.stubGlobal('localStorage', { getItem: () => null });
    try {
      game.refreshProgress();
      expect(game.clearedWaves).toBe(0);
      expect(game.selectedWeapon).toBe(DEFAULT_WEAPON);
      expect(game.arsenal).toEqual({ active: rifle, requested: rifle });
      expect(game.weapon.select).toHaveBeenCalledWith(rifle);
      expect(game.publish).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
