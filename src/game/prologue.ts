/**
 * 首次进入的序幕（四幕动画）。
 *
 * 只记录一件事：玩家是否已经完整看过序幕。
 * 键不存在 = 第一次玩，点「开始游戏」时先放四幕序幕；看到「>>」按下后写入 done，之后直接进选枪。
 * 存储不可用（隐私模式 / 禁用存储）时按「已看过」处理：宁可少放一次，
 * 也不让每一次打开都被迫重看一遍无法跳过的序幕。
 */
export const PROLOGUE_KEY = 'undead-tower.prologue-v1';

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

/** 还没看过序幕，需要先放映。 */
export function prologuePending(): boolean {
  try {
    return store()?.getItem(PROLOGUE_KEY) !== 'done';
  } catch {
    return false;
  }
}

/**
 * 按下「>>」时调用。这一刻玩家已经算「进入游戏」，
 * 所以即使之后立刻刷新、序幕还没播完，也不该再重放四幕。
 */
export function markPrologueDone() {
  try {
    store()?.setItem(PROLOGUE_KEY, 'done');
  } catch {
    // 存不下只影响下次打开，本次会话的推进由调用方状态负责。
  }
}

/**
 * 设置里的「重置进度」调用：把序幕也算作进度的一部分清掉，
 * 否则重置完再点「开始游戏」仍然直接进选枪，玩家会以为四幕序幕丢了。
 */
export function resetPrologue() {
  try {
    store()?.removeItem(PROLOGUE_KEY);
  } catch {
    // 清不掉只会让下次打开少放一次，不影响本次会话的其它重置项。
  }
}
