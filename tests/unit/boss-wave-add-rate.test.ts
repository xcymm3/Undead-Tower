import { describe, expect, it } from 'vitest';
import { Encounter } from '../../src/game/encounter';
import {
  BOSS_DANCE_TIME, BOSS_SKILL_INTERVAL, BOSS_SUMMON_BULK,
  BOSS_WAVE_SPAWN_RATE_SCALE, SURVIVAL, isBossWave, type ZombieKind,
} from '../../src/game/config';
import { waveCounts, waveRate } from '../../src/game/rogue';
import waves from '../../configs/waves.json';

const arena = () => {
  const encounter = new Encounter();
  encounter.reset('survival', 'hard');
  return encounter;
};

/** 未减半时该波按 waves.json 公式算出的入口刷怪速率。 */
const baseRate = (wave: number) => {
  const total = Object.values(waveCounts(wave)).reduce((sum, count) => sum + count, 0);
  return Math.min(SURVIVAL.maxSpawnRate, Math.max(waves.minRate, (total - 1) / waves.rateWindow));
};

describe('Boss 关入口小怪刷新速度减半（起舞召唤不变）', () => {
  it('只有 Boss 波的入口速率减半，普通波保持 waves.json 原值', () => {
    expect(BOSS_WAVE_SPAWN_RATE_SCALE).toBe(0.5);
    for (const wave of [10, 20, 30, 40]) {
      expect(isBossWave(wave)).toBe(true);
      expect(waveRate(wave)).toBeCloseTo(baseRate(wave) * 0.5, 8);
      // 后期波次都会顶到 2 只/秒的上限，减半后是 1 只/秒。
      expect(waveRate(wave)).toBe(1);
    }
    for (const wave of [1, 9, 11, 19, 21, 25]) {
      expect(isBossWave(wave)).toBe(false);
      expect(waveRate(wave)).toBeCloseTo(baseRate(wave), 8);
      expect(waveRate(wave)).toBe(wave === 1 ? 1.6 : 2);
    }
  });

  it('真实刷怪：Boss 波相邻两只的间隔是普通波的两倍', () => {
    const spawnTimes = (wave: number) => {
      const encounter = arena();
      encounter.startWave(Array<ZombieKind>(200).fill('normal'), waveRate(wave));
      // 怪群移动久了会贴脸，这里只关心刷怪节拍，别让失败提前中断 update。
      encounter.health = 1e9;
      const times: number[] = [];
      let seen = 0;
      for (let frame = 1; frame <= 80; frame++) {
        encounter.update(0.05, () => ({ x: 0, z: -60 }));
        if (encounter.totalSpawned > seen) {
          seen = encounter.totalSpawned;
          times.push(frame * 0.05);
        }
      }
      return times;
    };
    const normal = spawnTimes(9);
    const boss = spawnTimes(10);
    // 首只立即出现（首帧 0.05 秒），第一对间隔带一帧偏置；用稳定段量到的才是真实速率。
    expect(normal.length).toBeGreaterThanOrEqual(3);
    expect(boss.length).toBeGreaterThanOrEqual(3);
    expect(normal[0]).toBeCloseTo(0.05, 2);
    expect(boss[0]).toBeCloseTo(0.05, 2);
    expect(normal[2] - normal[1]).toBeCloseTo(0.5, 2);
    expect(boss[2] - boss[1]).toBeCloseTo(1, 2);
    expect(boss[2] - boss[1]).toBeCloseTo((normal[2] - normal[1]) * 2, 2);
  });

  it('舞王召唤：仍是 10 秒第一波、20 秒第二波，单次数量不变', () => {
    const encounter = arena();
    // 空名单 + 零速率：把入口刷怪完全关掉，这里只量起舞召唤这条链路。
    encounter.startWave([], 0);
    const boss = encounter.spawnBoss({ x: 0, z: -50 }, 10);
    expect(BOSS_SKILL_INTERVAL).toBe(10);
    expect(BOSS_DANCE_TIME).toBe(1.8);
    expect(boss.specialCooldown).toBe(BOSS_SKILL_INTERVAL);

    const adds = () => encounter.zombies.filter(zombie => !zombie.boss);
    let summons = 0;
    const advance = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.05) {
        encounter.health = 1e9;
        encounter.update(0.05, () => null);
        summons += encounter.drainEnemyEvents().filter(event => event.type === 'boss-summon').length;
      }
    };
    // 10 秒冷却没走完，一次都不召唤。
    advance(9);
    expect(adds()).toHaveLength(0);
    expect(summons).toBe(0);
    // 越过 10 秒：第一波召唤，数量仍是 10 只铁桶。
    advance(2);
    expect(adds()).toHaveLength(BOSS_SUMMON_BULK);
    expect(adds().every(zombie => zombie.kind === 'bucket')).toBe(true);
    expect(summons).toBe(1);
    // 再等一个 10 秒冷却：第二波在约 20 秒出现，而不是被放慢到 40 秒。
    advance(10);
    expect(adds()).toHaveLength(BOSS_SUMMON_BULK * 2);
    expect(summons).toBe(2);
  });

  it('Boss 波实际运行：入口按 1 只/秒刷怪，起舞召唤仍按 10 秒节拍叠加', () => {
    const encounter = arena();
    encounter.startWave(Array<ZombieKind>(200).fill('normal'), waveRate(10));
    const boss = encounter.spawnBoss({ x: 0, z: -50 }, 10);
    expect(encounter.waveSpawnRate).toBe(1);
    expect(boss.specialCooldown).toBe(BOSS_SKILL_INTERVAL);

    let summons = 0;
    for (let t = 0; t < 11; t += 0.05) {
      encounter.health = 1e9;
      encounter.update(0.05, () => ({ x: 0, z: -60 }));
      summons += encounter.drainEnemyEvents().filter(event => event.type === 'boss-summon').length;
    }
    // 11 秒只从入口放出约 11 只；未减半的 2 只/秒会放出约 22 只。
    expect(encounter.waveSpawned).toBeGreaterThanOrEqual(10);
    expect(encounter.waveSpawned).toBeLessThanOrEqual(13);
    expect(summons).toBe(1);
    expect(encounter.zombies.filter(zombie => zombie.kind === 'bucket')).toHaveLength(BOSS_SUMMON_BULK);
  });
});
