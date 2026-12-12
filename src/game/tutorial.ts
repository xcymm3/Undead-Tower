/**
 * 新手引导状态。
 *
 * 只记录一件事：玩家是否已经点过一次技能。
 * 键不存在 = 第一次玩，技能图标上会显示指向箭头；点过一次技能后写入 done，之后的局不再提示。
 * 存储不可用（隐私模式）时按“已看过”处理，避免每局都弹。
 */
export const SKILL_HINT_KEY = 'undead-tower.tutorial.skill-hint-v1';

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

/** 还没用过技能，需要显示箭头提示。 */
export function skillHintPending(): boolean {
  try {
    return store()?.getItem(SKILL_HINT_KEY) !== 'done';
  } catch {
    return false;
  }
}

/** 玩家第一次点技能后调用：本次会话立刻隐藏，之后的局也不再出现。 */
export function markSkillHintDone() {
  try {
    store()?.setItem(SKILL_HINT_KEY, 'done');
  } catch {
    // 无法持久化时只影响下次打开，本次会话仍然按调用方状态隐藏。
  }
}

/** 清掉记录，让箭头提示重新出现（设置里的「重置新手提示」）。 */
export function resetSkillHint() {
  try {
    store()?.removeItem(SKILL_HINT_KEY);
  } catch {
    // 同上：清不掉也不影响本次会话。
  }
}
