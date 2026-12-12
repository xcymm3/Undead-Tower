import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addClearedWaves, clearWeaponProgress, readClearedWaves, readRunsPlayed, recordRunStart, RUNS_PLAYED_KEY,
  sortedWeaponIds, unlockHint, WEAPON_UNLOCK_WAVES, WAVES_CLEARED_KEY, weaponUnlocked,
} from '../../src/game/progression';
import { WEAPON_IDS } from '../../src/game/weapons';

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

describe('枪械解锁进度', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });

  it('门槛是 5 / 10 / 20 / 50 波，步枪没有门槛', () => {
    expect(WEAPON_UNLOCK_WAVES).toEqual({ rifle: 0, sniper: 5, revolver: 10, pistol: 20, p90: 50 });
    expect(weaponUnlocked('rifle', 0)).toBe(true);
    expect(weaponUnlocked('sniper', 4)).toBe(false);
    expect(weaponUnlocked('sniper', 5)).toBe(true);
    expect(weaponUnlocked('revolver', 9)).toBe(false);
    expect(weaponUnlocked('revolver', 10)).toBe(true);
    expect(weaponUnlocked('pistol', 19)).toBe(false);
    expect(weaponUnlocked('pistol', 20)).toBe(true);
    expect(weaponUnlocked('p90', 49)).toBe(false);
    expect(weaponUnlocked('p90', 50)).toBe(true);
  });

  it('累计波数跨局累加并落盘，清进度后回到 0', () => {
    expect(readClearedWaves()).toBe(0);
    expect(addClearedWaves(1, 0)).toBe(1);
    expect(addClearedWaves(4, 1)).toBe(5);
    expect(readClearedWaves()).toBe(5);
    clearWeaponProgress();
    expect(readClearedWaves()).toBe(0);
  });

  it('存档损坏或不可写时不影响本局进度', () => {
    localStorage.setItem(WAVES_CLEARED_KEY, 'not-a-number');
    expect(readClearedWaves()).toBe(0);
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('quota'); },
      removeItem: () => undefined, clear: () => undefined, key: () => null, length: 0,
    });
    expect(addClearedWaves(3, 2)).toBe(5);
    expect(readClearedWaves()).toBe(0);
  });

  it('已开局数逐个累加，旧版「玩过一局」标记按 1 局迁移', () => {
    expect(readRunsPlayed()).toBe(0);
    expect(recordRunStart(0)).toBe(1);
    expect(readRunsPlayed()).toBe(1);
    expect(recordRunStart(1)).toBe(2);
    expect(readRunsPlayed()).toBe(2);

    // 旧存档：只有 undead-tower.played-once=true。
    vi.stubGlobal('localStorage', memoryStorage());
    localStorage.setItem('undead-tower.played-once', 'true');
    expect(readRunsPlayed()).toBe(1);
    expect(recordRunStart()).toBe(2);
    expect(localStorage.getItem(RUNS_PLAYED_KEY)).toBe('2');
  });

  it('局数存档损坏或不可写时不影响本局', () => {
    localStorage.setItem(RUNS_PLAYED_KEY, 'abc');
    expect(readRunsPlayed()).toBe(0);
    vi.stubGlobal('localStorage', {
      getItem: () => null, setItem: () => { throw new Error('quota'); },
      removeItem: () => undefined, clear: () => undefined, key: () => null, length: 0,
    });
    expect(recordRunStart(1)).toBe(2);
    expect(readRunsPlayed()).toBe(0);
  });

  it('列表按解锁状态排序：已解锁的保持原顺序，锁着的排在后面', () => {
    expect(sortedWeaponIds(0)).toEqual(['rifle', 'sniper', 'revolver', 'pistol', 'p90']);
    expect(sortedWeaponIds(5)).toEqual(['rifle', 'sniper', 'revolver', 'pistol', 'p90']);
    // 门槛按顺序排好了，所以 10 波时前 3 把已解锁；这里仍按 WEAPON_IDS 顺序稳定输出。
    expect(sortedWeaponIds(10)).toEqual(WEAPON_IDS.filter(id => weaponUnlocked(id, 10))
      .concat(WEAPON_IDS.filter(id => !weaponUnlocked(id, 10))));
    expect(sortedWeaponIds(50).every(id => weaponUnlocked(id, 50))).toBe(true);
  });

  it('锁定提示写出门槛与还差几波，解锁后为空', () => {
    expect(unlockHint('sniper', 0)).toBe('累计通过 5 波解锁 · 还差 5 波');
    expect(unlockHint('p90', 47)).toBe('累计通过 50 波解锁 · 还差 3 波');
    expect(unlockHint('p90', 50)).toBe('');
    expect(unlockHint('rifle', 0)).toBe('');
  });
});
