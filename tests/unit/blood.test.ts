import { Color, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BloodEffects } from '../../src/game/blood';
import { ZOMBIE_KINDS } from '../../src/game/config';
import { seededRandom } from '../../src/game/geometry';

const origin = new Vector3(1, 2, -6);
const direction = new Vector3(0, 0, -1);

describe('击杀粒子', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('同一粒子池中，三种机器人使用金橙火星和冷色金属碎片，其他敌人仍使用原调色板', () => {
    const effects = new BloodEffects();
    const color = new Color();
    for (const kind of ZOMBIE_KINDS) {
      const offset = effects.count;
      effects.burst(origin, direction, false, kind);
      const palette = ['normal', 'bucket', 'charger'].includes(kind)
        ? [0xffd65c, 0xb9dcf4, 0xff8c28, 0x7391b3]
        : [0xd43d38, 0xad2332, 0x801b2a, 0xe65345];
      for (let i = 0; i < 32; i++) {
        effects.getColorAt(offset + i, color);
        expect(color.getHex()).toBe(palette[i % palette.length]);
      }
    }
    expect(effects.diagnostics().bursts).toBe(ZOMBIE_KINDS.length);
  });

  it.each([false, true])('爆头标记为 %s 时，换色不改变粒子数、随机序列和飞散轨迹', headshot => {
    const count = headshot ? 44 : 32;
    const effects = new BloodEffects();
    const random = vi.spyOn(Math, 'random');
    const sample = (kind: 'normal' | 'cone') => {
      effects.reset();
      random.mockClear().mockImplementation(seededRandom(33));
      effects.burst(origin, direction, headshot, kind);
      expect(effects.diagnostics()).toMatchObject({ active: count, bursts: 1, origin: origin.toArray() });
      expect(random).toHaveBeenCalledTimes(count * 6);
      effects.update(.25);
      const transforms = effects.instanceMatrix.array.slice(0, count * 16);
      effects.update(1);
      expect(effects.diagnostics().active).toBe(0);
      return transforms;
    };
    expect(sample('normal')).toEqual(sample('cone'));
  });
});
