import { describe, expect, it } from 'vitest';
import * as T from 'three';
import type { Encounter, Zombie } from '../../src/game/encounter';
import { bodyHits, makePose, poseZombie } from '../../src/game/zombieRig';

/**
 * 舞王被击败后，本波其余僵尸要「一起倒下」。
 * 这里不看颜色也不看截图：直接取命中体（游戏实际用来判定命中的那套矩阵）的世界高度。
 * 站立时头在 2 米上下，真的躺下时头应该贴近地面。
 */

const arena = { elapsed: 0, mode: 'survival', failed: false, breachedId: null } as unknown as Encounter;

const zombie = (patch: Partial<Zombie>): Zombie => ({
  id: 1, kind: 'normal', x: 0, z: 0, health: 100, maxHealth: 100, armorHealth: 0,
  bornAt: 0, downTime: 0, walking: false, ...patch,
});

/** 命中体世界矩阵与 ZombieField 的 raycast / 命中遮罩完全同一套算法。 */
const hitHeight = (z: Zombie, head: boolean) => {
  const out = makePose();
  poseZombie(z, arena, out);
  const hit = bodyHits(z.kind).find(h => h.head === head)!;
  return new T.Matrix4().multiplyMatrices(out[hit.bone], hit.local).elements[13];
};

describe('舞王倒下后的倒地姿态', () => {
  it('普通僵尸死亡 0.849 秒时头高落到 1 米以下，而站立时在 1.5 米以上', () => {
    const standing = hitHeight(zombie({ health: 100 }), true);
    const fallen = hitHeight(zombie({ health: 0, downTime: 0.001 }), true);
    expect(standing).toBeGreaterThan(1.5);
    expect(fallen).toBeLessThan(1);
    // 倒下至少把头部压低了 0.7 米，不是只低头或半跪的姿态。
    expect(standing - fallen).toBeGreaterThan(0.7);
  });

  it('舞王与它召唤的杂兵走同一套倒地姿态，头高一致', () => {
    const boss = zombie({ id: 2, kind: 'dancer', health: 0, downTime: 0.001, boss: true });
    const add = zombie({ id: 3, health: 0, downTime: 0.001 });
    expect(hitHeight(boss, true)).toBeCloseTo(hitHeight(add, true), 5);
    expect(hitHeight(boss, true)).toBeLessThan(1);
  });

  it('倒地过程是单调下降的：downTime 越小尸体越贴地', () => {
    // downTime=0.85 是刚死还站着，downTime=0 是完全躺平。
    const heights = [0.85, 0.6, 0.3, 0.1, 0.001].map(downTime => hitHeight(zombie({ health: 0, downTime }), true));
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeLessThan(heights[i - 1] + 1e-6);
    expect(heights[0]).toBeGreaterThan(1.5);
    expect(heights.at(-1)!).toBeLessThan(1);
  });

  it('验收定格用的 downTime 不会再让模型站回去，躯干也一起贴地', () => {
    // 曾经的 bug：把 downTime 设成 30 秒定格，age 变成负数，模型回到站立起始帧。
    const held = hitHeight(zombie({ health: 0, downTime: 0.001 }), true);
    expect(held).toBe(hitHeight(zombie({ health: 0, downTime: 0.001 }), true));
    expect(held).toBeLessThan(1);
    expect(hitHeight(zombie({ health: 0, downTime: 0.001 }), false)).toBeLessThan(1.2);
  });
});
