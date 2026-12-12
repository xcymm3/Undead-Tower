import { UPGRADES, isExclusive, isSkillUpgrade, UPGRADE_IDS, levelLabel, upgradeMax, upgradePreview } from '../game/upgrades';
import type { UpgradeLevels, UpgradeId } from '../game/upgrades';
import type { WeaponId } from '../game/weapons';
import { UpgradeIcon } from './UpgradeIcon';
import { useHoverDetail } from './HoverDetail';

function benefit(weapon: WeaponId, levels: UpgradeLevels, id: UpgradeId) {
  const previous = { ...levels, [id]: 0, bonus: { ...levels.bonus, [id]: 0 } };
  return upgradePreview(weapon, previous, id, 'common', levels).map(metric => `${metric.label} ${metric.after.toFixed(metric.digits)} ${metric.unit}`).join(' · ');
}

export function BuildInventory({ weapon, levels, compact = false }: { weapon: WeaponId; levels: UpgradeLevels; compact?: boolean }) {
  const { show, hide, node } = useHoverDetail();
  const owned = UPGRADE_IDS.filter(id => levels[id] > 0);
  if (!owned.length) return null;
  return <aside className={`build-inventory ${compact ? 'compact' : ''}`} aria-label="本局构筑">
    <div className="build-heading"><span className="label">已获升级</span><small>{owned.length} 项</small></div>
    <div className="build-items">{owned.map(id => {
      const detail = <div className="hover-detail-body">
        <div className="hover-detail-head"><strong>{UPGRADES[id].name}</strong><span className="hover-rarity">{isExclusive(id) ? '专属' : '普通品质'}</span></div>
        <p className="hover-detail-level">{levelLabel(id, levels[id], upgradeMax(levels, id))}</p>
        {isSkillUpgrade(id) && <p className="hover-skill-tag">[技能] 影响本局技能效果</p>}
        <p className="hover-detail-text">{UPGRADES[id].detail}</p>
        <p className="hover-detail-now">当前：{benefit(weapon, levels, id)}</p>
      </div>;
      return <div className="build-item" key={id}>
        <button type="button" aria-label={`${UPGRADES[id].name} ${levelLabel(id, levels[id], upgradeMax(levels, id))}`}
          onMouseEnter={event => show(event.currentTarget, detail)} onMouseLeave={hide}
          onFocus={event => show(event.currentTarget, detail)} onBlur={hide}>
          <UpgradeIcon id={id} size={32} /><b>{levels[id]}</b><span className="build-item-name">{UPGRADES[id].name}</span>
        </button>
      </div>;
    })}</div>
    {node}
  </aside>;
}
