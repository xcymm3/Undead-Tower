import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Game } from '../../src/game/Game';
import { addLifetimeStats, clearAchievements, readLifetimeStats } from '../../src/game/achievements';

/**
 * 「闪电之王」曾出现误触发：lightningStrikes 跨局不清零，结算又整份累加，
 * 上一局步枪打出的闪电会被带进下一局（例如左轮局）再记一遍。
 * 这里锁住两条约束：结算即取走增量、开局重置清零。
 */
type SettleGame = {
  lightningStrikes: number;
  laserDamageDone: number;
  swallowed: number;
  explosionStrikes: number;
  frozenTargets: number;
  encounter: { bossWave: number; bossClearSeconds: number };
  callbacks: { onAchievement?: (id: string) => void };
  settleLifetimeStats(): void;
};

const fixture = () => Object.assign(Object.create(Game.prototype) as SettleGame, {
  lightningStrikes: 120,
  laserDamageDone: 300,
  swallowed: 4,
  explosionStrikes: 2,
  frozenTargets: 3,
  encounter: { bossWave: 0, bossClearSeconds: 99 },
  callbacks: {},
});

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

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  clearAchievements();
});

describe('跨局武器统计的结算', () => {
  it('同一局结算两次（通关 + 无尽后死亡）不会把增量算两遍', () => {
    const game = fixture();
    game.settleLifetimeStats();
    expect(readLifetimeStats()).toEqual({ lightning: 120, laserDamage: 300, swallow: 4, explosion: 2, freeze: 3 });
    // 继续无尽后死亡会再走一次结算：本局计数器已经取走，第二次不应再写。
    game.settleLifetimeStats();
    expect(readLifetimeStats()).toEqual({ lightning: 120, laserDamage: 300, swallow: 4, explosion: 2, freeze: 3 });
  });

  it('结算后本局计数器归零，下一局不会带着上一局的闪电进入结算', () => {
    const game = fixture();
    game.settleLifetimeStats();
    expect(game.lightningStrikes).toBe(0);
    expect(game.laserDamageDone).toBe(0);
    expect(game.swallowed).toBe(0);
    expect(game.explosionStrikes).toBe(0);
    expect(game.frozenTargets).toBe(0);
    // 左轮局没有任何闪电：结算不该动累计的闪电道数。
    game.settleLifetimeStats();
    expect(readLifetimeStats().lightning).toBe(120);
  });

  it('没有本局增量的结算不写存档', () => {
    addLifetimeStats({ lightning: 200 });
    const game = fixture();
    game.lightningStrikes = 0;
    game.laserDamageDone = 0;
    game.swallowed = 0;
    game.explosionStrikes = 0;
    game.frozenTargets = 0;
    game.settleLifetimeStats();
    expect(readLifetimeStats().lightning).toBe(200);
  });

  it('开局重置会清掉闪电道数', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/game/Game.ts'), 'utf8');
    expect(source).toMatch(/this\.laserDamageDone = 0; this\.lightningStrikes = 0;/);
  });
});
