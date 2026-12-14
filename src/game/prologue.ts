/** 看完或跳过八幕序幕后记录进度，选枪界面始终允许重放。 */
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

export function markPrologueDone() {
  try {
    store()?.setItem(PROLOGUE_KEY, 'done');
  } catch {
    // 存不下只影响下次打开，本次会话的推进由调用方状态负责。
  }
}

/**
 * 设置里的「重置进度」调用：把序幕也算作进度的一部分清掉，
 * 否则重置完再点「开始游戏」仍然直接进选枪，玩家会以为八幕序幕丢了。
 */
export function resetPrologue() {
  try {
    store()?.removeItem(PROLOGUE_KEY);
  } catch {
    // 清不掉只会让下次打开少放一次，不影响本次会话的其它重置项。
  }
}
