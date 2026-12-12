import { describe, expect, it } from 'vitest';
import { damageLabel, damagePose, damageTier } from '../../src/game/damageNumbers';

describe('伤害数字：档位、数值与上浮姿态', () => {
  it('不暴击是普通档，暴击是黄档，吃到超载的那一发才是红档', () => {
    expect(damageTier(false, false)).toBe('normal');
    expect(damageTier(false, true)).toBe('normal');
    expect(damageTier(true, false)).toBe('critical');
    expect(damageTier(true, true)).toBe('overcharge');
  });

  it('显示实际扣到的伤害：四舍五入、至少 1，非法值不出 NaN', () => {
    expect(damageLabel(180)).toBe('180');
    expect(damageLabel(179.6)).toBe('180');
    expect(damageLabel(0.2)).toBe('1');
    expect(damageLabel(0)).toBe('1');
    expect(damageLabel(Number.NaN)).toBe('0');
    expect(damageLabel(Number.POSITIVE_INFINITY)).toBe('0');
  });

  it('先跳一下再向上飘，最后淡出到 0', () => {
    const life = 0.72;
    const start = damagePose(0, life);
    const pop = damagePose(0.08, life);
    const end = damagePose(life, life);
    expect(start.rise).toBe(0);
    expect(pop.scale).toBeGreaterThan(1.25);
    expect(start.opacity).toBe(1);
    expect(end.rise).toBeCloseTo(54, 5);
    expect(end.opacity).toBe(0);
  });

  it('上浮距离随时间单调增加，不会回落', () => {
    const life = 0.72;
    let previous = -1;
    for (let age = 0; age <= life; age += 0.04) {
      const { rise } = damagePose(age, life);
      expect(rise).toBeGreaterThanOrEqual(previous);
      previous = rise;
    }
  });

  it('越界的 age 被夹在两端，不会出现负上浮或反向淡入', () => {
    expect(damagePose(-1, 0.6)).toEqual({ rise: 0, scale: 1, opacity: 1 });
    expect(damagePose(99, 0.6).opacity).toBe(0);
    expect(damagePose(0.3, 0).rise).toBeCloseTo(54, 5);
  });
});
