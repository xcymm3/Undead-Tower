import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addTalentPoints, buyTalent, clearTalents, freshTalentLevels, nextTalentPrice,
  readTalents, readTalentPoints, talentEffects, TALENTS, writeTalents,
} from '../../src/game/talents';
import { freshLevels, isExclusive, setTalentModifiers, upgradeChoices } from '../../src/game/upgrades';
import { seededRandom } from '../../src/game/geometry';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
}

describe('天赋：定义、点数与购买', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    clearTalents();
  });

  it('五条天赋的等级上限与价格', () => {
    const byId = Object.fromEntries(TALENTS.map(item => [item.id, item]));
    expect(byId.health.maxLevel).toBe(5);
    expect(byId.health.prices).toEqual([20, 50, 100, 500, 1000]);
    expect(byId.damage.prices).toEqual([20, 50, 100, 500, 1000]);
    expect(byId.critical.maxLevel).toBe(3);
    expect(byId.critical.prices).toEqual([20, 50, 100]);
    expect(byId.luck.maxLevel).toBe(5);
    expect(byId.guarantee.maxLevel).toBe(1);
    expect(byId.guarantee.prices).toEqual([20]);
  });

  it('回复：5 级、价格同生命，每秒恢复 1 → 6 点', () => {
    const regen = TALENTS.find(item => item.id === 'regen')!;
    expect(regen.maxLevel).toBe(5);
    expect(regen.prices).toEqual([20, 50, 100, 500, 1000]);
    // 不点天赋时每秒 1 点，满级 6 点。
    expect(talentEffects(freshTalentLevels()).regenPerSecond).toBe(1);
    expect(talentEffects({ ...freshTalentLevels(), regen: 5 }).regenPerSecond).toBe(6);
    for (let level = 1; level <= 5; level++) {
      expect(talentEffects({ ...freshTalentLevels(), regen: level }).regenPerSecond).toBe(1 + level);
    }
  });

  it('回复只在战斗进行中生效：三选一与暂停时不回血', async () => {
    const fs = await import('node:fs');
    const game = fs.readFileSync('src/game/Game.ts', 'utf8');
    // updateRegen 的第一道守卫：不在 playing 阶段直接返回。
    expect(game).toContain("// 只在真的在打的时候恢复：三选一、暂停、倒计时、结算都不回血。");
    expect(game).toContain("if (this.phase !== 'playing') return;");
    // 回血速率只来自天赋（坚强不屈已删除）。
    expect(game).toContain('const perSecond = this.talents.regenPerSecond;');
  });

  it('点数按击杀 1:1 累加并落盘', () => {
    expect(readTalentPoints()).toBe(0);
    expect(addTalentPoints(120)).toBe(120);
    expect(addTalentPoints(30)).toBe(150);
    expect(readTalentPoints()).toBe(150);
  });

  it('买一级扣掉对应价格，点数不够或满级时拒绝', () => {
    addTalentPoints(20);
    const first = buyTalent('health', freshTalentLevels());
    expect(first?.levels.health).toBe(1);
    expect(first?.points).toBe(0);
    expect(readTalents().health).toBe(1);
    // 下一级要 50，只剩 0，买不动。
    expect(buyTalent('health', readTalents())).toBeNull();
    // 点数给够就能继续。
    addTalentPoints(50);
    expect(buyTalent('health', readTalents())?.levels.health).toBe(2);
    // 满级后价格为 null。
    writeTalents({ ...freshTalentLevels(), health: 5 });
    expect(nextTalentPrice('health', readTalents())).toBeNull();
    expect(buyTalent('health', readTalents())).toBeNull();
  });

  it('存档里的越界等级会被夹到合法范围', () => {
    localStorage.setItem('undead-tower.talents-v1', JSON.stringify({ health: 99, critical: -3, guarantee: 2 }));
    const levels = readTalents();
    expect(levels.health).toBe(5);
    expect(levels.critical).toBe(0);
    expect(levels.guarantee).toBe(1);
  });

  it('等级换算成实际加成', () => {
    const full = talentEffects({ health: 5, damage: 5, critical: 3, luck: 5, guarantee: 1 });
    expect(full.maxHealthBonus).toBe(100);           // 100 → 200 血
    expect(full.damageScale).toBeCloseTo(1.25);      // +25%
    expect(full.criticalBonus).toBeCloseTo(.15);     // 5% → 20%
    expect(full.luckScale).toBeCloseTo(2);           // 专属权重 ×2
    expect(full.exclusiveGuarantee).toBe(true);
    // 保底文案保持「每五波必出一次」，与天赋页一致。
    expect(TALENTS.find(item => item.id === 'guarantee')?.effect).toBe('每五波必出一次专属升级');
    const none = talentEffects(freshTalentLevels());
    expect(none.maxHealthBonus).toBe(0);
    expect(none.damageScale).toBe(1);
    expect(none.criticalBonus).toBe(0);
    expect(none.luckScale).toBe(1);
    expect(none.exclusiveGuarantee).toBe(false);
  });
});

describe('天赋对抽卡的实际影响', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });

  /** 跑一批种子，统计三选一里至少出现一张专属的比例。 */
  const exclusiveRate = (wave: number, rounds = 800) => {
    let hits = 0;
    for (let seed = 0; seed < rounds; seed++) {
      const choices = upgradeChoices(freshLevels(), seededRandom(seed * 7 + 1), 'rifle', wave);
      if (choices.some(id => isExclusive(id))) hits++;
    }
    return hits / rounds;
  };

  it('幸运越高，专属出现得越多', () => {
    setTalentModifiers({ luckScale: 1, exclusiveGuarantee: false });
    const base = exclusiveRate(7);
    setTalentModifiers({ luckScale: 2 });
    const lucky = exclusiveRate(7);
    expect(lucky).toBeGreaterThan(base + 0.05);
    setTalentModifiers({ luckScale: 1, exclusiveGuarantee: false });
  });

  it('保底天赋把第 5/10/15 波变成必出专属', () => {
    setTalentModifiers({ luckScale: 1, exclusiveGuarantee: true });
    expect(exclusiveRate(5)).toBe(1);
    expect(exclusiveRate(10)).toBe(1);
    expect(exclusiveRate(15)).toBe(1);
    // 非 5 的倍数不保底。
    expect(exclusiveRate(7)).toBeLessThan(1);
    setTalentModifiers({ exclusiveGuarantee: false });
  });

  it('没有保底天赋时第 5 波也只是一次普通抽取', () => {
    setTalentModifiers({ luckScale: 1, exclusiveGuarantee: false });
    expect(exclusiveRate(5)).toBeLessThan(1);
  });
});
