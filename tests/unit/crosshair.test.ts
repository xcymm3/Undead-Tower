import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CROSSHAIR_TONES, DEFAULT_CROSSHAIR_TONE, crosshairColor, readCrosshairTone, writeCrosshairTone, type CrosshairTone,
} from '../../src/game/crosshair';
import { readFileSync } from 'node:fs';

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

describe('准星颜色设置', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });

  it('只有白 / 蓝 / 绿三种，各自一个色值', () => {
    expect(CROSSHAIR_TONES.map(tone => tone.id)).toEqual(['white', 'blue', 'green']);
    expect(CROSSHAIR_TONES.map(tone => tone.label)).toEqual(['白', '蓝', '绿']);
    // 三个色值互不相同，切换时肉眼能分辨。
    expect(new Set(CROSSHAIR_TONES.map(tone => tone.color)).size).toBe(3);
    for (const tone of CROSSHAIR_TONES) expect(tone.color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('默认白色，写入后能读回来', () => {
    expect(readCrosshairTone()).toBe(DEFAULT_CROSSHAIR_TONE);
    expect(readCrosshairTone()).toBe('white');
    writeCrosshairTone('blue');
    expect(readCrosshairTone()).toBe('blue');
    writeCrosshairTone('green');
    expect(readCrosshairTone()).toBe('green');
    expect(JSON.parse(`"${localStorage.getItem('undead-tower.crosshair-v1')}"`)).toBe('green');
  });

  it('存档里是脏值时回落到白色', () => {
    localStorage.setItem('undead-tower.crosshair-v1', 'purple');
    expect(readCrosshairTone()).toBe('white');
    localStorage.setItem('undead-tower.crosshair-v1', '');
    expect(readCrosshairTone()).toBe('white');
  });

  it('色值查询对未知输入也安全', () => {
    for (const tone of ['white', 'blue', 'green'] as CrosshairTone[]) {
      expect(crosshairColor(tone)).toBe(CROSSHAIR_TONES.find(item => item.id === tone)!.color);
    }
    expect(crosshairColor('nope' as CrosshairTone)).toBe(CROSSHAIR_TONES[0].color);
  });

  it('准星 CSS 用变量取色，状态色仍然能覆盖', () => {
    const css = readFileSync('src/style.css', 'utf8');
    // 基础色走变量，才能被设置改动；暴击/超载的规则保持自己的颜色。
    expect(css).toContain('color: var(--crosshair-color, var(--color-ink))');
    expect(css).toContain('.crosshair.is-crit { color: var(--color-accent); }');
    expect(css).toContain('.crosshair.is-overcharge { color: #ff3d2e; }');
  });
});
