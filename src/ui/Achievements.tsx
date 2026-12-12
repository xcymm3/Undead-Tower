import type { CSSProperties } from 'react';
import { ACHIEVEMENTS, achievementProgress, readLifetimeKills, readLifetimeStats, type AchievementId } from '../game/achievements';
import { readClearedWaves } from '../game/progression';
import { AchievementIcon } from './AchievementIcon';

/** 已解锁的勾：一条折线，和图标同一套描边风格。 */
function CheckMark() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 12.5 5.5 5.5L20 6.5" /></svg>;
}

/**
 * 成就列表：固定行高，每行都是「彩色图标 + 名称 + 条件 + 状态」。
 *
 * 未解锁的条目也显示名称与图标，只是整体压暗、右侧写「未解锁」；
 * 已解锁的右侧换成勾。图标颜色来自每条成就自己的 accent，九个一眼能分辨。
 */
export function AchievementsList({ unlocked, progress }: {
  unlocked: readonly AchievementId[];
  /** 未解锁项显示「当前 / 目标」，需要累计击杀与累计波数。 */
  progress?: { lifetimeKills: number; clearedWaves: number };
}) {
  // 缺省直接从存档读：弹窗打开时拿到的是最新进度，不受组件上一次渲染的 state 影响。
  const context = progress ?? { lifetimeKills: readLifetimeKills(), clearedWaves: readClearedWaves(), stats: readLifetimeStats() };
  // 稀有成就统一排在最后：sort 是稳定的，普通组与稀有组各自保持定义顺序。
  const ordered = [...ACHIEVEMENTS].sort((a, b) => Number(a.rarity === 'rare') - Number(b.rarity === 'rare'));
  return <ul className="achievement-list" aria-label="成就列表">
    {ordered.map(item => {
      const done = unlocked.includes(item.id);
      const { current, goal } = achievementProgress(item.id, context, done);
      return <li key={item.id} className={`achievement-item ${done ? 'is-done' : 'is-locked'} ${item.rarity === 'rare' ? 'is-rare' : ''}`}
        data-testid={`achievement-${item.id}`}
        style={{ '--achievement-accent': item.accent } as CSSProperties}>
        <span className="achievement-icon" aria-hidden="true"><AchievementIcon id={item.id} size={24} /></span>
        <div className="achievement-text">
          <strong>{item.name}{item.rarity === 'rare' && <em className="achievement-rarity">稀有</em>}</strong>
          <p>{item.condition}</p>
        </div>
        <em className={`achievement-state ${done ? 'is-done' : 'is-progress'}`}>
          {done ? <><CheckMark /><span className="sr-only">已解锁</span></> : <span>{current}/{goal}</span>}
        </em>
      </li>;
    })}
  </ul>;
}

/**
 * 局内解锁提示：屏幕顶部正中，5 秒后由上层移除。
 *
 * 主菜单的标题也占着顶部正中，那时整组提示下移到金线之下（`under-title`），
 * 否则提示条会把标题切成两半。
 */
export function AchievementToasts({ items, underTitle = false }: {
  items: { key: number; id: AchievementId }[];
  underTitle?: boolean;
}) {
  if (!items.length) return null;
  // 最多同时露出三条：连解锁一串成就时不要把画面遮住。
  const visible = items.slice(-3);
  return <div className={`achievement-toasts${underTitle ? ' under-title' : ''}`} role="status" aria-live="polite">
    {visible.map(({ key, id }) => {
      const definition = ACHIEVEMENTS.find(item => item.id === id);
      if (!definition) return null;
      return <div className="achievement-toast" key={key} style={{ '--achievement-accent': definition.accent } as CSSProperties}>
        <span className="achievement-toast-icon" aria-hidden="true"><AchievementIcon id={id} size={36} /></span>
        <span className="achievement-toast-text"><small>成就解锁</small><b>{definition.name}</b></span>
      </div>;
    })}
  </div>;
}
