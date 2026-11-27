import type { GamePhase } from './config';

export const PREPARATION_SECONDS = 3;
/** 准备零点这一帧只推进玩家；敌人从下一帧开始，没有跨阶段刷新债务。 */
export function frameClocks(phase: GamePhase, countdown: number, delta: number) {
  const active = phase === 'playing' || phase === 'countdown';
  const player = active && Number.isFinite(delta) ? Math.max(0, Math.min(.1, delta)) : 0;
  const remaining = phase === 'countdown' ? Math.max(0, countdown - player) : countdown;
  return { player, enemy: phase === 'playing' ? player : 0, countdown: remaining < 1e-8 ? 0 : remaining };
}

/** 保留显示器刷新与 60 Hz 之间的余量，长时间停顿后重新对齐。 */
export function nextFrameDeadline(time: number, deadline: number): number | null {
  const interval = 1000 / 60;
  const lateness = time + 0.5 - deadline;
  if (lateness < 0) return null;
  return (lateness >= interval ? time : deadline) + interval;
}
