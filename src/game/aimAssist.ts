/** 攻击吸附（PC 与手机通用）：判定射击方向时把命中点换成附近僵尸的头部，准星本身不移动。 */
export interface AimAssistConfig {
  enabled: boolean;
  /** 准星到头部投影点的屏幕距离上限（CSS 像素），同时用于绘制吸附圈。手机用这个值。 */
  radiusPx: number;
  /**
   * 电脑用的吸附半径。鼠标定位本来就精确，同样的屏幕像素在宽屏上对应的角度更小，
   * 所以电脑需要比手机更大的像素半径才有相近的体感；缺省时回落到 radiusPx。
   */
  desktopRadiusPx?: number;
  /** 世界距离上限（米）。 */
  maxDistance: number;
}

/**
 * 按输入形态取这次的吸附半径。
 *
 * 半径是屏幕 CSS 像素，而电脑的视口宽度通常是手机的 3–4 倍，
 * 同一个像素数在电脑上覆盖的角度小得多——所以两端的数值必须分开配。
 */
export function assistRadiusFor(config: AimAssistConfig, mobile: boolean): number {
  if (mobile) return config.radiusPx;
  return config.desktopRadiusPx ?? config.radiusPx;
}

/** 单个候选目标的屏幕信息，由调用方一次性预计算，便于纯函数测试。 */
export interface AssistProbe {
  id: number;
  /** 头部点投影后的 NDC 坐标（-1..1）。 */
  screenX: number;
  screenY: number;
  /** 投影深度，落在 [-1, 1] 之外表示在相机后方或视锥外。 */
  depth: number;
  /** 与玩家的水平世界距离（米）。 */
  distance: number;
  /** 是否被静态场景遮挡。 */
  visible: boolean;
}

/**
 * 选出该吸附的目标：可见、在生效距离内、屏幕距离不超过半径，取屏幕距离最近的一个；
 * 距离相同时选 id 小的，保证同一帧多次调用结果稳定。
 */
export function pickAssistTarget(probes: readonly AssistProbe[], aim: { x: number; y: number }, width: number, height: number, config: AimAssistConfig): AssistProbe | null {
  if (!config.enabled || !(width > 0) || !(height > 0)) return null;
  let best: AssistProbe | null = null;
  let bestScore = Infinity;
  for (const probe of probes) {
    if (!probe.visible) continue;
    if (!(probe.depth > -1 && probe.depth < 1)) continue;
    // maxDistance <= 0 表示不限射程（配置里用来关闭距离限制）。
    if (config.maxDistance > 0 && !(probe.distance <= config.maxDistance)) continue;
    const dx = (probe.screenX - aim.x) * width / 2;
    const dy = (probe.screenY - aim.y) * height / 2;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
    const score = Math.hypot(dx, dy);
    if (score > config.radiusPx) continue;
    if (score < bestScore || (score === bestScore && best !== null && probe.id < best.id)) {
      best = probe; bestScore = score;
    }
  }
  return best;
}
