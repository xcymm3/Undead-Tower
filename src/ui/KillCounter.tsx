/**
 * 总击杀数卡片。
 *
 * 击杀数原来只是战况面板里的一行小字，这里把它提出来单独承载：
 * 每次击杀数字轻跳一下（比波次 3/2/1 的弹入弱一档），
 * 跨过档位时颜色渐变过渡、并敲一声低沉的「咚」。
 *
 * 颜色只在「往上升档」时变：新开一局把击杀清零不该倒着变色，也不该响。
 */
import { useEffect, useRef } from 'react';

/** 跨过这些门槛换一档颜色；数组顺序即档位顺序。 */
const MILESTONES = [50, 100, 200, 500, 1000];

const tierOf = (kills: number) => MILESTONES.filter(value => kills >= value).length;

export function KillCounter({ kills, onMilestone }: { kills: number; onMilestone?: () => void }) {
  const tier = tierOf(kills);
  const previousTier = useRef(tier);
  const notify = useRef(onMilestone);
  notify.current = onMilestone;

  useEffect(() => {
    if (tier > previousTier.current) notify.current?.();
    previousTier.current = tier;
  }, [tier]);

  return <aside className={`kill-card tier-${tier}`} aria-label="总击杀数" data-testid="kill-counter">
    <svg className="kill-emblem" viewBox="0 0 44 40" aria-hidden="true" stroke="var(--comic-ink)" strokeWidth="2.5" strokeLinejoin="round">
      <path d="M12 14 7 4m25 10 5-10"/>
      <path d="M4 17 12 8h20l8 9v12l-9 2-3 6H16l-3-6-9-2Z" fill="currentColor"/>
      <path d="m8 16 6-6h16l4 6" fill="#fff" opacity=".6" stroke="none"/>
      <rect x="8" y="16" width="28" height="11" rx="5" fill="var(--comic-ink)" />
      <path d="m13 19 5 5m0-5-5 5m13-5 5 5m0-5-5 5" stroke="#fff" strokeWidth="2"/>
      <path d="M19 31v6m6-6v6" />
    </svg>
    <span className="kill-label">总击杀</span>
    {/* key 换成击杀数：每次加一都重新挂载，命中 pop 动画；颜色继承自卡片，不会被打断 */}
    <strong className="kill-value" key={kills} data-testid="kill-total">{kills}</strong>
  </aside>;
}
