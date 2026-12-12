import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Game } from '../../src/game/Game';

/**
 * 雷霆领域卡面写的是「降下紫色闪电」，而致命节奏是金色。
 * 两者共用 strikeLightning，颜色必须由调用方传进去，不能写死在函数里。
 */
const GOLD = 0xffd35a;
const PURPLE = 0xa970ff;

function fixture() {
  const spawn = vi.fn();
  const game = Object.assign(Object.create(Game.prototype) as Record<string, unknown>, {
    lightningStrikes: 0,
    effects: { spawn },
    audio: { thunder: vi.fn() },
  }) as unknown as { strikeLightning(point: THREE.Vector3, color?: number): void };
  return { game, spawn };
}

const colorsOf = (spawn: ReturnType<typeof vi.fn>) =>
  spawn.mock.calls.map(call => (call[0] as { color: number }).color);

describe('落雷颜色：雷霆领域紫色、致命节奏金色', () => {
  it('不传颜色时雷身与落点火花都是金色', () => {
    const { game, spawn } = fixture();
    game.strikeLightning(new THREE.Vector3(0, 1, -10));
    const colors = colorsOf(spawn);
    // 9 段折线 + 10 颗落点火花
    expect(colors.length).toBe(19);
    expect(colors.every(color => color === GOLD)).toBe(true);
  });

  it('传入紫色时，折线与火花整体换成紫色，不留金色残留', () => {
    const { game, spawn } = fixture();
    game.strikeLightning(new THREE.Vector3(0, 1, -10), PURPLE);
    const colors = colorsOf(spawn);
    expect(colors.length).toBe(19);
    expect(colors.every(color => color === PURPLE)).toBe(true);
  });

  it('雷霆领域的两道雷都传紫色，致命节奏仍走默认金色', () => {
    const source = readFileSync('src/game/Game.ts', 'utf8');
    expect(source).toContain('private static readonly THUNDER_COLOR = 0xa970ff;');
    expect(source).toContain('private strikeLightning(point: THREE.Vector3, color = Game.LIGHTNING_COLOR)');
    // thunderStrike 的主落雷与「双重闪电」再劈一道
    expect((source.match(/strikeLightning\(end, Game\.THUNDER_COLOR\)/g) ?? []).length).toBe(2);
    // 暴击爆头触发的致命节奏（含它的再劈一道）不带颜色参数
    expect((source.match(/strikeLightning\(end\);/g) ?? []).length).toBe(2);
  });
});
