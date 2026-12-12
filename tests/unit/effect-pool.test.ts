import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EffectPool, EFFECT_LAYER_CAPACITY, EFFECT_TOTAL_CAPACITY } from '../../src/game/effectPool';

type Layer = 'lit' | 'unlit' | 'glow';

/** 取某个槽位的实例矩阵（列主序，12–14 是平移，0/5/10 是缩放）。 */
const slot = (pool: EffectPool, layer: Layer, index: number) =>
  Array.from(pool[layer].instanceMatrix.array.slice(index * 16, index * 16 + 16));

/** 缩放为 0 的槽位不可见：矩阵对角为 0（m[15] 仍是 1）。 */
const invisible = (matrix: number[]) => matrix[0] === 0 && matrix[5] === 0 && matrix[10] === 0;

const spawnLit = (pool: EffectPool, overrides: Partial<Parameters<EffectPool['spawn']>[0]> = {}) =>
  pool.spawn({
    position: new THREE.Vector3(1, 2, 3),
    scale: new THREE.Vector3(.5, .5, .5),
    color: 0xffdf9b,
    life: 1,
    ...overrides,
  });

describe('特效实例池', () => {
  it('生成时把位置与缩放写进实例矩阵', () => {
    const pool = new EffectPool();
    spawnLit(pool);
    const matrix = slot(pool, 'lit', 0);
    expect(matrix.slice(12, 15)).toEqual([1, 2, 3]);
    expect(matrix[0]).toBeCloseTo(.5);
    expect(pool.count).toBe(1);
  });

  it('寿命到期后槽位清零，下一个特效复用同一个槽', () => {
    const pool = new EffectPool();
    spawnLit(pool, { life: .1 });
    pool.update(.2);
    expect(pool.count).toBe(0);
    expect(invisible(slot(pool, 'lit', 0))).toBe(true);
    spawnLit(pool);
    expect(pool.count).toBe(1);
    expect(slot(pool, 'lit', 0).slice(12, 15)).toEqual([1, 2, 3]);
  });

  it('速度与重力按帧推进位置', () => {
    const pool = new EffectPool();
    spawnLit(pool, { velocity: new THREE.Vector3(0, 0, -10), gravity: 0, life: 10 });
    pool.update(.5);
    expect(slot(pool, 'lit', 0)[14]).toBeCloseTo(-2);
  });

  it('超过总数上限时回收最早的一个，数量不再增长', () => {
    const pool = new EffectPool();
    const layers = ['lit', 'unlit', 'glow'] as const;
    for (let i = 0; i < EFFECT_TOTAL_CAPACITY + 5; i++) {
      spawnLit(pool, { life: 10, layer: layers[i % layers.length] });
    }
    expect(pool.count).toBe(EFFECT_TOTAL_CAPACITY);
  });

  it('每层独立计数，颜色写进实例色', () => {
    const pool = new EffectPool();
    spawnLit(pool);
    pool.spawn({
      position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1),
      color: 0xff0000, life: 1, layer: 'unlit',
    });
    expect(pool.count).toBe(2);
    const color = pool.unlit.instanceColor!;
    expect([color.getX(0), color.getY(0), color.getZ(0)]).toEqual([1, 0, 0]);
    // 未使用的槽位缩放为 0，不会画出多余的方块。
    expect(invisible(slot(pool, 'unlit', 1))).toBe(true);
  });

  it('单层打满后丢弃多余特效，不覆盖已有槽位', () => {
    const pool = new EffectPool();
    for (let i = 0; i < EFFECT_LAYER_CAPACITY + 3; i++) spawnLit(pool, { life: 10 });
    expect(pool.count).toBe(EFFECT_LAYER_CAPACITY);
  });

  it('offsetLast 把最近生成的特效错开并抬高', () => {
    const pool = new EffectPool();
    spawnLit(pool, { position: new THREE.Vector3(0, 0, 0) });
    pool.offsetLast(new THREE.Vector3(1, 0, 0), 2, .5);
    const matrix = slot(pool, 'lit', 0);
    expect(matrix[12]).toBeCloseTo(2);
    expect(matrix[13]).toBeCloseTo(.5);
  });

  it('空池整批隐藏，有特效时才参与绘制', () => {
    const pool = new EffectPool();
    expect(pool.lit.visible).toBe(false);
    spawnLit(pool);
    pool.update(.016);
    expect(pool.lit.visible).toBe(true);
    pool.update(2);
    expect(pool.lit.visible).toBe(false);
    expect(pool.unlit.visible).toBe(false);
  });

  it('clear 清空全部槽位', () => {
    const pool = new EffectPool();
    spawnLit(pool);
    spawnLit(pool);
    pool.clear();
    expect(pool.count).toBe(0);
    expect(invisible(slot(pool, 'lit', 0))).toBe(true);
  });
});
