import { CONFIG } from '../../src/game/config';
import { PRACTICE_POSITIONS } from '../../src/game/encounter';
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector2, Vector3 } from 'three';
import { dragReticle, fieldOfView, pointerToNdc, weaponQuaternion } from '../../src/game/aim';

describe('有限视角契约', () => {
  it('绝对屏幕坐标映射，越界输入仍被钳制', () => {
    expect(pointerToNdc(720, 450, { left: 0, top: 0, width: 1440, height: 900 }).toArray()).toEqual([0, 0]);
    expect(pointerToNdc(1440, 0, { left: 0, top: 0, width: 1440, height: 900 }).toArray()).toEqual([1, 1]);
    expect(pointerToNdc(-9999, 9999, { left: 0, top: 0, width: 1440, height: 900 }).toArray()).toEqual([-1, -1]);
  });
  it('相对位移逐次累加，抬指重落保持原准星，触边后可以立即反向', () => {
    const aim = new Vector2(.2, -.3);
    dragReticle(aim, 0, 0, 400, 800);
    expect(aim.toArray()).toEqual([.2, -.3]);
    dragReticle(aim, 50, -100, 400, 800);
    expect(aim.x).toBeCloseTo(.6); expect(aim.y).toBeCloseTo(.1);
    dragReticle(aim, 800, 800, 800, 400);
    expect(aim.toArray()).toEqual([1, -1]);
    dragReticle(aim, -25, -25, 800, 400);
    expect(aim.x).toBeCloseTo(.9); expect(aim.y).toBeCloseTo(-.8);
  });
  it('缩放后的画布使用实际显示边界', () => {
    const bounds = { left: 70, top: 45, width: 720, height: 450 };
    expect(pointerToNdc(430, 270, bounds).toArray()).toEqual([0, 0]);
    expect(pointerToNdc(610, 157.5, bounds).toArray()).toEqual([0.5, 0.5]);
  });
  it('从左右上下角瞄准时，枪管和枪口射线穿过同一个目标', () => {
    const origin = new Vector3(0.46, -0.43, -0.62);
    for (const x of [-20, 0, 20]) for (const y of [-15, 0, 15]) {
      const target = new Vector3(x, y, -30);
      const direction = new Vector3(0, 0, -1).applyQuaternion(weaponQuaternion(origin, target));
      const muzzle = origin.clone().addScaledVector(direction, 1.49);
      const expected = target.clone().sub(muzzle).normalize();
      expect(direction.dot(expected)).toBeCloseTo(1, 12);
    }
  });
});

describe('手机战场取景', () => {
  it.each([[320, 568], [390, 844], [844, 390]])('%i×%i 的四个练习目标均在中央可瞄准区', (width, height) => {
    const aspect = width / height;
    const camera = new PerspectiveCamera(fieldOfView(CONFIG.camera.fov, aspect, true), aspect, 0.025, 220);
    camera.position.set(0, CONFIG.camera.height, 9);
    camera.rotation.x = CONFIG.camera.pitch;
    camera.updateMatrixWorld();
    for (const pos of PRACTICE_POSITIONS) {
      const aim = new Vector3(pos.x, 1.5, pos.z).project(camera);
      expect(Math.abs(aim.x)).toBeLessThan(0.9);
      expect(Math.abs(aim.y)).toBeLessThan(0.45);
    }
  });
  it('桌面窄窗与手机宽屏保留原视场', () => {
    expect(fieldOfView(61, 0.5, false)).toBe(61);
    expect(fieldOfView(61, 2, true)).toBe(61);
  });
});
