import type { ZombieKind } from './config';

/** 旧版敌人代号用于存档、出怪和回放。机型与部件图集一一对应。 */
export const robotSeries = {
  normal: 'rig', bucket: 'rig', charger: 'rig',
  cone: 'heavy', football: 'heavy', giant: 'heavy', berserker: 'heavy',
  wizard: 'elite', howler: 'elite', sniper: 'elite', dancer: 'elite',
} as const satisfies Record<ZombieKind, string>;
export type RobotKind = keyof typeof robotSeries;

export function robotPortrait(kind: RobotKind) {
  return `./robots/${kind}.png`;
}
