import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BeamField } from '../../src/game/beamField';

/**
 * 激光常驻：每帧 show 一次，理论上光束应该一直亮着。
 *
 * 这里直接验证 BeamField 的可见性语义——show 之后即使经历若干帧的 update，
 * 只要每帧都被重新 show，网格就保持 visible，不会在两次结算之间熄灭。
 */
describe('光束：每帧刷新就不会熄灭', () => {
  const origin = new THREE.Vector3(0, 1.4, 9);
  const end = new THREE.Vector3(0, 1.6, -17);

  it('单次 show 后可见，life 耗尽后隐藏', () => {
    const beams = new BeamField();
    beams.show('overload', origin, end, 0xff2410, 0xff8a6a, .15, .12);
    expect(beams.activeCount).toBe(1);
    expect(beams.children.filter(child => child.visible).length).toBe(3);
    beams.update(.2, 0);
    expect(beams.activeCount).toBe(0);
    expect(beams.children.filter(child => child.visible).length).toBe(0);
  });

  it('每帧都 show：连续 30 帧（约 0.5 秒）始终可见，不会中途熄掉', () => {
    const beams = new BeamField();
    let minVisible = Infinity;
    for (let frame = 0; frame < 30; frame++) {
      beams.show('overload', origin, end, 0xff2410, 0xff8a6a, .15, .12);
      beams.update(1 / 60, frame / 60);
      minVisible = Math.min(minVisible, beams.children.filter(child => child.visible).length);
    }
    expect(minVisible).toBe(3);
    expect(beams.activeCount).toBe(1);
  });

  it('几何覆盖枪口到命中点，末端冲击点落在终点上', () => {
    const beams = new BeamField();
    beams.show('laser', origin, end, 0x0d3fd6, 0x6fb4ff, .085, .12);
    // 每个槽位依次 add core / halo / flare，laser 是第二个槽位，core 在 children[3]。
    const core = beams.children[3] as THREE.Mesh;
    // 圆柱默认朝 +Y：长度应等于枪口到命中点的距离。
    expect(core.scale.y).toBeCloseTo(origin.distanceTo(end), 5);
    expect(core.position.y).toBeCloseTo((origin.y + end.y) / 2, 5);
  });
});
