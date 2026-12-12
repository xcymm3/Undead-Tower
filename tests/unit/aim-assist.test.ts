import { describe, expect, it } from 'vitest';
import { pickAssistTarget } from '../../src/game/aimAssist';
import type { AimAssistConfig, AssistProbe } from '../../src/game/aimAssist';

const config: AimAssistConfig = { enabled: true, radiusPx: 100, maxDistance: 40 };
const aim = { x: 0, y: 0 };
const width = 1280, height = 720;

const probe = (id: number, screenX: number, screenY: number, over: Partial<AssistProbe> = {}): AssistProbe =>
  ({ id, screenX, screenY, depth: .5, distance: 10, visible: true, ...over });

describe('手机端攻击吸附', () => {
  it('取屏幕距离最近的可见目标', () => {
    const target = pickAssistTarget([probe(1, .05, 0), probe(2, .03, 0), probe(3, 0, .08)], aim, width, height, config);
    expect(target?.id).toBe(2);
  });

  it('超出吸附半径、生效距离、视锥或不可见的目标一律跳过', () => {
    expect(pickAssistTarget([probe(1, .5, 0)], aim, width, height, config)).toBeNull();
    expect(pickAssistTarget([probe(1, .01, 0, { distance: 60 })], aim, width, height, config)).toBeNull();
    expect(pickAssistTarget([probe(1, .01, 0, { depth: 1.4 })], aim, width, height, config)).toBeNull();
    expect(pickAssistTarget([probe(1, .01, 0, { visible: false })], aim, width, height, config)).toBeNull();
    expect(pickAssistTarget([probe(1, .01, 0)], aim, width, height, { ...config, enabled: false })).toBeNull();
  });

  it('屏幕距离相同时按 id 稳定选择较小的一个', () => {
    const target = pickAssistTarget([probe(9, .02, 0), probe(4, -.02, 0)], aim, width, height, config);
    expect(target?.id).toBe(4);
    expect(pickAssistTarget([probe(4, -.02, 0), probe(9, .02, 0)], aim, width, height, config)?.id).toBe(4);
  });

  it('零尺寸视口不做吸附，避免除以零放大判定', () => {
    expect(pickAssistTarget([probe(1, .01, 0)], aim, 0, height, config)).toBeNull();
    expect(pickAssistTarget([probe(1, .01, 0)], aim, width, 0, config)).toBeNull();
  });

  it('半径按屏幕像素判断，横向与纵向一致', () => {
    // 1280 宽时 100px 对应 NDC 0.15625：0.15 在内、0.16 在外。
    expect(pickAssistTarget([probe(1, .15, 0)], aim, width, height, config)?.id).toBe(1);
    expect(pickAssistTarget([probe(1, .16, 0)], aim, width, height, config)).toBeNull();
    // 720 高时 100px 对应 NDC 0.2777：0.27 在内、0.29 在外。
    expect(pickAssistTarget([probe(1, 0, .27)], aim, width, height, config)?.id).toBe(1);
    expect(pickAssistTarget([probe(1, 0, .29)], aim, width, height, config)).toBeNull();
  });
});
