import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addTalentPoints, buyTalent, clearTalents, freshTalentLevels, readTalentPoints,
  readTalents, resetTalents, spentTalentPoints, talentEffects, writeTalents,
  type TalentLevels,
} from '../../src/game/talents';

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

const LEVELS_KEY = 'undead-tower.talents-v1';
const POINTS_KEY = 'undead-tower.talent-points-v1';

describe('天赋重置：清空等级并返还点数', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    clearTalents();
  });

  it('按真实购买链路扣点后，重置把已花点数原样退回', () => {
    addTalentPoints(1000);
    let levels = readTalents();
    for (const id of ['health', 'health', 'critical', 'guarantee'] as const) {
      levels = buyTalent(id, levels)!.levels;
    }
    // 生命两级 20 + 50，暴击 20，保底 20，合计 110。
    expect(spentTalentPoints(levels)).toBe(110);
    expect(readTalentPoints()).toBe(890);
    expect(levels.health).toBe(2);
    expect(levels.critical).toBe(1);
    expect(levels.guarantee).toBe(1);

    const result = resetTalents();
    expect(result.refunded).toBe(110);
    expect(result.points).toBe(1000);
    expect(result.levels).toEqual(freshTalentLevels());
    expect(readTalents()).toEqual(freshTalentLevels());
    expect(readTalentPoints()).toBe(1000);
    expect(spentTalentPoints(readTalents())).toBe(0);
  });

  it('七条天赋的加成全部回到没有天赋的基准值', () => {
    addTalentPoints(20000);
    const full: TalentLevels = { health: 5, regen: 5, damage: 5, critical: 3, luck: 5, reroll: 5, guarantee: 1 };
    writeTalents(full);
    expect(talentEffects(readTalents()).damageScale).toBeGreaterThan(1);

    const { levels } = resetTalents();
    expect(talentEffects(levels)).toEqual(talentEffects(freshTalentLevels()));
    expect(talentEffects(readTalents()).exclusiveGuarantee).toBe(false);
    expect(localStorage.getItem(LEVELS_KEY)).toBe(JSON.stringify(freshTalentLevels()));
  });

  it('重复点击重置不会重复返还点数，重置后还能重新购买', () => {
    addTalentPoints(300);
    expect(buyTalent('health', readTalents())?.points).toBe(280);
    expect(resetTalents().points).toBe(300);

    const again = resetTalents();
    expect(again.refunded).toBe(0);
    expect(again.points).toBe(300);
    expect(readTalentPoints()).toBe(300);

    const rebought = buyTalent('damage', readTalents());
    expect(rebought?.levels.damage).toBe(1);
    expect(rebought?.points).toBe(280);
  });

  it('存档里的越界等级不会凭空多返点数', () => {
    addTalentPoints(7);
    localStorage.setItem(LEVELS_KEY, JSON.stringify({ health: 99, critical: -3, guarantee: 2, luck: '3' }));
    const levels = readTalents();
    expect(levels.health).toBe(5);
    expect(levels.critical).toBe(0);
    expect(levels.guarantee).toBe(1);
    expect(levels.luck).toBe(3);
    // 生命满级 1670 + 保底 20 + 幸运三级 170 = 1860。
    const expected = 20 + 50 + 100 + 500 + 1000 + 20 + 20 + 50 + 100;
    expect(spentTalentPoints(levels)).toBe(expected);
    expect(resetTalents()).toMatchObject({ points: 7 + expected, refunded: expected });
    expect(readTalents()).toEqual(freshTalentLevels());
  });

  it('只动天赋两个键，localStorage 不可用时也不抛错', () => {
    addTalentPoints(100);
    buyTalent('luck', readTalents());
    localStorage.setItem('unrelated-key', 'keep-me');
    expect(resetTalents().points).toBe(100);
    expect(localStorage.getItem('unrelated-key')).toBe('keep-me');
    expect(localStorage.getItem(POINTS_KEY)).toBe('100');

    vi.stubGlobal('localStorage', undefined);
    expect(() => resetTalents()).not.toThrow();
    expect(resetTalents()).toMatchObject({ refunded: 0, points: 0 });
  });

  it('界面按钮接到重置链路并同步游戏内加成（接线检查）', async () => {
    const fs = await import('node:fs');
    const app = fs.readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('onClick={resetTalentHandler}');
    expect(app).toContain('const next = resetTalents();');
    expect(app).toContain('setTalentLevels(next.levels);');
    expect(app).toContain('setTalentPoints(next.points);');
    expect(app).toContain('game.current?.refreshTalentsFromStore();');
    expect(app).toContain('disabled={refundable === 0}');
  });
});
