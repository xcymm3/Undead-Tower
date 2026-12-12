import { describe, expect, it } from 'vitest';
import { MENU_PIXEL_BUDGET, menuRenderLimits, renderPixelRatio, renderScaleForPhase } from '../../src/game/renderQuality';

/**
 * 这组断言钉的是一条真实故障：手机端画布只按 DPR 2 渲染，
 * 而屏幕是 DPR 3，浏览器把画面放大 1.5 倍铺满 → 3D 场景糊成一片，
 * 而 DOM 文字是原生分辨率，于是看起来「只有场景糊」。
 */
describe('渲染分辨率', () => {
  it('DPR 3 的手机按 3 倍渲染，不再被压到 2', () => {
    // 409×205 是典型的手机横屏画布尺寸（截图 1227×616 的设备像素）。
    expect(renderPixelRatio({ width: 409, height: 205, mobile: true, dpr: 3 })).toBe(3);
  });

  it('DPR 2 的手机不会凭空放大到 3 倍', () => {
    expect(renderPixelRatio({ width: 409, height: 205, mobile: true, dpr: 2 })).toBe(2);
  });

  it('视口很大时按像素预算收口，不盲目乘满 DPR', () => {
    const ratio = renderPixelRatio({ width: 1200, height: 900, mobile: true, dpr: 3 });
    expect(ratio).toBeCloseTo(Math.sqrt(3.6e6 / (1200 * 900)), 5);
    expect(ratio).toBeLessThan(2);
  });

  it('桌面端上限仍是 2 倍', () => {
    expect(renderPixelRatio({ width: 800, height: 600, mobile: false, dpr: 3 })).toBe(2);
  });

  it('自适应降档会等比降低分辨率，但不会低于 0.75', () => {
    expect(renderPixelRatio({ width: 409, height: 205, mobile: true, dpr: 3, scale: 0.6 })).toBeCloseTo(1.8, 5);
    expect(renderPixelRatio({ width: 409, height: 205, mobile: true, dpr: 3, scale: 0.1 })).toBe(0.75);
  });

  it('尺寸为 0 时不会算出 Infinity 或 NaN', () => {
    const ratio = renderPixelRatio({ width: 0, height: 0, mobile: true, dpr: 3 });
    expect(Number.isFinite(ratio)).toBe(true);
    expect(ratio).toBeLessThanOrEqual(3);
  });
});

/**
 * 主界面背景发糊的两个来源，都已实际发生过：
 * 1. 主界面把画布倍率乘 0.85 —— 画布像素少于设备像素，浏览器放大 1.18 倍铺满；
 * 2. 对局掉帧把 qualityScale 降到 0.6，adaptQuality 只在玩法阶段运行，
 *    回主菜单后仍是 0.6 倍，被放大近两倍，且不会自己恢复。
 */
describe('主界面渲染倍率', () => {
  const menuRatio = (qualityScale: number) =>
    renderPixelRatio({ width: 390, height: 844, mobile: true, dpr: 3, scale: renderScaleForPhase('ready', qualityScale) });

  it('主界面在主菜单与选枪界面都按设备像素比满档渲染，不被浏览器放大', () => {
    // 画布倍率必须等于设备 DPR，否则浏览器会把画布拉伸铺满屏幕 → 背景发糊。
    expect(menuRatio(1)).toBe(3);
    expect(menuRatio(0.6)).toBe(3);
    expect(menuRatio(0.75)).toBe(3);
  });

  it('对局掉帧降下来的倍率不会带进主界面', () => {
    // 同样的画质倍率，在对局里确实生效，在主界面必须被忽略。
    const inGame = renderPixelRatio({ width: 390, height: 844, mobile: true, dpr: 3, scale: renderScaleForPhase('playing', 0.6) });
    expect(inGame).toBeCloseTo(1.8, 5);
    expect(menuRatio(0.6)).toBeGreaterThan(inGame);
  });

  it('对局仍沿用自适应倍率，主界面固定满档', () => {
    expect(renderScaleForPhase('playing', 0.75)).toBe(0.75);
    expect(renderScaleForPhase('countdown', 0.9)).toBe(0.9);
    expect(renderScaleForPhase('ready', 0.6)).toBe(1);
  });

  it('主界面满档后，浏览器不会把画布放大到看得出糊的程度', () => {
    for (const [width, height, dpr] of [[390, 844, 3], [375, 667, 2], [430, 932, 3], [844, 390, 3]] as const) {
      const ratio = renderPixelRatio({ width, height, mobile: true, dpr, scale: renderScaleForPhase('ready', 0.6) });
      // 画布像素总量有上限（3.6e6），超大视口会被预算卡住一点点，所以判据是
      // 「浏览器放大不到 1%」，而不是严格 ≥ DPR：1.001 倍肉眼看不出来，
      // 而之前 0.85 倍率造成的 1.18 倍放大就是明显的糊。
      const upscale = dpr / ratio;
      expect(upscale, `${width}×${height}@${dpr} 被放大 ${upscale.toFixed(3)}x`).toBeLessThanOrEqual(1.01);
    }
  });
});

/**
 * 主界面还有两类手机会被压到设备像素以下，浏览器放大后背景照样发虚：
 * 1. DPR 3.5 / 4 的安卓旗舰，被设备像素比上限 3 卡住（放大 1.17–1.33 倍）；
 * 2. 折叠屏与大屏平板，CSS 面积大，被 3.6e6 的对局像素预算压到 DPR 以下（放大 1.25–1.30 倍）。
 * 主界面按 30fps 只重绘背景，够得着真实 DPR，所以单独放宽这两项上限。
 */
describe('主界面按像素预算保帧率，不再一味追满 DPR', () => {
  const menuRatio = (width: number, height: number, dpr: number, mobile = true) =>
    renderPixelRatio({ width, height, mobile, dpr, scale: renderScaleForPhase('ready', 0.6), ...menuRenderLimits(mobile) });

  it('手机常见尺寸仍在预算内，按真实像素比渲染', () => {
    expect(menuRatio(390, 844, 3)).toBeCloseTo(3, 3);
    expect(menuRatio(412, 915, 3)).toBeCloseTo(3, 3);
  });

  it('超出预算的大屏按预算封顶：画布像素总量不超过 MENU_PIXEL_BUDGET', () => {
    for (const [width, height, dpr] of [[884, 1104, 2.5], [1024, 1366, 2], [1920, 1080, 2]] as const) {
      const ratio = menuRatio(width, height, dpr, width < 1200);
      const pixels = width * height * ratio * ratio;
      expect(ratio).toBeLessThan(dpr);
      expect(pixels).toBeLessThanOrEqual(MENU_PIXEL_BUDGET * 1.001);
    }
  });

  it('1920×1080@2 屏上菜单倍率约 1.42：实测单帧约 6.7ms，60fps 还有余量', () => {
    // 这一档就是旧预算（8.4e6）最吃亏的地方：满 2 倍是 8.3e6 像素，单帧会被推到 25ms 以上。
    const menu = menuRatio(1920, 1080, 2, false);
    expect(menu).toBeGreaterThan(1.3);
    expect(menu).toBeLessThan(1.5);
    // 桌面的 DPR 上限仍是 2。
    expect(menuRenderLimits(false).dprCap).toBe(2);
    // 菜单预算仍高于对局预算：同一块 1080p@2 屏上，菜单比对局更清晰，且不低于 1080p 原生。
    const inGame = renderPixelRatio({ width: 1920, height: 1080, mobile: false, dpr: 2 });
    expect(menu).toBeGreaterThan(inGame);
    expect(1920 * 1080 * menu * menu).toBeGreaterThan(1920 * 1080);
  });

  it('对局仍用原来的预算与上限，不因主界面放宽而变重', () => {
    // 折叠屏在对局里仍会被压到 1.92（这是有意的性能保护），主界面才升到 2.5。
    const inGame = renderPixelRatio({ width: 884, height: 1104, mobile: true, dpr: 2.5, scale: renderScaleForPhase('playing', 1) });
    expect(inGame).toBeCloseTo(Math.sqrt(3.6e6 / (884 * 1104)), 5);
    expect(inGame).toBeLessThan(2.5);
  });
});
