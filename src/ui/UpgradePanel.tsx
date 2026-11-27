import { useEffect, useRef, useState } from 'react';
import { UPGRADES, isExclusive, upgradePreview, levelLabel, RARITIES } from '../game/rogue';
import type { RogueSnapshot, UpgradeId } from '../game/rogue';
import './rogue.css';
import { UpgradeIcon } from './UpgradeIcon';
import { BuildInventory } from './BuildInventory';

export function UpgradePanel({ state, onConfirm }: { state: RogueSnapshot; onConfirm: (id: UpgradeId | null) => void }) {
  const [selected, setSelected] = useState<UpgradeId | null>(null);
  const [leaving, setLeaving] = useState(false);
  const confirmed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const confirm = () => {
    if (confirmed.current || (state.choices.length > 0 && !selected)) return;
    confirmed.current = true;
    setLeaving(true);
    timer.current = setTimeout(() => onConfirm(selected), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
  };
  return <section className={`upgrade-screen ${leaving ? 'is-leaving' : ''}`} aria-label="波次升级" aria-busy={leaving}><div className="upgrade-panel">
    <h2>{state.choices.length ? '选择一项升级' : '升级已满'}</h2>
    <div className="upgrade-scroll">
    <div className="upgrade-cards" role="group" aria-label="选择武器升级">{state.choices.map(id => {
      const rarity = isExclusive(id) ? 'legendary' : state.qualities?.[id] ?? 'common';
      const metrics = upgradePreview(state.weapon, state.levels, id, rarity);
      return <button key={id} disabled={leaving} data-state={leaving ? 'loading' : selected === id ? 'success' : 'default'}
        className={`upgrade-card rarity-${rarity}`} aria-pressed={selected === id} onClick={() => setSelected(id)}>
        <div className="card-index"><small>{isExclusive(id) && '武器专属 · '}{RARITIES[rarity].label}</small><small>{levelLabel(id, state.levels[id] + 1)}</small></div>
        <div className="card-title"><UpgradeIcon id={id} size={44} /><h3>{UPGRADES[id].name}</h3></div>
        <strong>{metrics.length ? metrics.map(m => <span key={m.label}>{m.label} {m.before.toFixed(m.digits)} → {m.after.toFixed(m.digits)} {m.unit}</span>) : UPGRADES[id].detail}</strong>
      </button>;
    })}</div>
    <BuildInventory weapon={state.weapon} levels={state.levels} />
    </div>
    <button className="start-button" data-state={leaving ? 'loading' : selected ? 'success' : 'default'} aria-label={`应用升级，开始第 ${state.wave + 1} 波`} aria-busy={leaving} disabled={leaving || (state.choices.length > 0 && !selected)} onClick={confirm}>{leaving ? '准备中…' : `进入第 ${state.wave + 1} 波`}</button>
  </div></section>;
}
