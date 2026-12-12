import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Encounter, REGEN_HURT_DELAY } from '../../src/game/encounter';

describe('受伤打断回血', () => {
  it('挨打后 5 秒内不回血，计时到 0 才恢复', () => {
    expect(REGEN_HURT_DELAY).toBe(5);
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.damagePlayer(10);
    expect(encounter.hurtHold).toBe(5);
    encounter.update(1, () => null);
    expect(encounter.hurtHold).toBeCloseTo(4, 3);
    encounter.update(3, () => null);
    expect(encounter.hurtHold).toBeCloseTo(1, 3);
    encounter.update(1, () => null);
    expect(encounter.hurtHold).toBe(0);
    // 再挨一下重新计时
    encounter.damagePlayer(5);
    expect(encounter.hurtHold).toBe(5);
  });

  it('回血逻辑读取这个计时：受伤期间不攒余量也不回血', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('if (this.encounter.hurtHold > 0) { this.regenCarry = 0; return; }');
  });

  it('开局重置不会带着上一局的受伤计时', () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.damagePlayer(30);
    encounter.reset('survival', 'hard');
    expect(encounter.hurtHold).toBe(0);
  });
});
