import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lightningScale } from '../../src/game/combat';
import { freshLevels, skillName, UPGRADES } from '../../src/game/upgrades';
import { LIGHTNING_DAMAGE_FLAT, LIGHTNING_DAMAGE_PERCENT, THUNDER_DAMAGE_PERCENT, THUNDER_DURATION_SCALE } from '../../src/game/config';

describe('落雷：百分比伤害与双重闪电', () => {
  it('惩戒降临 5% 最大生命；雷霆领域 20% + 500 固定伤害且技能持续减半', () => {
    expect(LIGHTNING_DAMAGE_PERCENT).toBe(0.05);
    expect(THUNDER_DAMAGE_PERCENT).toBe(0.2);
    expect(LIGHTNING_DAMAGE_FLAT).toBe(500);
    expect(THUNDER_DURATION_SCALE).toBe(0.5);
  });

  it('双重闪电让落雷伤害翻倍', () => {
    expect(lightningScale(freshLevels())).toBe(1);
    expect(lightningScale({ ...freshLevels(), rifle_double: 3 })).toBe(2);
  });

  it('卡面：金色 / 紫色闪电与翻倍描述', () => {
    expect(UPGRADES.rifle_rhythm.detail).toContain('暴击时降下金色闪电');
    expect(UPGRADES.rifle_rhythm.detail).toContain('打身体也算');
    expect(UPGRADES.rifle_rhythm.detail).toContain('金色闪电');
    expect(UPGRADES.rifle_rhythm.detail).toContain('5%');
    expect(UPGRADES.rifle_thunder.detail).toContain('紫色闪电');
    expect(UPGRADES.rifle_thunder.detail).toContain('500 点固定伤害');
    expect(UPGRADES.rifle_thunder.detail).toContain('20%');
    expect(UPGRADES.rifle_thunder.detail).toContain('效果改为期间每秒降下5 道');
    expect(UPGRADES.rifle_double.detail).toContain('落雷伤害翻倍');
    expect(UPGRADES.rifle_double.detail).toContain('30/60/90%');
  });

  it('三处落雷都用 lightningScale 与各自的百分比', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    // 雷霆领域的主落雷与它的再劈一道都是「固定 + 百分比」。
    expect(game.match(/hitWithPercent\(target\.id, LIGHTNING_DAMAGE_FLAT \* scale, THUNDER_DAMAGE_PERCENT \* scale\)/g)?.length).toBe(2);
    // 惩戒降临的「再劈一道」同样带固定伤害。
    expect(game).toContain('hitWithPercent(targetHit.id, LIGHTNING_DAMAGE_FLAT * extraScale, LIGHTNING_DAMAGE_PERCENT * extraScale)');
  });
});

describe('雷霆领域的 HUD 名称', () => {
  it('拿到雷霆领域后技能名改为雷霆领域，普通步枪仍是弹药超载', () => {
    expect(skillName('rifle', freshLevels())).toBe('弹药超载');
    expect(skillName('rifle', { ...freshLevels(), rifle_thunder: 1 })).toBe('雷霆领域');
  });
});

describe('穿心射击的增伤链', () => {
  it('超载形态与激光穿透共用同一条通用增伤', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('laserShare(this.levels, this.laserMarksman) * (1 + this.genericBonus())');
    expect(game).toContain('laserBonusScale(this.levels,');
    expect(UPGRADES.sniper_marksman.detail).toContain('红色超载');
  });
});
