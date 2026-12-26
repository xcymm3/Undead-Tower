import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import { clearZombiePortraits, portraitsReady, warmZombiePortraits, zombiePortrait } from '../../src/game/zombiePortrait';
import { isRobotKind, robotPortrait } from '../../src/game/robotPortrait';
import { ZOMBIE_KINDS } from '../../src/game/config';

describe('怪物图鉴立绘', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearZombiePortraits();
  });

  it('没有 WebGL 时可直接读取三种机器人的战斗立绘，其余条目回退到线稿', () => {
    expect(ZOMBIE_KINDS.filter(isRobotKind)).toEqual(['normal', 'bucket', 'charger']);
    for (const kind of ZOMBIE_KINDS) {
      expect(robotPortrait(kind)).toBe(isRobotKind(kind) ? `./robots/${kind}.png` : undefined);
      expect(zombiePortrait(kind)).toBe(robotPortrait(kind) ?? null);
    }
    expect(portraitsReady()).toBe(false);
  });

  it('仅预热没有精灵的模型，缓存齐全后不再渲染', () => {
    const cached = 'data:image/png;base64,' + 'A'.repeat(1024);
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {} }),
        toDataURL: () => cached,
      }),
    });
    const render = vi.fn();
    const renderer = {
      getRenderTarget() {}, getClearAlpha() {}, getClearColor() {}, setRenderTarget() {}, setClearAlpha() {},
      clear() {}, render, readRenderTargetPixels() {}, setClearColor() {},
    } as unknown as WebGLRenderer;
    warmZombiePortraits(renderer, 1);
    expect(portraitsReady()).toBe(true);
    warmZombiePortraits(renderer, 1);
    expect(render).toHaveBeenCalledTimes(ZOMBIE_KINDS.length - 3);
    for (const kind of ZOMBIE_KINDS) expect(zombiePortrait(kind)).toBe(robotPortrait(kind) ?? cached);
  });
});
