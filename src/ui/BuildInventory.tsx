import { useId } from 'react';
import { UPGRADES, isExclusive, UPGRADE_IDS, levelLabel, upgradePreview } from '../game/upgrades';
import type { UpgradeLevels, UpgradeId } from '../game/upgrades';
import type { WeaponId } from '../game/weapons';
import { UpgradeIcon } from './UpgradeIcon';

function benefit(weapon: WeaponId, levels: UpgradeLevels, id: UpgradeId) {
  const previous = { ...levels, [id]: 0, bonus: { ...levels.bonus, [id]: 0 } };
  return upgradePreview(weapon, previous, id, 'common', levels).map(metric => `${metric.label} ${metric.after.toFixed(metric.digits)} ${metric.unit}`).join(' · ');
}

export function BuildInventory({ weapon, levels, compact = false }: { weapon: WeaponId; levels: UpgradeLevels; compact?: boolean }) {
  const prefix = useId();
  const owned = UPGRADE_IDS.filter(id => levels[id] > 0);
  if (!owned.length) return null;
  return <aside className={`build-inventory ${compact ? 'compact' : ''}`} aria-label="本局构筑">
    <div className="build-heading"><span className="label">已获升级</span><small>{owned.length} 项</small></div>
    <div className="build-items">{owned.map(id => <div className="build-item" key={id}>
      <button type="button" aria-label={`${UPGRADES[id].name} ${levelLabel(id, levels[id])}`} aria-describedby={`${prefix}-${id}`}>
        <UpgradeIcon id={id} size={32} /><b>{levels[id]}</b><span>{UPGRADES[id].name}</span>
      </button>
      <div className="build-detail" id={`${prefix}-${id}`} role="tooltip"><strong>{UPGRADES[id].name}</strong><span>{levelLabel(id, levels[id])} · {isExclusive(id) ? '武器专属 · 传说' : '普通品质'}：{UPGRADES[id].detail}</span><span>当前：{benefit(weapon, levels, id)}</span></div>
    </div>)}</div>
  </aside>;
}
