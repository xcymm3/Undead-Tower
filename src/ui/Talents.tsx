import type { CSSProperties } from 'react';
import { nextTalentPrice, TALENTS, type TalentId, type TalentLevels } from '../game/talents';

/** 五条天赋各一个颜色，和成就列表同一套「彩色方块 + 线条图标」的写法。 */
const COLORS: Record<TalentId, string> = {
  health: '#ff7f7f',
  regen: '#8ce0c0',
  damage: '#ffb45c',
  critical: '#7fd3ff',
  luck: '#9be08b',
  reroll: '#ffd06a',
  guarantee: '#c78bff',
};

function TalentIcon({ id }: { id: TalentId }) {
  const common = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (id) {
    case 'health':
      // 心形：生命上限
      return <svg {...common}><path d="M12 20s-7-4.4-7-9.2A4 4 0 0 1 12 8a4 4 0 0 1 7 2.8C19 15.6 12 20 12 20Z" /></svg>;
    case 'regen':
      // 十字 + 回环：每秒回复
      return <svg {...common}><path d="M12 5v14M5 12h14" /><path d="M17.5 6.5a6 6 0 0 1 0 11" opacity=".55" /></svg>;
    case 'damage':
      // 向上的箭：伤害
      return <svg {...common}><path d="M12 19V5" /><path d="m6 11 6-6 6 6" /><path d="M5 21h14" opacity=".55" /></svg>;
    case 'critical':
      // 准星：暴击
      return <svg {...common}><circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></svg>;
    case 'reroll':
      // 循环箭头：刷新
      return <svg {...common}><path d="M20 12a8 8 0 1 1-2.4-5.7" /><path d="M20 3v5h-5" /></svg>;
    case 'luck':
      // 四叶：幸运
      return <svg {...common}><path d="M12 12c0-3-1.4-5-3.5-5S6 9 8 11c-2 2-2 5-.5 6.5S11 16 12 12Z" /><path d="M12 12c0-3 1.4-5 3.5-5S18 9 16 11c2 2 2 5 .5 6.5S13 16 12 12Z" /></svg>;
    default:
      // 盾：保底
      return <svg {...common}><path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>;
  }
}

/**
 * 天赋面板：一行一条，固定行高。
 *
 * 右侧按钮就是这个天赋的「下一级价格」；点数不够或已满级时禁用，
 * 不做二次确认——都是可以继续赚回来的点数，点错一次不影响进度。
 */
export function TalentsPanel({ points, levels, onBuy }: { points: number; levels: TalentLevels; onBuy: (id: TalentId) => void }) {
  return <ul className="talent-list" aria-label="天赋列表">
    {TALENTS.map(item => {
      const level = levels[item.id];
      const price = nextTalentPrice(item.id, levels);
      const full = price === null;
      const affordable = !full && points >= price;
      return <li key={item.id} className={`talent-row ${full ? 'is-full' : ''}`}
        data-testid={`talent-${item.id}`}
        style={{ '--talent-color': COLORS[item.id] } as CSSProperties}>
        <span className="talent-icon" aria-hidden="true"><TalentIcon id={item.id} /></span>
        <div className="talent-text">
          <strong>
            {item.name}
            {/* 五级就该有五个格子：升一级亮一格，比「3 / 5」更容易一眼看出差距。 */}
            <span className="talent-pips" aria-hidden="true">
              {Array.from({ length: item.maxLevel }, (_, at) => <i key={at} className={at < level ? 'is-on' : ''} />)}
            </span>
            <em>{level} / {item.maxLevel} 级</em>
          </strong>
          <p>{item.effect}</p>
        </div>
        <button type="button" className="talent-buy" disabled={full || !affordable} onClick={() => onBuy(item.id)}>
          {full ? '已满级' : `${price} 点`}
        </button>
      </li>;
    })}
  </ul>;
}
