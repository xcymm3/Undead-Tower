import { Fragment, useState } from 'react';
import { RARITIES, UPGRADES, UPGRADE_IDS, isPendingUpgrade, upgradePreview, freshLevels, formatMetricValue, isExclusive, upgradeRarity, type Rarity, type UpgradeId } from '../game/upgrades';
import { UpgradeIcon } from './UpgradeIcon';
import { WEAPONS } from '../game/weapons';
import type { WeaponId } from '../game/weapons';

/**
 * 通用升级能滚到的品质。传奇档已经不参与通用升级的抽取，图鉴里也不再列出来，
 * 否则会出现「图鉴写了传奇，实战永远抽不到」的误导。
 */
const LADDER: Rarity[] = ['common', 'rare', 'epic'];

/** 数值一律写成「当前 → 升级后」，与局内卡片同一套格式。 */
const formatMetric = (metric: { label: string; before: number; after: number; digits: number; unit: string }) =>
  `${metric.label} ${formatMetricValue(metric.before, metric.digits)} → ${formatMetricValue(metric.after, metric.digits)}${metric.unit}`;

/**
 * 升级图鉴：与怪物页同一套排版——左侧列表（可滑动）、右侧详情。
 *
 * 这里列的是**全部**升级：五把枪的专属 + 通用，不只当前这把枪。
 * 只显示本枪专属时，玩家一直用步枪就永远看不到左轮、狙击那些条目，
 * 图鉴也就失去了「还没抽到什么」的意义。
 * 已解锁（真的选过一次）的排前面，未解锁的排后面、只写名字与所属武器，不给数值。
 */
export function UpgradeDex({ upgrades, weapon }: { upgrades: UpgradeId[]; weapon: WeaponId }) {
  const [picked, setPicked] = useState<UpgradeId | null>(null);
  // 全部可抽升级（排除尚未接入的条目），按武器分组：每组都先列已解锁的。
  // 分组标题是必需的——42 条平铺在一起时，第一屏全是步枪，玩家会以为图鉴只有步枪。
  const pool = UPGRADE_IDS.filter(id => !isPendingUpgrade(id));
  const groups = [
    // 通用升级置顶：所有枪共用，先看到它再往下翻各枪专属。
    { key: 'general', label: '通用', ids: pool.filter(id => !UPGRADES[id].weapon) },
    ...WEAPONS.map(gun => ({ key: gun.id as string, label: gun.label, ids: pool.filter(id => UPGRADES[id].weapon === gun.id) })),
  ].map(group => ({
    ...group,
    ids: [...group.ids.filter(id => upgrades.includes(id)), ...group.ids.filter(id => !upgrades.includes(id))],
  })).filter(group => group.ids.length > 0);
  const list: UpgradeId[] = groups.flatMap(group => group.ids);
  const active = picked && list.includes(picked) ? picked : list[0];
  const unlocked = upgrades.includes(active);
  const definition = UPGRADES[active];
  const exclusive = isExclusive(active);
  const rarity = upgradeRarity(active);
  // 图鉴从「还没选过」的状态起算，所以每档数值读起来就是第一次选它时的 当前 → 升级后。
  // 专属条目必须按它自己的那把枪算：否则拿着一把步枪翻左轮专属，弹容之类的数值会整条消失。
  const previewWeapon = definition.weapon ?? weapon;
  const preview = (rarity: Rarity) => {
    const metrics = upgradePreview(previewWeapon, freshLevels(), active, rarity).map(formatMetric);
    return metrics.length ? metrics : ['该武器不适用'];
  };

  return <div className="bestiary-layout upgrade-dex-layout">
    <div className="upgrade-dex-list" role="listbox" aria-label="全部升级">
      {groups.map(group => <Fragment key={group.key}>
        <div className="upgrade-dex-group" role="presentation">{group.label}</div>
        {group.ids.map(id => {
        const item = UPGRADES[id];
        const isActive = id === active;
        const seen = upgrades.includes(id);
        // 未解锁的条目只留名字：品质与数值等真的抽到过一次再显示。
        return <button key={id} type="button" role="option" aria-selected={isActive}
          data-testid={`dex-upgrade-${id}`}
          className={`upgrade-dex-slot ${isActive ? 'is-active' : ''} ${seen ? '' : 'is-locked'} ${seen && isExclusive(id) ? `is-exclusive rarity-${upgradeRarity(id) ?? 'epic'}` : ''}`}
          onClick={() => setPicked(id)}>
          <span className="upgrade-dex-slot-name">{item.name}</span>
          {/* 已解锁写明品质；未解锁也要标出是哪把枪的专属，否则混在一起看不出归属。 */}
          <small>{seen
            ? `${upgradeRarity(id) ? RARITIES[upgradeRarity(id)!].label : '通用'}${item.skill ? ' · 技能' : ''}`
            : item.weapon ? '专属' : '通用'}</small>
        </button>;
        })}
      </Fragment>)}
    </div>
    <div className="upgrade-dex-detail">
      <div className="upgrade-dex-head">
        <UpgradeIcon id={active} size={64} />
        <div className="bestiary-detail-head">
        <h3>{definition.name}</h3>
        <span className={unlocked && exclusive ? `is-exclusive rarity-${rarity ?? 'epic'}` : ''}>
          {!unlocked ? '未解锁' : rarity ? RARITIES[rarity].label : '通用'}{unlocked && definition.skill ? ' · 技能' : ''}
        </span>
        </div>
      </div>
      {unlocked ? <>
        <p className="upgrade-dex-note">{definition.detail}</p>
        {definition.pending && <p className="upgrade-dex-locked">条件机制尚未接入，这条暂不进入三选一。</p>}
        {/* 通用升级按普通 / 稀有 / 史诗三档列数值；专属只有一档，每条数值单独一行。 */}
        <ul className="upgrade-dex-values">
          {exclusive
            ? preview(rarity ?? 'epic').map(text =>
              <li key={text} className={`is-single rarity-${rarity ?? 'epic'}`}><span>{text}</span></li>)
            : LADDER.map(rarity => <li key={rarity} className={`rarity-${rarity}`}>
              <b>{RARITIES[rarity].label}</b>
              <span>{preview(rarity).join(' · ')}</span>
            </li>)}
        </ul>
        {!exclusive && <p className="upgrade-dex-locked is-hint">通用升级的品质在抽取时随机决定，图中三档效果对应抽到的普通 / 稀有 / 史诗。</p>}
      </> : <p className="upgrade-dex-locked">未解锁：在战斗中选到一次该升级后，这里会写出它的数值与品质。</p>}
    </div>
  </div>;
}
