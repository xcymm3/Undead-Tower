import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACHIEVEMENTS, achievementsForUpload, addLifetimeKills, addLifetimeStats, clearAchievements, killMilestones, readAchievements,
  achievementProgress, freshLifetimeStats, readLifetimeKills, readLifetimeStats, restoreAchievementProgress, runAchievements,
  snapshotAchievementProgress, unlockAchievement, type AchievementId,
} from '../../src/game/achievements';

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

const ALL_IDS: AchievementId[] = [
  'shenzhen-hero', 'mythic', 'kills-100', 'kills-1000', 'kills-5000',
  'leaderboard', 'weapon-master', 'hardcore', 'pure-aim',
  'lightning-king', 'laser-lover', 'reaper-self', 'blast-king', 'ice-throne', 'hello-goodbye',
];

describe('成就系统', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });

  it('十五条成就：名称、条件、颜色与稀有度齐全', () => {
    expect(ACHIEVEMENTS).toHaveLength(15);
    for (const item of ACHIEVEMENTS) {
      expect(item.condition.length).toBeGreaterThan(6);
      // 条件里不能出现成就名，否则同一行会重复两遍名字。
      expect(item.condition).not.toContain(item.name);
      expect(item.accent).toMatch(/^#[0-9a-f]{6}$/i);
      expect(['normal', 'rare']).toContain(item.rarity);
    }
    // 十五条颜色互不相同，列表里才能一眼分辨。
    expect(new Set(ACHIEVEMENTS.map(item => item.accent)).size).toBe(15);
    expect(ACHIEVEMENTS.map(item => item.id)).toEqual(ALL_IDS);
  });

  it('稀有成就正好是指定的五条', () => {
    expect(ACHIEVEMENTS.filter(item => item.rarity === 'rare').map(item => item.id)).toEqual([
      'kills-5000', 'weapon-master', 'hardcore', 'pure-aim', 'hello-goodbye',
    ]);
  });

  it('解锁幂等、按固定顺序保存，重复解锁返回 false', () => {
    expect(readAchievements()).toEqual([]);
    expect(unlockAchievement('kills-100')).toBe(true);
    expect(unlockAchievement('kills-100')).toBe(false);
    expect(unlockAchievement('mythic')).toBe(true);
    expect(readAchievements()).toEqual(['mythic', 'kills-100']);
    expect(JSON.parse(localStorage.getItem('undead-tower.achievements-v1')!)).toEqual(['mythic', 'kills-100']);
  });

  it('存档损坏或不可写时不影响本次会话', () => {
    localStorage.setItem('undead-tower.achievements-v1', '{oops');
    expect(readAchievements()).toEqual([]);
    vi.stubGlobal('localStorage', {
      getItem: () => null, setItem: () => { throw new Error('quota'); },
      removeItem: () => undefined, clear: () => undefined, key: () => null, length: 0,
    });
    expect(unlockAchievement('pure-aim')).toBe(true);
  });

  it('累计击杀跨档解锁，清空成就会连计数一起清', () => {
    expect(readLifetimeKills()).toBe(0);
    expect(addLifetimeKills(60, 0)).toBe(60);
    expect(addLifetimeKills(45, 60)).toBe(105);
    expect(readLifetimeKills()).toBe(105);
    expect(killMilestones(105)).toEqual(['kills-100']);
    expect(killMilestones(1000)).toEqual(['kills-100', 'kills-1000']);
    expect(killMilestones(5000)).toEqual(['kills-100', 'kills-1000', 'kills-5000']);
    clearAchievements();
    expect(readLifetimeKills()).toBe(0);
  });

  it('硬核玩家 / 纯净瞄准都要求至少坚持到第 20 波', () => {
    const stats = freshLifetimeStats();
    expect(runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 3, stats })).toEqual([]);
    expect(runAchievements({ reachedWave: 20, aimAssist: false, skillUses: 3, stats })).toEqual<AchievementId[]>(['hardcore']);
    expect(runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 0, stats })).toEqual<AchievementId[]>(['pure-aim']);
    expect(runAchievements({ reachedWave: 20, aimAssist: false, skillUses: 0, stats })).toEqual<AchievementId[]>(['hardcore', 'pure-aim']);
    // 只到第 19 波不算了（原来是第 10 波）。
    expect(runAchievements({ reachedWave: 19, aimAssist: false, skillUses: 0, stats })).toEqual([]);
    expect(runAchievements({ reachedWave: 10, aimAssist: false, skillUses: 0, stats })).toEqual([]);
  });

  it('武器类成就按累计统计判定，差一点不给', () => {
    const below = runAchievements({
      reachedWave: 1, aimAssist: true, skillUses: 1,
      stats: { lightning: 499, laserDamage: 9999, swallow: 49, explosion: 99, freeze: 99 },
    });
    expect(below).toEqual([]);
    const exact = runAchievements({
      reachedWave: 1, aimAssist: true, skillUses: 1,
      stats: { lightning: 500, laserDamage: 10000, swallow: 50, explosion: 100, freeze: 100 },
    });
    expect(exact).toEqual(['lightning-king', 'laser-lover', 'reaper-self', 'blast-king', 'ice-throne']);
  });

  it('你好，再见：第 20 波 BOSS 15 秒内击杀才算', () => {
    const stats = freshLifetimeStats();
    expect(runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 1, stats, bossWave: 20, bossClearSeconds: 15 })).toEqual(['hello-goodbye']);
    expect(runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 1, stats, bossWave: 20, bossClearSeconds: 15.2 })).toEqual([]);
    // 第 19 波或无尽第 21 波的 BOSS 不算。
    expect(runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 1, stats, bossWave: 19, bossClearSeconds: 5 })).toEqual([]);
    expect(runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 1, stats, bossWave: 21, bossClearSeconds: 5 })).toEqual([]);
    // 没打死 BOSS（耗时是 Infinity）也不算。
    expect(runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 1, stats, bossWave: 20 })).toEqual([]);
  });

  it('累计统计跨局累加，清空成就一并清零', () => {
    expect(readLifetimeStats()).toEqual(freshLifetimeStats());
    addLifetimeStats({ lightning: 120, explosion: 3 });
    addLifetimeStats({ lightning: 80, freeze: 2, laserDamage: 900 });
    expect(readLifetimeStats()).toEqual({ lightning: 200, laserDamage: 900, swallow: 0, explosion: 3, freeze: 2 });
    clearAchievements();
    expect(readLifetimeStats()).toEqual(freshLifetimeStats());
  });
});

describe('十五条成就的解锁来源', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });

  /** 按正式流程里各自的判定点触发，再核对存档：这条链断了就是真解锁不了。 */
  const fireAll = () => {
    unlockAchievement('shenzhen-hero');                                   // 普通模式通关
    unlockAchievement('mythic');                                          // 选到神话卡
    for (const id of killMilestones(addLifetimeKills(10000, 0))) unlockAchievement(id);
    for (const id of achievementsForUpload('OK')) unlockAchievement(id);  // 上传成功进榜
    unlockAchievement('weapon-master');                                   // 累计通过 50 波
    // 结算：武器统计拉满 + 第 20 波 BOSS 12 秒内解决。
    const stats = addLifetimeStats({ lightning: 500, laserDamage: 10000, swallow: 50, explosion: 100, freeze: 100 });
    for (const id of runAchievements({ reachedWave: 20, aimAssist: false, skillUses: 0, stats, bossWave: 20, bossClearSeconds: 12 })) {
      unlockAchievement(id);
    }
  };

  it('十五条都能解锁，并按定义顺序落盘', () => {
    expect(readAchievements()).toEqual([]);
    fireAll();
    expect(readAchievements()).toEqual(ALL_IDS);
    const before = readAchievements();
    fireAll();
    expect(readAchievements()).toEqual(before);
  });

  it('上传失败不解锁榜上有名', () => {
    expect(achievementsForUpload('FAIL')).toEqual([]);
    expect(achievementsForUpload('')).toEqual([]);
    expect(achievementsForUpload('OK')).toEqual(['leaderboard']);
  });

  it('自检跑完能把存档还原成跑之前的样子', () => {
    unlockAchievement('kills-100');
    addLifetimeKills(120, 0);
    addLifetimeStats({ lightning: 7 });
    const snapshot = snapshotAchievementProgress();
    clearAchievements();
    fireAll();
    expect(readAchievements()).toHaveLength(15);
    restoreAchievementProgress(snapshot);
    expect(readAchievements()).toEqual(['kills-100']);
    expect(readLifetimeKills()).toBe(120);
    expect(readLifetimeStats().lightning).toBe(7);
  });

  it('空存档也能被快照还原成空', () => {
    const snapshot = snapshotAchievementProgress();
    fireAll();
    restoreAchievementProgress(snapshot);
    expect(readAchievements()).toEqual([]);
    expect(readLifetimeKills()).toBe(0);
    expect(readLifetimeStats()).toEqual(freshLifetimeStats());
  });
});

describe('成就进度显示', () => {
  it('击杀类按累计击杀显示，未达成时不到满', () => {
    const ctx = { lifetimeKills: 120, clearedWaves: 12 };
    expect(achievementProgress('kills-100', ctx, false)).toEqual({ current: 100, goal: 100 });
    expect(achievementProgress('kills-1000', ctx, false)).toEqual({ current: 120, goal: 1000 });
    expect(achievementProgress('kills-5000', ctx, false)).toEqual({ current: 120, goal: 10000 });
  });

  it('武器大师按累计波数显示', () => {
    expect(achievementProgress('weapon-master', { lifetimeKills: 0, clearedWaves: 12 }, false)).toEqual({ current: 12, goal: 50 });
  });

  it('武器类成就按各自统计显示', () => {
    const ctx = {
      lifetimeKills: 0, clearedWaves: 0,
      stats: { lightning: 120, laserDamage: 900, swallow: 7, explosion: 3, freeze: 44 },
    };
    expect(achievementProgress('lightning-king', ctx, false)).toEqual({ current: 120, goal: 500 });
    expect(achievementProgress('laser-lover', ctx, false)).toEqual({ current: 900, goal: 10000 });
    expect(achievementProgress('reaper-self', ctx, false)).toEqual({ current: 7, goal: 50 });
    expect(achievementProgress('blast-king', ctx, false)).toEqual({ current: 3, goal: 100 });
    expect(achievementProgress('ice-throne', ctx, false)).toEqual({ current: 44, goal: 100 });
  });

  it('没有可累计数值的项写成 0/1，解锁后统一是满', () => {
    const ctx = { lifetimeKills: 0, clearedWaves: 0 };
    for (const id of ['shenzhen-hero', 'mythic', 'leaderboard', 'hardcore', 'pure-aim', 'hello-goodbye'] as const) {
      expect(achievementProgress(id, ctx, false)).toEqual({ current: 0, goal: 1 });
      expect(achievementProgress(id, ctx, true)).toEqual({ current: 1, goal: 1 });
    }
  });
});
