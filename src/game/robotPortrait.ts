import type { ZombieKind } from './config';

export type RobotKind = 'normal' | 'bucket' | 'charger';

export function isRobotKind(kind: ZombieKind): kind is RobotKind {
  return kind === 'normal' || kind === 'bucket' || kind === 'charger';
}

/** 由战斗部件按正面待机姿势离屏渲染，图鉴无需等待 WebGL 预热。 */
export function robotPortrait(kind: ZombieKind) {
  return isRobotKind(kind) ? `./robots/${kind}.png` : undefined;
}
