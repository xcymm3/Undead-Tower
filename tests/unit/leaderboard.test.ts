import { describe, expect, it } from 'vitest';
import { formatDuration, LEADERBOARD_KEY, LeaderboardStore, MAX_ENTRIES, personalRecord, rankEntries } from '../../src/game/leaderboard';
import { freshLevels } from '../../src/game/upgrades';
import type { RunResult } from '../../src/game/config';

/** 一条有波次的结算：波数来自 rogue.completed，击杀来自整局累计。 */
const run = (id: string, waves: number, kills = 0): RunResult => ({
  id, difficulty: 'hard', duration: 60, kills, shots: 10, hits: 10, endedAt: '2026-09-04T00:00:00Z',
  rogue: {
    version: 2, weapon: 'pistol', seed: 1, completed: waves, failedWave: waves + 1,
    waveKills: 0, waveTotal: 10, clearTime: 0, levels: freshLevels(),
  },
});

const memoryStorage = (initial?: string) => {
  let data: string | null = initial ?? null;
  return {
    port: { getItem: () => data, setItem: (_key: string, value: string) => { data = value; } },
    raw: () => data,
  };
};

describe('本机波数榜', () => {
  it('个人纪录按波数比较：首次、突破、追平、追赶，且不含本次成绩', () => {
    const entries = [{ id: 'old', waves: 3, kills: 40 }];
    expect(personalRecord(run('now', 5), entries)).toEqual({ status: 'new', previous: 3, difference: 2 });
    expect(personalRecord(run('now', 3), entries).status).toBe('tied');
    expect(personalRecord(run('now', 2), entries)).toEqual({ status: 'chasing', previous: 3, difference: 1 });
    expect(personalRecord(run('now', 1), [])).toEqual({ status: 'first', previous: null, difference: 0 });
    // 本次成绩已经写进榜里也不会被当成「之前的最好成绩」。
    expect(personalRecord(run('now', 5), [...entries, { id: 'now', waves: 5, kills: 0 }]).previous).toBe(3);
  });

  it('排序只看波数与总击杀，同分按 id 稳定', () => {
    expect(rankEntries([
      { id: 'a', waves: 2, kills: 3 },
      { id: 'b', waves: 2, kills: 4 },
      { id: 'c', waves: 3, kills: 0 },
      { id: 'd', waves: 2, kills: 4 },
    ]).map(entry => entry.id)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('同一局重复结算只留最好的一次', () => {
    expect(rankEntries([
      { id: 'me', waves: 2, kills: 99 },
      { id: 'me', waves: 4, kills: 1 },
      { id: 'me', waves: 4, kills: 8 },
    ])).toEqual([{ id: 'me', waves: 4, kills: 8 }]);
  });

  it('存档里只写结算 ID、波数、总击杀和武器，没有任何升级信息', () => {
    const storage = memoryStorage();
    new LeaderboardStore(storage.port).record(run('run-1', 4, 128));
    const raw = storage.raw()!;
    expect(JSON.parse(raw)).toEqual({ version: 4, entries: [{ id: 'run-1', waves: 4, kills: 128, weapon: 'pistol' }] });
    // 升级等级、波表这些结算细节一律不落盘。
    expect(raw).not.toContain('levels');
    expect(raw).not.toContain('rogue');
    expect(raw).toContain('pistol');
  });

  it('旧版整份结算数组仍可读取：保留波数、击杀与武器，升级 id 一律不看，并就地压成新格式', () => {
    const legacy = [{
      ...run('legacy-1', 6, 210),
      // 旧成绩里的升级表：含已下线的专属、超过上限的等级、未登记的字段，都不该影响读取。
      rogue: { ...run('legacy-1', 6, 210).rogue!, levels: { ...freshLevels(), pistol_deterrence: 1, rifle_core: 9, ghost_upgrade: 2 } },
    }, run('legacy-2', 2, 33)];
    const storage = memoryStorage(JSON.stringify(legacy));
    const store = new LeaderboardStore(storage.port);
    expect(store.read()).toEqual([
      { id: 'legacy-1', waves: 6, kills: 210, weapon: 'pistol' },
      { id: 'legacy-2', waves: 2, kills: 33, weapon: 'pistol' },
    ]);
    // 第一次读到旧数组时就写回新格式：存档里不会再有 levels / rogue。
    expect(JSON.parse(storage.raw()!)).toEqual({ version: 4, entries: [
      { id: 'legacy-1', waves: 6, kills: 210, weapon: 'pistol' },
      { id: 'legacy-2', waves: 2, kills: 33, weapon: 'pistol' },
    ] });
    expect(storage.raw()).not.toContain('levels');
  });

  it('旧成绩里的坏行只跳过自己，不影响同一份存档的其它成绩', () => {
    const legacy = [run('ok', 3, 20), { id: 'no-waves', kills: 10 }, { ...run('bad-kills', 2, 0), kills: -1 }, { id: '' }];
    expect(new LeaderboardStore(memoryStorage(JSON.stringify(legacy)).port).read()).toEqual([{ id: 'ok', waves: 3, kills: 20, weapon: 'pistol' }]);
  });

  it('新榜写在自己的键里，不改动旧键上的数据', () => {
    const oldKey = 'undead-tower.leaderboard.armor-v2';
    const oldData = JSON.stringify([run('old', 9, 99)]);
    const data = new Map([[oldKey, oldData]]);
    const store = new LeaderboardStore({ getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } });
    expect(store.read()).toEqual([]);
    store.record(run('new', 3, 12));
    expect(data.get(oldKey)).toBe(oldData);
    expect(JSON.parse(data.get(LEADERBOARD_KEY)!)).toEqual({ version: 4, entries: [{ id: 'new', waves: 3, kills: 12, weapon: 'pistol' }] });
  });

  it('损坏 JSON 与不可写存储都不会破坏排行榜', () => {
    expect(new LeaderboardStore(memoryStorage('{broken').port).read()).toEqual([]);
    const store = new LeaderboardStore({ getItem: () => null, setItem: () => { throw new Error('blocked'); } });
    expect(store.record(run('run', 1))).toHaveLength(1);
    expect(store.persistent).toBe(false);
    expect(store.read()).toEqual([{ id: 'run', waves: 1, kills: 0, weapon: 'pistol' }]);
  });

  it('重新加载后读回同一份成绩，条数有上限', () => {
    const storage = memoryStorage();
    new LeaderboardStore(storage.port).record(run('run', 2));
    expect(new LeaderboardStore(storage.port).read()).toEqual([{ id: 'run', waves: 2, kills: 0, weapon: 'pistol' }]);
    const many = memoryStorage();
    const store = new LeaderboardStore(many.port);
    for (let i = 0; i < MAX_ENTRIES + 12; i++) store.record(run(`run-${i}`, i % 7));
    expect(new LeaderboardStore(many.port).read()).toHaveLength(MAX_ENTRIES);
  });

  it('同一条成绩重复写入不会变成两条', () => {
    const storage = memoryStorage();
    new LeaderboardStore(storage.port).record(run('run', 4));
    new LeaderboardStore(storage.port).record(run('run', 4));
    expect(JSON.parse(storage.raw()!).entries).toHaveLength(1);
  });

  it('没有波次的结算不会挤进波数榜', () => {
    expect(personalRecord({ id: 'practice', difficulty: 'hard', duration: 30, kills: 4, shots: 5, hits: 5, endedAt: '2026-09-04T00:00:00Z' }, [])).toEqual({ status: 'first', previous: null, difference: 0 });
  });

  it('秒表跨分钟显示正确，不将小数秒错误进位', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(59.99, true)).toBe('00:59.9');
    expect(formatDuration(61.23, true)).toBe('01:01.2');
    expect(formatDuration(3600)).toBe('60:00');
  });
});
