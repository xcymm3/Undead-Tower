import type { ZombieKind } from './config';

export type BugKind = 'normal' | 'bucket' | 'charger';

export function isBugKind(kind: ZombieKind): kind is BugKind {
  return kind === 'normal' || kind === 'bucket' || kind === 'charger';
}

/** 由战斗部件按正面待机姿势离屏渲染，图鉴无需等待 WebGL 预热。 */
export function bugPortrait(kind: ZombieKind) {
  return isBugKind(kind) ? `./bugs/${kind}.png` : undefined;
}
