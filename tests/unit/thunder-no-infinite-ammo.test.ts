import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { freshLevels, skillStats } from '../../src/game/upgrades';
import { THUNDER_DURATION_SCALE } from '../../src/game/config';

describe('雷霆领域：技能持续减半、不再无限子弹', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');

  it('技能持续减半，且持久战术先加长再减半', () => {
    const plain = skillStats('rifle', freshLevels()).duration;
    const thunder = skillStats('rifle', { ...freshLevels(), rifle_thunder: 1 } as never).duration;
    expect(thunder).toBeCloseTo(plain * THUNDER_DURATION_SCALE);
    const stacked = skillStats('rifle', { ...freshLevels(), rifle_thunder: 1, duration: 1 } as never).duration;
    expect(stacked).toBeCloseTo(plain * 1.25 * THUNDER_DURATION_SCALE);
  });

  it('开火与自动换弹都不再把雷霆领域当成无限子弹', () => {
    // 真正的「不扣弹」开关是 arsenal.fire 的 infiniteAmmo 参数。
    expect(game).toContain('this.arsenal.fire(active && weaponId === \'rifle\' && levels.rifle_thunder <= 0, ammoCost, intervalScale)');
    expect(game).toContain('this.arsenal.update(delta, this.selectedWeapon === \'rifle\' && this.skill.active && this.levels.rifle_thunder <= 0)');
    // HUD 字段也要同步，否则界面上会显示「无限弹药」。
    expect(game).toContain("infiniteAmmo: this.skill.active && this.selectedWeapon === 'rifle' && this.levels.rifle_thunder <= 0");
  });
});
