import { describe, expect, it } from 'vitest';
import * as T from 'three';
import type { Encounter, Zombie } from '../../src/game/encounter';
import { makePose, poseZombie } from '../../src/game/zombieRig';

/**
 * 舞王起舞：移动被归零后它不会进入 walk 姿态，所以要有一段自己的舞步。
 * 这里直接量骨骼矩阵——手臂抬没抬起来、有没有随节拍摆动、体型缩放有没有丢。
 */

const arenaAt = (elapsed: number) =>
  ({ elapsed, mode: 'survival', failed: false, breachedId: null }) as unknown as Encounter;

const zombie = (patch: Partial<Zombie>): Zombie => ({
  id: 1, kind: 'dancer', x: 0, z: 0, health: 100, maxHealth: 100, armorHealth: 0,
  bornAt: 0, downTime: 0, walking: false, boss: true, ...patch,
});

const poseOf = (z: Zombie, elapsed: number) => {
  const out = makePose();
  poseZombie(z, arenaAt(elapsed), out);
  return out;
};
/** 左臂骨骼的世界位置与缩放。 */
const arm = (out: T.Matrix4[]) => ({
  y: out[3].elements[13],
  scale: new T.Vector3().setFromMatrixScale(out[3]).y,
});

describe('舞王起舞姿态', () => {
  it('起舞时双臂举过头顶，站定时手臂在肩高附近', () => {
    const idle = arm(poseOf(zombie({}), 1));
    const dancing = arm(poseOf(zombie({ dancing: true }), 1));
    // 举过头顶：手臂骨骼原点从肩部（约 1.35 × 缩放）抬到更高处。
    expect(dancing.y).toBeGreaterThan(idle.y * 1.25);
  });

  it('两只手臂交替摆动，不是僵在同一个姿势', () => {
    const a = poseOf(zombie({ dancing: true }), 1);
    const b = poseOf(zombie({ dancing: true }), 1.22);
    expect(arm(a).y).not.toBeCloseTo(arm(b).y, 3);
    // 左右臂朝相反方向摆：同一时刻两个肩关节的高度不同。
    expect(Math.abs(a[3].elements[13] - a[4].elements[13])).toBeGreaterThan(0.2);
  });

  it('起舞不会丢掉舞王的体型缩放', () => {
    const idle = arm(poseOf(zombie({}), 1));
    const dancing = arm(poseOf(zombie({ dancing: true }), 1));
    expect(dancing.scale).toBeCloseTo(idle.scale, 5);
    // 舞王是 2.5 倍体型，不是普通僵尸尺寸。
    expect(dancing.scale).toBeGreaterThan(2);
  });

  it('舞王走路时同样保持放大体型', () => {
    // 曾经的缺陷：程序化走路分支不采样 clip，也不补缩放，舞王走着走着缩回普通大小。
    const idle = arm(poseOf(zombie({}), 1));
    const walking = arm(poseOf(zombie({ walking: true }), 1));
    expect(walking.scale).toBeCloseTo(idle.scale, 5);
  });

  it('普通僵尸不受舞步影响，仍是正常体型与待机姿态', () => {
    const normalIdle = arm(poseOf(zombie({ kind: 'normal', boss: false }), 1));
    expect(normalIdle.scale).toBeCloseTo(1, 5);
    expect(normalIdle.y).toBeLessThan(2);
  });
});
