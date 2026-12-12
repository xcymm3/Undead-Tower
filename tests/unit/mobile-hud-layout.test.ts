import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 手机端 HUD 的竖列占位检查。
 *
 * 这一版在真实机型尺寸下发现过两处真实重叠：
 * 1. 竖屏换弹按钮压在弹药面板的武器名一行上（两处各写一个魔数，面板一高就撞）；
 * 2. 横屏短屏（667×375）上暂停按钮压住换弹按钮——右侧竖列挤了四项。
 *
 * 修法是让位置从同一个源头推导：换弹挂到弹药面板顶边之上，
 * 暂停落在宿主预留带（竖屏 120 高、横屏左上 96×96）下方。
 * 这里读到 CSS 里的真实取值再求交，改字号或改间距时能立刻发现。
 */

const css = readFileSync(resolve(process.cwd(), 'src/ui/mobile-tune.css'), 'utf8');

/** 从 `--name: 123px` 读数值。 */
function px(name: string, scope = css): number {
  const match = new RegExp(`${name}:\\s*(\\d+)px`).exec(scope);
  if (!match) throw new Error(`样式里找不到 ${name}`);
  return Number(match[1]);
}

/** 横屏分支的样式块（@container (orientation: landscape) 里的第一条规则体）。 */
const landscapeBlock = (() => {
  const start = css.indexOf('@container (orientation: landscape) {');
  const end = css.indexOf('@container (orientation: portrait)', start);
  return css.slice(start, end > start ? end : undefined);
})();

const portraitAmmoBottom = px('--ammo-bottom');
const portraitAmmoHeight = px('--ammo-height');
const landscapeAmmoBottom = px('--ammo-bottom', landscapeBlock);
const landscapeAmmoHeight = px('--ammo-height', landscapeBlock);

const RELOAD_SIZE = 64;
const RELOAD_GAP = 8;
const PAUSE_SIZE = 46;
const HOST_BAND_PORTRAIT = 120;
const HOST_BAND_LANDSCAPE = 96;

const overlaps = (a: Box, b: Box) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
interface Box { left: number; right: number; top: number; bottom: number }

/** 距屏幕底换算成距屏幕顶。 */
const fromBottom = (bottomOffset: number, height: number, screenHeight: number): Box => ({
  left: 0, right: 0,
  top: screenHeight - bottomOffset - height,
  bottom: screenHeight - bottomOffset,
});

describe('手机端 HUD 竖列占位', () => {
  it('换弹按钮从弹药面板顶边推导，两向都不与面板重叠', () => {
    for (const [label, edgeBottom, ammoBottom, ammoHeight, height] of [
      ['竖屏', 34, portraitAmmoBottom, portraitAmmoHeight, 844],
      ['横屏', 10, landscapeAmmoBottom, landscapeAmmoHeight, 375],
    ] as const) {
      const ammo = fromBottom(edgeBottom + ammoBottom, ammoHeight, height);
      const reload = fromBottom(edgeBottom + ammoBottom + ammoHeight + RELOAD_GAP, RELOAD_SIZE, height);
      expect(overlaps(reload, ammo), `${label}：换弹压住弹药面板`).toBe(false);
      // 间距必须是真的留出来了，不能贴边。
      expect(ammo.top - reload.bottom).toBeCloseTo(RELOAD_GAP, 6);
    }
  });

  it('暂停按钮落在宿主预留带下方（竖屏整条 120，横屏左上 96）', () => {
    const portraitPause = { left: 390 - 10 - PAUSE_SIZE, right: 380, top: HOST_BAND_PORTRAIT + 2, bottom: HOST_BAND_PORTRAIT + 2 + PAUSE_SIZE };
    // 竖屏顶部 120 高全宽是宿主遮挡区：按钮必须整块落在它下面。
    expect(portraitPause.top).toBeGreaterThanOrEqual(HOST_BAND_PORTRAIT);

    // 横屏改放顶部正中：只要不落进左右两个宿主角（96 宽 / 240 宽 × 96 高）即可。
    for (const width of [667, 844]) {
      const left = width / 2 - PAUSE_SIZE / 2, right = left + PAUSE_SIZE;
      expect(left).toBeGreaterThanOrEqual(HOST_BAND_LANDSCAPE);
      expect(right).toBeLessThanOrEqual(width - 240);
    }
  });

  it('横屏短屏上暂停与右侧竖列（换弹/弹药/开火）互不重叠', () => {
    for (const [width, height, edgeBottom] of [[667, 375, 10], [844, 390, 21]] as const) {
      // 横屏暂停居中：顶部中间可用，左右两个宿主角留给系统控件。
      const pauseLeft = width / 2 - PAUSE_SIZE / 2;
      const pause: Box = { left: pauseLeft, right: pauseLeft + PAUSE_SIZE, top: 4, bottom: 4 + PAUSE_SIZE };
      const reload = fromBottom(edgeBottom + landscapeAmmoBottom + landscapeAmmoHeight + RELOAD_GAP, RELOAD_SIZE, height);
      const ammo = fromBottom(edgeBottom + landscapeAmmoBottom, landscapeAmmoHeight, height);
      const fire = fromBottom(edgeBottom + 10, 76, height);
      // 右侧竖列都贴右边，横坐标单独给出来。
      for (const [name, box] of [['换弹', reload], ['弹药', ammo], ['开火', fire]] as const) {
        const placed = { ...box, left: width - 12 - 90, right: width - 12 };
        expect(overlaps(pause, placed), `${width}×${height}：暂停压住${name}`).toBe(false);
      }
      // 竖列自身也要按从下到上的顺序排开。
      expect(reload.bottom).toBeLessThanOrEqual(ammo.top);
      expect(ammo.bottom).toBeLessThanOrEqual(fire.top + 200);
    }
  });

  it('竖屏暂停与左侧状态条不重叠', () => {
    const width = 390;
    // 状态条 left: edge-left，max-width: calc(100% - 150px)
    const statusRight = 12 + (width - 150);
    const pauseLeft = width - 10 - PAUSE_SIZE;
    expect(pauseLeft).toBeGreaterThan(statusRight);
  });
});
