import { WEAPONS } from './weapons';
import type { WeaponDefinition, WeaponId } from './weapons';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export const RARITIES = {
  common: { label: '普通', weight: 55, multiplier: 1 },
  rare: { label: '稀有', weight: 25, multiplier: 1.5 },
  epic: { label: '史诗', weight: 15, multiplier: 2 },
  legendary: { label: '传说', weight: 5, multiplier: 3 },
} as const;
interface UpgradeDefinition { name: string; detail: string; max: number; weapon?: WeaponId; }
export const UPGRADES = {
  damage: { name: '强装药', detail: '基础伤害每层 +20%', max: Infinity },
  rate: { name: '轻快扳机', detail: '基础射速每层 +20%', max: Infinity },
  magazine: { name: '扩容弹匣', detail: '基础弹容每层 +20%', max: Infinity },
  reload: { name: '快速装填', detail: '装填速度每层 +20%', max: 4 },
  critical_chance: { name: '致命概率', detail: '暴击率每层 +10 个百分点，身体命中也可暴击', max: 10 },
  critical_damage: { name: '致命冲击', detail: '暴击伤害倍率每层 +0.5', max: Infinity },
  duration: { name: '[技能] 持久战术', detail: '技能持续时间每级增加基础值的 25%', max: Infinity },
  cooldown: { name: '[技能] 快速整备', detail: '每级增加 20% 技能冷却恢复速度', max: 4 },
  rifle_velocity: { name: '重型弹芯', detail: '步枪基础伤害每级 +80%', max: 3, weapon: 'rifle' },
  rifle_overload: { name: '[技能] 过载导轨', detail: '超载期间最终伤害每级 +110%', max: 3, weapon: 'rifle' },
  p90_dense: { name: '疾风枪机', detail: 'P90 基础射速每级 +200%', max: 3, weapon: 'p90' },
  p90_frost: { name: '[技能] 深度冻结', detail: '减速固定 70%，每级延长命中余效 5 秒', max: 3, weapon: 'p90' },
  pistol_match: { name: '军备竞赛', detail: '手枪基础弹容每级 +150%', max: 3, weapon: 'pistol' },
  pistol_partner: { name: '[技能] 孤高火力', detail: '双持期间爆头伤害每级 +200%', max: 3, weapon: 'pistol' },
  revolver_cylinder: { name: '长弹巢', detail: '每级基础弹容 +50%，装填速度 +30%（装填加成最多 +60%）', max: 3, weapon: 'revolver' },
  revolver_deadeye: { name: '[技能] 致命锁定', detail: '死眼期间每级暴击率 +30 个百分点、暴击倍率 +1', max: 3, weapon: 'revolver' },
  sniper_caliber: { name: '重径枪管', detail: '狙击基础伤害每级 +300%', max: 3, weapon: 'sniper' },
  sniper_pierce: { name: '[技能] 无限狙杀', detail: '技能期间每次开火后有 35% / 70% / 100% 概率回补 1 发', max: 3, weapon: 'sniper' },
} as const satisfies Record<string, UpgradeDefinition>;
export type UpgradeId = keyof typeof UPGRADES;
export type ChoiceQualities = Partial<Record<UpgradeId, Rarity>>;
export type UpgradeLevels = Record<UpgradeId, number> & { bonus?: Partial<Record<UpgradeId, number>> };
const power = (levels: UpgradeLevels, id: UpgradeId) => (levels[id] ?? 0) + (levels.bonus?.[id] ?? 0);
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];
export const freshLevels = (): UpgradeLevels => Object.fromEntries(UPGRADE_IDS.map(id => [id, 0])) as Record<UpgradeId, number>;
export const isExclusive = (id: UpgradeId) => 'weapon' in UPGRADES[id];
export function eligibleUpgrades(weapon: WeaponId) {
  return UPGRADE_IDS.filter(id => !('weapon' in UPGRADES[id]) || (UPGRADES[id] as UpgradeDefinition).weapon === weapon);
}
export function maxUpgradeCount(weapon: WeaponId) { return eligibleUpgrades(weapon).reduce((sum, id) => sum + UPGRADES[id].max, 0); }

/** All growth is computed from immutable base definitions; previews and combat use this function. */
export function weaponStats(weapon: WeaponId, levels: UpgradeLevels): WeaponDefinition {
  const base = WEAPONS.find(gun => gun.id === weapon)!;
  const damageBonus = weapon === 'rifle' ? .8 * levels.rifle_velocity : weapon === 'sniper' ? 3 * levels.sniper_caliber : 0;
  const magazineBonus = weapon === 'pistol' ? 1.5 * levels.pistol_match : weapon === 'revolver' ? .5 * levels.revolver_cylinder : 0;
  const speed = 1 + .2 * power(levels, 'rate') + (weapon === 'p90' ? 2 * levels.p90_dense : 0);
  const reloadSpeed = 1 + .2 * power(levels, 'reload') + (weapon === 'revolver' ? Math.min(.6, .3 * levels.revolver_cylinder) : 0);
  return { ...base, damage: base.damage * (1 + .2 * power(levels, 'damage') + damageBonus), headMultiplier: base.headMultiplier ?? 2,
    interval: base.interval / speed, fireDuration: base.fireDuration / speed,
    capacity: Math.round(base.capacity * (1 + .2 * power(levels, 'magazine') + magazineBonus)),
    reloadDuration: base.reloadDuration / reloadSpeed,
  };
}
// Compatibility for practice/legacy consumers; formal sessions always supply their weapon.
export const pistolStats = (levels: UpgradeLevels) => weaponStats('pistol', levels);

export const SKILLS = {
  rifle: { name: '弹药超载', detail: '限时不消耗弹匣，空匣也可激活', duration: 6, cooldown: 12, color: '#e8b260' },
  p90: { name: '霜冻弹幕', detail: '命中减速 70%，持续 5 秒，再次命中刷新', duration: 5, cooldown: 5, color: '#82cdd2' },
  pistol: { name: '双持连射', detail: '点射后主副手先后各打一发，各耗 1 发，伤害相同', duration: 8, cooldown: 16, color: '#e2c58d' },
  revolver: { name: '死眼锁定', detail: '辅助锁定可见目标，开火时射向锁定点', duration: 8, cooldown: 16, color: '#df9674' },
  sniper: { name: '贯穿弹', detail: '全额伤害贯穿沿途所有敌人，遇墙停止', duration: 8, cooldown: 16, color: '#adbbe5' },
} as const;
export interface SkillStats {
  duration: number; cooldown: number; damageMultiplier: number; criticalChanceBonus: number;
  slowFraction: number; slowDuration: number; headDamageMultiplier: number;
  ammoRefundChance: number;
}
export function skillStats(weapon: WeaponId, levels: UpgradeLevels): SkillStats {
  const base = SKILLS[weapon], cooldown = base.cooldown / (1 + .2 * power(levels, 'cooldown'));
  return { cooldown, duration: base.duration * (1 + .25 * power(levels, 'duration')),
    damageMultiplier: weapon === 'rifle' ? 1 + 1.1 * levels.rifle_overload : 1,
    criticalChanceBonus: weapon === 'revolver' ? 30 * levels.revolver_deadeye / 100 : 0,
    slowFraction: 0.7, slowDuration: 5 + 5 * levels.p90_frost,
    headDamageMultiplier: weapon === 'pistol' ? 1 + 2 * levels.pistol_partner : 1,
    ammoRefundChance: Math.min(1, .35 * levels.sniper_pierce),
  };
}

/** Independent from head location; legacy head levels never enter these formulas. */
export function criticalStats(weapon: WeaponId, levels: UpgradeLevels, active = false) {
  return {
    chance: Math.min(1, Math.max(0, .10 + .10 * power(levels, 'critical_chance') + (active ? skillStats(weapon, levels).criticalChanceBonus : 0))),
    multiplier: 1.5 + .5 * power(levels, 'critical_damage') + (active && weapon === 'revolver' ? levels.revolver_deadeye : 0),
  };
}

function available(weapon: WeaponId, levels: UpgradeLevels, id: UpgradeId) {
  if (levels[id] >= UPGRADES[id].max) return false;
  if (id === 'critical_chance') return criticalStats(weapon, levels).chance < 1;
  return true;
}

export function upgradeChoices(levels: UpgradeLevels, random: () => number, weapon: WeaponId = 'pistol'): UpgradeId[] {
  const pool = eligibleUpgrades(weapon).filter(id => available(weapon, levels, id));
  const choices: UpgradeId[] = [];
  while (choices.length < 3 && pool.length) {
    const weights = pool.map(id => isExclusive(id) ? 1 : 2);
    let roll = random() * weights.reduce((sum, w) => sum + w, 0);
    const drawn = weights.findIndex(weight => (roll -= weight) < 0);
    const index = drawn < 0 ? pool.length - 1 : drawn;
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

export function rollQualities(choices: readonly UpgradeId[], random: () => number): ChoiceQualities {
  const qualities: ChoiceQualities = {};
  for (const id of choices) {
    if (isExclusive(id)) { qualities[id] = 'legendary'; continue; }
    let roll = random() * 100;
    qualities[id] = (Object.keys(RARITIES) as Rarity[]).find(r => (roll -= RARITIES[r].weight) < 0) ?? 'legendary';
  }
  return qualities;
}

function upgraded(levels: UpgradeLevels, id: UpgradeId, rarity: Rarity): UpgradeLevels {
  const next = { ...levels, [id]: levels[id] + 1 };
  const extra = isExclusive(id) ? 0 : RARITIES[rarity].multiplier - 1;
  if (extra) next.bonus = { ...levels.bonus, [id]: (levels.bonus?.[id] ?? 0) + extra };
  return next;
}

export function applyUpgrade(weapon: WeaponId, levels: UpgradeLevels, choices: readonly UpgradeId[], id: UpgradeId, qualities: ChoiceQualities = {}): UpgradeLevels | null {
  if (!choices.includes(id) || !eligibleUpgrades(weapon).includes(id) || !available(weapon, levels, id)) return null;
  return upgraded(levels, id, qualities[id] ?? 'common');
}

export function levelLabel(id: UpgradeId, count: number) {
  return Number.isFinite(UPGRADES[id].max) ? `${count} / ${UPGRADES[id].max} 级` : `${count} 级`;
}

interface PreviewMetric { label: string; before: number; after: number; digits: number; unit: string; }
export function upgradePreview(weapon: WeaponId, levels: UpgradeLevels, id: UpgradeId, rarity: Rarity = 'common', next = upgraded(levels, id, rarity)): PreviewMetric[] {
  const a = weaponStats(weapon, levels), b = weaponStats(weapon, next), sa = skillStats(weapon, levels), sb = skillStats(weapon, next);
  const ca = criticalStats(weapon, levels), cb = criticalStats(weapon, next);
  const metrics: PreviewMetric[] = [];
  const add = (label: string, before: number, after: number, digits: number, unit: string) => { if (Math.abs(after - before) > 1e-8) metrics.push({ label, before, after, digits, unit }); };
  add('伤害', a.damage, b.damage, 1, ''); add('射速', 1 / a.interval, 1 / b.interval, 2, '发/秒');
  add('弹容', a.capacity, b.capacity, 0, '发'); add('单次装填', a.reloadDuration, b.reloadDuration, 2, '秒');
  add('暴击率', ca.chance * 100, cb.chance * 100, 0, '%'); add('暴击伤害', ca.multiplier, cb.multiplier, 2, '倍');
  add('持续', sa.duration, sb.duration, 1, '秒'); add('冷却', sa.cooldown, sb.cooldown, 1, '秒');
  if (weapon === 'rifle') add('超载伤害', sa.damageMultiplier, sb.damageMultiplier, 2, '倍');
  if (weapon === 'p90') { add('减速', sa.slowFraction * 100, sb.slowFraction * 100, 0, '%'); add('余效', sa.slowDuration, sb.slowDuration, 1, '秒'); }
  if (weapon === 'pistol') add('技能爆头倍率', (a.headMultiplier ?? 2) * sa.headDamageMultiplier, (b.headMultiplier ?? 2) * sb.headDamageMultiplier, 2, '倍');
  if (weapon === 'revolver' && id === 'revolver_deadeye') {
    add('死眼暴击率', criticalStats(weapon, levels, true).chance * 100, criticalStats(weapon, next, true).chance * 100, 0, '%');
    add('死眼暴击倍率', criticalStats(weapon, levels, true).multiplier, criticalStats(weapon, next, true).multiplier, 2, '倍');
  }
  if (weapon === 'sniper') add('开火回弹率', sa.ammoRefundChance * 100, sb.ammoRefundChance * 100, 0, '%');
  return metrics;
}
