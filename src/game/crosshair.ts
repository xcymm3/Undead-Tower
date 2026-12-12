/**
 * 准星颜色：设置里三选一，只影响「平时的准星底色」。
 *
 * 暴击、超载这些状态色仍由 `.crosshair.is-crit` / `.is-overcharge` 覆盖，
 * 所以这里选的是「初始颜色」而不是「所有情况下的颜色」。
 */
export type CrosshairTone = 'white' | 'blue' | 'green';

export interface CrosshairToneOption {
  id: CrosshairTone;
  label: string;
  /** 实际写进 --crosshair-color 的颜色。 */
  color: string;
}

export const CROSSHAIR_TONES: readonly CrosshairToneOption[] = [
  { id: 'white', label: '白', color: '#f4f1e6' },
  { id: 'blue', label: '蓝', color: '#7fd3ff' },
  { id: 'green', label: '绿', color: '#8ce88a' },
];

export const DEFAULT_CROSSHAIR_TONE: CrosshairTone = 'white';

const KEY = 'undead-tower.crosshair-v1';

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

export function readCrosshairTone(): CrosshairTone {
  try {
    const raw = store()?.getItem(KEY);
    return CROSSHAIR_TONES.some(tone => tone.id === raw) ? raw as CrosshairTone : DEFAULT_CROSSHAIR_TONE;
  } catch {
    return DEFAULT_CROSSHAIR_TONE;
  }
}

export function writeCrosshairTone(tone: CrosshairTone) {
  try { store()?.setItem(KEY, tone); } catch { /* 隐私模式下本次会话仍然生效 */ }
}

/** 取某个颜色的色值；未知值回落到默认白。 */
export function crosshairColor(tone: CrosshairTone): string {
  return CROSSHAIR_TONES.find(item => item.id === tone)?.color ?? CROSSHAIR_TONES[0].color;
}
