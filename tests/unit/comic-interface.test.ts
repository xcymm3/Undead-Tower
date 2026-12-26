import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ZOMBIE_KINDS, ZOMBIE_TYPES } from '../../src/game/config';
import { WEAPON_UNLOCK_WAVES } from '../../src/game/progression';
import { ENEMY_INTEL, SKILLS } from '../../src/game/rogue';
import { WEAPONS } from '../../src/game/weapons';
import { BossBar, DeploymentPanel } from '../../src/ui/SessionPanels';
import { HealthPanel } from '../../src/ui/HealthPanel';
import { WaveBanner } from '../../src/ui/WaveBanner';

describe('战前部署', () => {
  it.each(WEAPONS)('$label 的主图、数据、技能和已解锁数量与当前进度一致', gun => {
    const clearedWaves = WEAPON_UNLOCK_WAVES[gun.id];
    const html = renderToStaticMarkup(createElement(DeploymentPanel, {
      clearedWaves, weapon: gun.id, mode: 'normal', disabled: false,
      onWeapon() {}, onMode() {}, onStart() {},
    }));
    const locked = WEAPONS.filter(item => WEAPON_UNLOCK_WAVES[item.id] > clearedWaves);
    expect(html.match(/aria-disabled="true"/g) ?? []).toHaveLength(locked.length);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain(`aria-label="选择${gun.label}" aria-pressed="true"`);
    expect(html).toContain(`src="./armory/${gun.id}.webp" width="1000" height="500" alt="${gun.label}立绘"`);
    expect(html).toContain(`基础伤害</dt><dd>${gun.damage}`);
    expect(html).toContain(`弹容量</dt><dd>${gun.capacity}`);
    expect(html).toContain(`换弹时间</dt><dd>${gun.reloadDuration}`);
    expect(html).toContain(SKILLS[gun.id].detail);
    expect(html.match(/role="radio"/g)).toHaveLength(2);
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
  });

  it('武器未就绪时禁用进入按钮，触屏说明与所选模式一致', () => {
    const html = renderToStaticMarkup(createElement(DeploymentPanel, {
      weapon: 'rifle', mode: 'hardcore', mobile: true, tapToShoot: true, disabled: true,
      onWeapon() {}, onMode() {}, onStart() {},
    }));
    expect(html).toContain('点按目标射击');
    expect(html).toMatch(/armory-start"[^>]*aria-busy="true"[^>]*disabled/);
    expect(html).toMatch(/aria-checked="true"[^>]*>[^]*硬核模式/);
  });
});

describe('战斗信息', () => {
  it('强化生命后仍按上限显示血条，低血量时提示危险', () => {
    const html = renderToStaticMarkup(createElement(HealthPanel, { health: 30, maxHealth: 150 }));
    expect(html).toContain('health-panel is-low');
    expect(html).toContain('aria-valuemax="150" aria-valuenow="30"');
    expect(html).toContain('width:20%');
  });

  it('首次出场时显示对应机型立绘与波次提示', () => {
    for (const kind of ZOMBIE_KINDS) {
      const intel = ENEMY_INTEL[kind];
      if (!intel) continue;
      const html = renderToStaticMarkup(createElement(WaveBanner, {
        phase: 'countdown', wave: intel.wave, countdown: 2,
      }));
      expect(html).toContain(`./robots/${kind}.png`);
      expect(html).toContain(intel.tip);
    }
  });

  it('首领立绘、召唤与无敌状态分开显示', () => {
    const html = renderToStaticMarkup(createElement(WaveBanner, {
      phase: 'countdown', wave: 20, countdown: 3,
    }));
    expect(html).toContain('./robots/dancer.png');
    expect(html).toContain(ZOMBIE_TYPES.dancer.label);
    for (const invulnerable of [true, false]) {
      const bar = renderToStaticMarkup(createElement(BossBar, {
        boss: { dancing: true, invulnerable, ratio: .5 },
      }));
      expect(bar).toContain('aria-valuenow="50"');
      expect(bar).toContain(invulnerable ? '无敌' : '召唤中');
    }
  });
});
