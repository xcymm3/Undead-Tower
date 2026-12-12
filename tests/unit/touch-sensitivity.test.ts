import { readFileSync } from 'node:fs';
import { Vector2 } from 'three';
import { describe, expect, it } from 'vitest';
import { dragReticle } from '../../src/game/aim';

/**
 * 触屏灵敏度链路：设置面板 → Game.setTouchSensitivity → 落盘 → 拖动/点按瞄准。
 *
 * Game 要跑 WebGL，这里对源文件断言接线位置，再单独验证拖动本身的线性关系
 * （灵敏度就是乘在这条位移上，所以「位移翻倍 → 转角翻倍」必须成立）。
 */
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('手机触屏灵敏度', () => {
  const game = read('src/game/Game.ts');
  const config = read('src/game/config.ts');
  const panels = read('src/ui/SessionPanels.tsx');
  const app = read('src/App.tsx');

  it('与鼠标灵敏度各存一份，互不覆盖', () => {
    expect(game).toContain("'undead-tower.sensitivity'");
    expect(game).toContain("const TOUCH_SENSITIVITY_KEY = 'undead-tower.touch-sensitivity'");
  });

  it('可调区间收敛在 0.4–2.2，读写都夹在这个范围里', () => {
    expect(game).toContain('export const TOUCH_SENSITIVITY_MIN = 0.4');
    expect(game).toContain('export const TOUCH_SENSITIVITY_MAX = 2.2');
    const setter = game.slice(game.indexOf('setTouchSensitivity(value: number)'), game.indexOf('setSensitivity(value: number)'));
    expect(setter).toContain('THREE.MathUtils.clamp(value, TOUCH_SENSITIVITY_MIN, TOUCH_SENSITIVITY_MAX)');
  });

  it('拖动瞄准的位移乘上灵敏度，点按瞄准也走同一份值', () => {
    const drag = game.slice(game.indexOf('private trackPointer'), game.indexOf('private syncPointerAim'));
    expect(drag).toContain('* this.touchSensitivity');
    // 手机上「灵敏度」统一用触屏那份；PC 仍是鼠标那份。
    expect(game).toContain('const gain = this.mobile ? this.touchSensitivity : this.sensitivity');
  });

  it('设置面板手机端给触屏滑块，PC 端给鼠标滑块', () => {
    expect(panels).toContain('settings-touch-sensitivity');
    expect(panels).toContain('setTouchSensitivity(');
    expect(panels).toContain('settings-sensitivity');
    // 手机分支里不能再出现鼠标灵敏度那一条。
    const mobileBranch = panels.slice(panels.indexOf('{mobile ? <div className="volume-control">'), panels.indexOf('</div> : <div className="volume-control">'));
    expect(mobileBranch).toContain('触屏灵敏度');
    expect(mobileBranch).not.toContain('鼠标灵敏度');
  });

  it('快照带上触屏灵敏度，界面才能显示当前值', () => {
    expect(config).toContain('touchSensitivity: number;');
    expect(game).toContain('touchSensitivity: this.touchSensitivity');
    expect(app).toContain('touchSensitivity: 1');
  });

  it('拖动位移与手指位移成正比：同样的手感换设备也一致', () => {
    const small = new Vector2(0, 0);
    const large = new Vector2(0, 0);
    dragReticle(small, 10, 0, 844, 390);
    dragReticle(large, 20, 0, 844, 390);
    expect(large.x).toBeCloseTo(small.x * 2, 6);
    // 灵敏度是乘在进入 dragReticle 之前的位移上，所以两倍位移正好对应两倍转角。
    expect(small.x).toBeGreaterThan(0);
  });
});
