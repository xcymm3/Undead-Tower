import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { stormScale } from '../../src/game/combat';
import { CHILL_SLOW_PER_LEVEL, DEEPFREEZE_PERCENT, SPREAD_SLOW_TARGETS, UPGRADES, freshLevels, skillName, skillStats } from '../../src/game/upgrades';

describe('P90 本轮改动', () => {
  it('狂风骤雨：每层 +5%，封顶 +2000%', () => {
    expect(stormScale(1, 0)).toBe(1);
    expect(stormScale(1, 10)).toBeCloseTo(1.5);
    // 2000% = +20 倍加成 → 倍率 ×21，再堆层也不涨。
    // 需要 400 层才吃满 +2000%（每层 +5%）
    expect(stormScale(1, 399)).toBeCloseTo(20.95);
    expect(stormScale(1, 400)).toBeCloseTo(21);
    expect(stormScale(1, 5000)).toBeCloseTo(21);
  });

  it('寒冷刺骨：减速强度每级 +20%', () => {
    expect(CHILL_SLOW_PER_LEVEL).toBe(0.2);
    const base = skillStats('p90', freshLevels()).slowFraction;
    const one = skillStats('p90', { ...freshLevels(), p90_chill: 1 }).slowFraction;
    expect(one).toBeCloseTo(base * 1.2);
    // 仍然受 90% 上限约束
    expect(skillStats('p90', { ...freshLevels(), p90_chill: 99 }).slowFraction).toBeCloseTo(0.9);
    expect(UPGRADES.p90_chill.name).toBe('寒冷刺骨');
  });

  it('冰雪蔓延：减速 5 个未被控住的敌人', () => {
    expect(SPREAD_SLOW_TARGETS).toBe(5);
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('this.slowNearest(end.x, end.z, SPREAD_SLOW_TARGETS)');
    // 跳过已减速 / 已冰冻的目标
    expect(game).toContain('(item.slowRemaining ?? 0) <= 0 && (item.frozenRemaining ?? 0) <= 0');
  });

  it('冰冻三尺：新冻结时对全体冰冻目标造成 5%/级最大生命伤害，前置极寒领域', () => {
    expect(DEEPFREEZE_PERCENT).toBe(0.05);
    expect(UPGRADES.p90_deepfreeze.requires).toContain('p90_frostfield');
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('this.encounter.hit(zombie.id, false, zombie.maxHealth * share)');
    expect(game).toContain('if (!wasFrozen) this.deepfreezeBurst();');
  });

  it('极寒领域：技能期间命中即冻结，舞王改为减速', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('this.applyFreeze(targetHit.id, this.skill.remaining)');
    // 舞王不会被冻住，但会吃到一次减速（不再完全没反应）。
    expect(game).toContain('if (target.boss) {');
    expect(game).toContain('this.encounter.slow(id, stats.slowFraction, Math.max(seconds, stats.slowDuration));');
    expect(UPGRADES.p90_frostfield.detail).toContain('技能结束后才能恢复行动');
    // 极寒领域顶替了原来的全场减速。
    expect(game).toContain("if (this.selectedWeapon === 'p90' && !(this.levels.p90_frostfield > 0)) {");
  });

  it('冰雪之怒：减速或冰冻都吃 +200%/级', () => {
    expect(UPGRADES.p90_wrath.detail).toContain('冰冻');
    const combat = readFileSync('src/game/combat.ts', 'utf8');
    expect(combat).toContain('const chilled = slowed || (target?.frozenRemaining ?? 0) > 0;');
    expect(combat).toContain('chilled && wrath ? 1 + 2 * wrath : 1');
  });
});

describe('极寒领域：技能名跟着换', () => {
  it('拿到极寒领域后 HUD 显示「极寒领域」，否则还是「霜冻弹幕」', () => {
    expect(skillName('p90', freshLevels())).toBe('霜冻弹幕');
    expect(skillName('p90', { ...freshLevels(), p90_frostfield: 1 } as never)).toBe('极寒领域');
    // 别的枪不受影响。
    expect(skillName('rifle', { ...freshLevels(), p90_frostfield: 1 } as never)).toBe('弹药超载');
  });
});
