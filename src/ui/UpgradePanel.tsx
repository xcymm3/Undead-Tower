import { useEffect, useRef, useState } from 'react';
import { UPGRADES, isExclusive, isSkillUpgrade, upgradePreview, levelLabel, RARITIES } from '../game/rogue';
import { formatMetricValue, upgradeMax, upgradeRarity } from '../game/upgrades';
import type { RogueSnapshot, UpgradeId } from '../game/rogue';
import { WEAPONS } from '../game/weapons';
import './rogue.css';
import { UpgradeIcon } from './UpgradeIcon';
import { BuildInventory } from './BuildInventory';
import { useHoverDetail } from './HoverDetail';

export function UpgradePanel({ state, onConfirm, onReroll }: { state: RogueSnapshot; onConfirm: (id: UpgradeId | null) => void; onReroll: () => void }) {
  const [selected, setSelected] = useState<UpgradeId | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [shuffling, setShuffling] = useState(false);
  const confirmed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shuffleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { show, hide, node } = useHoverDetail();
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(shuffleTimer.current); }, []);
  const confirm = () => {
    if (confirmed.current || (state.choices.length > 0 && !selected)) return;
    confirmed.current = true;
    setLeaving(true);
    timer.current = setTimeout(() => onConfirm(selected), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
  };
  /** 洗牌：先让卡片退场，再换新选项，避免直接替换造成的突兀跳变。 */
  const reroll = () => {
    if (shuffling || leaving || state.rerolls <= 0) return;
    hide(); setSelected(null); setShuffling(true);
    shuffleTimer.current = setTimeout(() => {
      onReroll();
      setShuffling(false);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };
  const gun = WEAPONS.find(item => item.id === state.weapon);
  return <section className={`upgrade-screen ${leaving ? 'is-leaving' : ''}`} aria-label="波次升级" aria-busy={leaving}><div className="upgrade-panel">
    {/* 手机端会隐藏这条「选择一项升级」，把竖向空间留给卡片正文；「升级已满」仍然显示。 */}
    <h2 className="upgrade-title" data-empty={state.choices.length === 0 ? 'true' : undefined}>{state.choices.length ? '选择一项升级' : '升级已满'}</h2>
    <div className="upgrade-scroll">
      <div className="upgrade-frame">
        <span className="frame-corner tl" aria-hidden="true" /><span className="frame-corner tr" aria-hidden="true" />
        <span className="frame-corner bl" aria-hidden="true" /><span className="frame-corner br" aria-hidden="true" />
        <span className="frame-crest" aria-hidden="true" />
        {state.choices.length > 0 && <button className="upgrade-reroll" data-testid="reroll-button" disabled={leaving || shuffling || state.rerolls <= 0}
          onClick={reroll} title={state.rerolls > 0 ? `刷新全部选项，剩余 ${state.rerolls} 次` : '刷新次数已用完'}>
          <span>{shuffling ? '洗牌中' : '刷新'}</span><small>{state.rerolls > 0 ? `×${state.rerolls}` : '—'}</small>
        </button>}
        <div className={`upgrade-cards ${shuffling ? 'is-shuffling' : ''}`} role="group" aria-label="选择武器升级">{state.choices.map(id => {
          // 专属升级固定按传说倍率算数值，但品质标签单独叫“专属”，用红色区分。
          const exclusive = isExclusive(id);
          // 专属的品质写死在数据里（传奇 / 史诗），通用升级才用滚出来的品质。
          const rarity = upgradeRarity(id) ?? state.qualities?.[id] ?? 'common';
          // 专属不再单独用红色：直接沿用品质色（史诗紫 / 传奇金），和通用升级同一套视觉。
          const rarityClass = rarity;
          const metrics = upgradePreview(state.weapon, state.levels, id, rarity);
          const skill = isSkillUpgrade(id);
          const detail = <div className="hover-detail-body">
            <div className="hover-detail-head"><strong>{UPGRADES[id].name}</strong><span className={`hover-rarity rarity-${rarityClass}`}>{exclusive ? `专属 · ${RARITIES[rarity].label}` : RARITIES[rarity].label}</span></div>
            <p className="hover-detail-level">{levelLabel(id, state.levels[id] + 1, upgradeMax(state.levels, id))}{gun && isExclusive(id) ? ` · ${gun.label}` : ''}</p>
            {skill && <p className="hover-skill-tag">[技能] 影响本局技能效果</p>}
            <p className="hover-detail-text">{UPGRADES[id].detail}</p>
            {metrics.length > 0 && <ul className="hover-metrics">{metrics.map(metric =>
              <li key={metric.label}><span>{metric.label}</span><b>{formatMetricValue(metric.before, metric.digits)} → {formatMetricValue(metric.after, metric.digits)}{metric.unit}</b></li>)}</ul>}
            <p className="hover-hint">点击卡片选择，进入下一波时生效</p>
          </div>;
          return <button key={id} disabled={leaving} data-state={leaving ? 'loading' : selected === id ? 'success' : 'default'}
            className={`upgrade-card rarity-${rarityClass}`} aria-pressed={selected === id}
            onClick={() => { hide(); setSelected(id); }}
            onMouseEnter={event => show(event.currentTarget, detail)} onMouseLeave={hide}
            onFocus={event => show(event.currentTarget, detail)} onBlur={hide}>
            <div className="card-index"><small>{exclusive ? `专属 · ${RARITIES[rarity].label}` : RARITIES[rarity].label}</small><small>{levelLabel(id, state.levels[id] + 1, upgradeMax(state.levels, id))}</small></div>
            <div className="card-title"><UpgradeIcon id={id} size={72} /><h3>{UPGRADES[id].name}</h3></div>
            {/* 所有升级都先给一句机制说明，再给「当前 → 升级后」的数值；通用升级不再只剩数值。 */}
            <strong className="card-summary">{skill && <em className="skill-tag">[技能]</em>}<span className="card-detail">{UPGRADES[id].detail}</span>{metrics.length > 0 && <span className="card-metrics">{metrics.map(metric =>
              <span key={metric.label}>{metric.label} {formatMetricValue(metric.before, metric.digits)} → {formatMetricValue(metric.after, metric.digits)}{metric.unit}</span>)}</span>}</strong>
          </button>;
        })}</div>
      </div>
      <BuildInventory weapon={state.weapon} levels={state.levels} />
    </div>
    <button className="start-button" data-state={leaving ? 'loading' : selected ? 'success' : 'default'} aria-label={`应用升级，开始第 ${state.wave + 1} 波`} aria-busy={leaving} disabled={leaving || (state.choices.length > 0 && !selected)} onClick={confirm}>{leaving ? '准备中…' : `进入第 ${state.wave + 1} 波`}</button>
    {node}
  </div></section>;
}
