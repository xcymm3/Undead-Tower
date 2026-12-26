import { useEffect, useRef, useState } from 'react';
import { UPGRADES, isExclusive, isSkillUpgrade, upgradePreview, levelLabel, RARITIES } from '../game/rogue';
import { formatMetricValue, upgradeMax, upgradeRarity } from '../game/upgrades';
import type { RogueSnapshot, UpgradeId } from '../game/rogue';
import { WEAPONS } from '../game/weapons';
import './rogue.css';
import { UpgradeIcon } from './UpgradeIcon';
import { BuildInventory } from './BuildInventory';
import { useHoverDetail } from './HoverDetail';

function UpgradeChoice({ state, id, selected, disabled, onSelect, hover }: {
  state: RogueSnapshot;
  id: UpgradeId;
  selected: boolean;
  disabled: boolean;
  onSelect: (id: UpgradeId) => void;
  hover: ReturnType<typeof useHoverDetail>;
}) {
  const gun = WEAPONS.find(item => item.id === state.weapon);
  const exclusive = isExclusive(id);
  const rarity = upgradeRarity(id) ?? state.qualities?.[id] ?? 'common';
  const quality = (exclusive ? '专属 · ' : '') + RARITIES[rarity].label;
  const level = levelLabel(id, state.levels[id] + 1, upgradeMax(state.levels, id));
  const skill = isSkillUpgrade(id);
  const { name, detail } = UPGRADES[id];
  const metrics = upgradePreview(state.weapon, state.levels, id, rarity).map(metric => ({
    label: metric.label,
    before: formatMetricValue(metric.before, metric.digits),
    after: formatMetricValue(metric.after, metric.digits) + metric.unit,
  }));

  const show = (element: HTMLButtonElement) => hover.show(element, <div className="hover-detail-body">
    <div className="hover-detail-head"><strong>{name}</strong><span className={`hover-rarity rarity-${rarity}`}>{quality}</span></div>
    <p className="hover-detail-level">{level}{gun && exclusive ? ` · ${gun.label}` : ''}</p>
    {skill && <p className="hover-skill-tag">[技能] 影响本局技能效果</p>}
    <p className="hover-detail-text">{detail}</p>
    {metrics.length > 0 && <ul className="hover-metrics">{metrics.map(metric =>
      <li key={metric.label}><span>{metric.label}</span><b>{metric.before} → {metric.after}</b></li>)}</ul>}
    <p className="hover-hint">点击卡片选择，进入下一波时生效</p>
  </div>);

  return <button type="button" disabled={disabled} data-state={disabled ? 'loading' : selected ? 'success' : 'default'}
    className={`upgrade-card rarity-${rarity}`} aria-pressed={selected}
    onClick={() => { hover.hide(); onSelect(id); }}
    onMouseEnter={event => show(event.currentTarget)} onMouseLeave={hover.hide}
    onFocus={event => show(event.currentTarget)} onBlur={hover.hide}>
    <span className="mod-art">
      <span className="mod-quality">{quality}</span>
      <span className="mod-level">{level}</span>
      <UpgradeIcon id={id} size={90} />
      <svg className="mod-check" aria-hidden="true" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="16" fill="var(--comic-gold)" stroke="currentColor" strokeWidth="3" />
        <polyline points="9,18 16,25 27,11" fill="none" stroke="currentColor" strokeWidth="4.5" />
      </svg>
    </span>
    <h3>{name}{skill && <em className="mod-skill">技能</em>}</h3>
    <span className="card-detail">{detail}</span>
    {metrics.length > 0 && <span className="mod-stats">{metrics.map(metric =>
      <span key={metric.label}><span>{metric.label}</span><span>{metric.before} → <b>{metric.after}</b></span></span>)}</span>}
  </button>;
}

export function UpgradePanel({ state, onConfirm, onReroll }: { state: RogueSnapshot; onConfirm: (id: UpgradeId | null) => void; onReroll: () => void }) {
  const [selected, setSelected] = useState<UpgradeId | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [shuffling, setShuffling] = useState(false);
  const confirmed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shuffleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hover = useHoverDetail();
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(shuffleTimer.current); }, []);

  const full = state.choices.length === 0;
  const busy = leaving || shuffling;
  // 洗牌退场期间不能选中上一组卡片，也不能把上一组的选择传到下一波。
  const canConfirm = !busy && (full || (selected !== null && state.choices.includes(selected)));
  const confirm = () => {
    if (confirmed.current || !canConfirm) return;
    confirmed.current = true;
    hover.hide();
    setLeaving(true);
    timer.current = setTimeout(() => onConfirm(full ? null : selected), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
  };
  const reroll = () => {
    if (busy || state.rerolls <= 0) return;
    hover.hide();
    setSelected(null);
    setShuffling(true);
    shuffleTimer.current = setTimeout(() => {
      onReroll();
      setShuffling(false);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };

  return <section className={`upgrade-screen comic-upgrade${leaving ? ' is-leaving' : ''}`} aria-label="波次升级" aria-busy={busy}>
    <div className="mod-sheet">
      <header className="mod-heading">
        <span>第 {state.wave} 波完成</span>
        <h2>{full ? <>升级<b>已满</b></> : <>选择一项<b>升级</b></>}</h2>
      </header>
      <div className="mod-scroll" onScroll={hover.hide}>
        {!full && <div className={`upgrade-cards${shuffling ? ' is-shuffling' : ''}`} role="group" aria-label="选择武器升级" aria-live="polite">
          {state.choices.map(id => <UpgradeChoice key={id} state={state} id={id} selected={selected === id} disabled={busy} onSelect={setSelected} hover={hover} />)}
        </div>}
        <BuildInventory weapon={state.weapon} levels={state.levels} />
      </div>
      <footer className="mod-actions">
        {!full && <button type="button" className="comic-action is-secondary mod-refresh" data-testid="reroll-button" disabled={busy || state.rerolls <= 0}
          onClick={reroll} title={state.rerolls > 0 ? `刷新全部选项，剩余 ${state.rerolls} 次` : '刷新次数已用完'}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
            <path d="M3 10a9 9 0 0 1 16-3l1.5 2M21 3v6h-6M21 14a9 9 0 0 1-16 3l-1.5-2M3 21v-6h6" />
          </svg>
          {shuffling ? '洗牌中' : '刷新'}<small>剩余 {state.rerolls} 次</small>
        </button>}
        <button type="button" className="comic-action mod-confirm" data-state={leaving ? 'loading' : selected ? 'success' : 'default'}
          aria-label={`${full ? '' : '应用升级，'}开始第 ${state.wave + 1} 波`} aria-busy={leaving} disabled={!canConfirm} onClick={confirm}>
          {leaving ? '准备中…' : `进入第 ${state.wave + 1} 波`}
          <svg aria-hidden="true" viewBox="0 0 27 24" stroke="currentColor" strokeWidth="4" fill="none">
            <path d="m3 3 8 9-8 9m11-18 8 9-8 9" />
          </svg>
        </button>
      </footer>
      {hover.node}
    </div>
  </section>;
}
