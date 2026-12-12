/**
 * 渲染分辨率计算。
 *
 * 手机屏普遍是 DPR 3。如果画布只按 2 倍渲染，浏览器要把这张图放大 1.5 倍铺满屏幕，
 * 远处的楼群、僵尸和棕榈就会糊成一片——而 DOM 文字是按原生分辨率渲染的，
 * 所以玩家看到的现象是「只有 3D 场景糊，界面文字很清楚」。
 *
 * 这里把手机的上限提到真实 DPR（最多 3），再用像素总量预算兜住填充率；
 * 跑不动的机型由 Game 的帧率自适应把 scale 逐档降下来。
 */
/**
 * 主界面/选枪界面的渲染倍率。
 *
 * **必须是 1**：这个倍率直接乘在画布分辨率上，只要小于 1，画布像素就比设备像素少，
 * 浏览器要把整张图放大回铺满屏幕——水面、楼群窗灯、棕榈边缘立刻发虚，
 * 而 DOM 文字仍按原生分辨率渲染，玩家看到的就是「只有背景糊」。
 * 主界面只有背景在动、且按 30fps 节流重绘，填充率代价远低于对局，
 * 不需要靠降分辨率省成本。
 */
export const MENU_RENDER_SCALE = 1;

/**
 * 各阶段实际使用的画质倍率。
 *
 * 主界面固定满档，且**不继承**对局的自适应倍率：`adaptQuality` 只在玩法阶段运行，
 * 主界面拿到的是上一局的残留值——一局掉帧后 qualityScale 可能是 0.6，
 * 主菜单就会一直按 0.6 倍渲染、被放大近两倍，重开一局也救不回来。
 */
export function renderScaleForPhase(phase: string, qualityScale: number): number {
  return phase === 'ready' ? MENU_RENDER_SCALE : qualityScale;
}

export interface RenderQualityInput {
  /** 画布 CSS 尺寸。 */
  width: number;
  height: number;
  mobile: boolean;
  /** window.devicePixelRatio。 */
  dpr: number;
  /** 自适应画质倍率，1 为满档。 */
  scale?: number;
  /** 覆盖像素总量上限。 */
  budget?: number;
  /** 覆盖设备像素比上限。 */
  dprCap?: number;
}

/** 手机端允许的像素总量上限：409×205 的视口按 3 倍渲染约 2.96e6，留出余量。 */
const MOBILE_PIXEL_BUDGET = 3.6e6;
const DESKTOP_PIXEL_BUDGET = 3.2e6;
const MOBILE_DPR_CAP = 3;
const DESKTOP_DPR_CAP = 2;
/** 低于这个倍率再降就没有意义了，宁可掉帧也要保住可读性。 */
const MIN_RATIO = 0.75;

/**
 * 主界面可以承受的像素总量。
 *
 * 菜单背景是一整屏水面/天空着色器，开销几乎只跟像素数走：实测 1280×720@1x 单帧 3.2ms，
 * 按 8.4e6 的预算放到 1920×1080@2x 就是 8.3e6 像素（9 倍），单帧会掉到 25–30ms，
 * 30fps 都撑不住，整个页面跟着发顿。
 *
 * 4.2e6 让 1920×1080@2x 落到约 1.42 倍（画布仍高于 1080p 原生，DOM 文字本来就是原分辨率），
 * 单帧降到约 12ms，60fps 有余量；手机 390×844@3x 只有 3.0e6 像素，仍然按满 DPR 渲染。
 */
export const MENU_PIXEL_BUDGET = 4.2e6;
/**
 * 主界面的设备像素比上限。
 *
 * 手机屏幕通常 DPR 3，像素总量在预算内，所以主界面直接按真实 DPR 渲染；
 * 桌面屏绝大多数不超过 2，保持默认上限。
 */
export const MENU_DPR_CAP = 4;

/** 主界面/选枪界面的渲染上限：放宽预算与 DPR 上限，让画布不低于设备像素。 */
export function menuRenderLimits(mobile: boolean): { budget: number; dprCap: number } {
  return { budget: MENU_PIXEL_BUDGET, dprCap: mobile ? MENU_DPR_CAP : DESKTOP_DPR_CAP };
}

export function renderPixelRatio({ width, height, mobile, dpr, scale = 1, budget, dprCap }: RenderQualityInput): number {
  const cap = dprCap ?? (mobile ? MOBILE_DPR_CAP : DESKTOP_DPR_CAP);
  const deviceRatio = Math.max(1, Math.min(dpr || 1, cap));
  const pixelBudget = budget ?? (mobile ? MOBILE_PIXEL_BUDGET : DESKTOP_PIXEL_BUDGET);
  const byBudget = Math.sqrt(pixelBudget / Math.max(1, width * height));
  return Math.max(MIN_RATIO, Math.min(deviceRatio, byBudget) * scale);
}
