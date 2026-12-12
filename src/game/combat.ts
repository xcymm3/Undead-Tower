import type { Encounter } from './encounter';
import type { Firearm } from './firearm';
import type { WeaponDefinition, WeaponId } from './weapons';
import { LIGHTNING_DAMAGE_PERCENT } from './config';
import { skillStats, criticalStats, REAPER_EXTRA_TARGETS,
  FREEZE_DURATION, DOUBLE_LIGHTNING_CHANCE, WARLORD_BASE_RADIUS, WARLORD_RADIUS_PER_AMMO, WARLORD_RADIUS_CAP,
  BURN_DAMAGE_PER_LEVEL, CHAIN_CHANCE_PER_LEVEL, BLACKHOLE_RATE_PER_KILL, WHITEHOLE_DAMAGE_PER_LEVEL,
  HOT_STRIKE_PER_LEVEL, LASER_DAMAGE_SHARE, STORM_CAP_PERCENT, STORM_PER_HIT_PERCENT, LASER_NANO_PER_LEVEL, MARKSMAN_DAMAGE_SHARE, upgradePower } from './upgrades';
import { seededRandom } from './geometry';
import type { UpgradeLevels, SkillStats } from './upgrades';

export interface ShotContext {
  weapon: WeaponDefinition; skill: SkillStats; active: boolean; targetLimit: number;
  criticalMultiplier: number; projectiles: readonly boolean[];
  /** 这一发子弹的暴击概率，追加子弹要用它各自重掷。 */
  chance: number;
  /** 开火时的升级配置：命中阶段还要据此计算条件类专属。 */
  levels: UpgradeLevels;
  /** 通用技能乘区的加成之和（未含 1）：纯净射击 / 蓄势待发 / 强力射击，多个相加。 */
  genericBonus: number;
  /** 特殊技能乘区（多个相乘）：杀戮时刻 / 限时狂热 / 白洞吞噬 / 狂风骤雨。 */
  specialScale: number;
  /** 步枪「超载暴击」在开火时就摇好，命中时直接用。 */
  overcharge: boolean;
}
export const criticalRandom = (seed: number) => seededRandom(seed ^ 0x6c8e9cf5);
const levelOf = (levels: UpgradeLevels, id: string) => (levels as unknown as Record<string, number>)[id] ?? 0;
/** 死神之枪：弹容锁 1、必定暴击、伤害 +200%（命中阶段与暴击统计都要用）。 */
export const hasReaper = (levels: UpgradeLevels) => levelOf(levels, 'revolver_reaper') > 0;
/**
 * 一条射线最多结算几个敌人。
 *
 * 只有狙击技能期间穿透不设上限；其余武器（包括死神之枪）一枪一个——
 * 死神之枪的额外子弹是自己索敌的独立弹道，不走同一条射线。
 */
export function targetLimitFor(weapon: WeaponId, active: boolean): number {
  return active && weapon === 'sniper' ? Infinity : 1;
}

/**
 * 死神之枪的追加子弹：沿用主弹道的倍率与加成，只重掷一次暴击。
 * 每发追加子弹都是一次独立判定，打出的伤害与主弹道同源。
 */
export function followUpShot(shot: ShotContext, random: () => number): ShotContext {
  return { ...shot, targetLimit: 1, projectiles: [random() < shot.chance] };
}

/**
 * 自动索敌：从候选里挑最近的若干个敌人，已经吃过后继子弹的目标直接排除，
 * 保证 3 发追加子弹不会重复打同一只僵尸。距离相同时按 id 排，结果稳定。
 */
export function nearestUnhit<T extends { id: number }>(
  candidates: readonly T[], hit: ReadonlySet<number>, distance: (target: T) => number, count: number,
): T[] {
  return candidates
    .filter(target => !hit.has(target.id))
    .sort((a, b) => distance(a) - distance(b) || a.id - b.id)
    .slice(0, Math.max(0, count));
}
/**
 * 最终正义：换弹后 2 秒内的每一发都必定暴击，并按每级 +2 倍抬暴击倍率。
 * 返回的是增量而不是总倍率；窗口本身由 Game 计时，见 JUSTICE_WINDOW_SECONDS。
 */
export function justiceBonus(weapon: WeaponId, levels: UpgradeLevels) {
  const level = weapon === 'revolver' ? levelOf(levels, 'revolver_justice') : 0;
  // 换弹后的窗口内必定暴击，再按级数抬暴击伤害（每级 +2 倍）。
  return level > 0 ? { chance: 1, multiplier: 2 * level } : { chance: 0, multiplier: 0 };
}
export interface ShotOptions { genericBonus?: number; specialScale?: number; justice?: boolean; }
/** 最终正义的有效窗口：换弹完成后 2 秒内（含开局满弹匣的那一刻）。 */
export const JUSTICE_WINDOW_SECONDS = 2;
/** 窗口按游戏时钟递减，到 0 就不再吃加成。 */
export const justiceWindowAfter = (remaining: number, delta: number) => Math.max(0, remaining - delta);
/** One roll per emitted ray, including misses; penetration never rolls again. */
export function createShot(weapon: WeaponDefinition, levels: UpgradeLevels, active: boolean, random: () => number, options: ShotOptions = {}): ShotContext {
  const critical = criticalStats(weapon.id, levels, active);
  // 最终正义：换弹后 2 秒内的每一发都必定暴击，并把暴击倍率按级数抬高。
  const justice = options.justice ? justiceBonus(weapon.id, levels) : { chance: 0, multiplier: 0 };
  // 暴击率超过 100% 的部分不再浪费，转成「超载暴击率」：必定暴击 + 额外一次翻倍机会。
  const rawChance = critical.chance + justice.chance;
  // 死神之枪不再锁暴击率：伤害倍率（+300%）在 weaponStats 里，暴击仍按正常概率判。
  const chance = Math.min(1, Math.max(0, rawChance));
  const overchargeChance = weapon.id === 'rifle' && levelOf(levels, 'rifle_overcharge') > 0 ? Math.max(0, rawChance - 1) : 0;
  const targetLimit = targetLimitFor(weapon.id, active);
  return { weapon, skill: skillStats(weapon.id, levels), active, targetLimit, chance,
    criticalMultiplier: critical.multiplier + justice.multiplier,
    levels, overcharge: overchargeChance > 0 && random() < overchargeChance,
    genericBonus: options.genericBonus ?? 0,
    specialScale: options.specialScale ?? 1,
    projectiles: Array.from({ length: projectileCount(weapon.id, active, levels) }, () => random() < chance) };
}
/** Intersections must be distance sorted. A world hit ends the ray even during penetration. */
export function projectileHits<T>(hits: readonly T[], decode: (hit: T) => { id: number } | null, maximum: number): T[] {
  const selected: T[] = [], seen = new Set<number>();
  for (const hit of hits) {
    const target = decode(hit);
    if (!target) { selected.push(hit); break; }
    if (seen.has(target.id)) continue;
    selected.push(hit); seen.add(target.id);
    if (seen.size >= maximum) break;
  }
  return selected;
}
/**
 * 一次扣扳机射出几发子弹（各自一条弹道、各自一次暴击判定）。
 *
 * 倾泻火力把双枪扩成四枪：左右各两把、四把同时开火，所以每次扣扳机出四发。
 * 其余武器都是一发。
 */
export function projectileCount(weapon: WeaponId, active: boolean, levels?: UpgradeLevels) {
  // 倾泻火力：四把枪各打一发，四条弹道分别从四个枪口出发。
  if (weapon === 'pistol' && active && levels && levelOf(levels, 'pistol_barrage') > 0) return 4;
  return 1;
}

/** 倾泻火力：手枪技能期间每发消耗四倍子弹（四把枪同时开火）。 */
export function ammoCostPerShot(weapon: WeaponId, levels: UpgradeLevels, active: boolean): number {
  return active && weapon === 'pistol' && levelOf(levels, 'pistol_barrage') > 0 ? 4 : 1;
}

/** 双重闪电：每级「再劈一次」的概率（30 / 60 / 90%）。 */
export function doubleLightningChance(level: number) {
  if (!(level > 0)) return 0;
  return DOUBLE_LIGHTNING_CHANCE[Math.min(DOUBLE_LIGHTNING_CHANCE.length, Math.floor(level)) - 1] ?? 0;
}

/** 战争之王的爆炸半径：固定基础值，不再随备弹增长。 */
export function warlordRadius(_ammo: number) {
  return WARLORD_BASE_RADIUS;
}

/** 爆燃弹药：爆炸范围每级 +50%。 */
export function burnRadiusScale(level: number) {
  return 1 + 0.5 * Math.max(0, level);
}

/** 战争之王：当前弹匣每剩 1 发，爆炸伤害 +10%。 */
export function warlordDamageScale(ammo: number) {
  return 1 + 0.1 * Math.max(0, ammo);
}

/** 爆炸伤害：按触发它的那一发武器伤害算，烧尽一切每级 +100%。 */
/**
 * 爆炸伤害。
 *
 * 爆燃弹药的倍率已经并进单发伤害（见 hitWithShot 的特殊技能乘区），
 * 所以爆炸直接吃「已经加强过的单发伤害」，不能再乘一次，否则是平方。
 */
export function explosionDamage(baseDamage: number) {
  return Math.max(0, baseDamage);
}

/** 连锁反应：击杀就按概率触发基础半径爆炸，不再要求技能期间。 */
export function chainChance(level: number) {
  return Math.min(1, CHAIN_CHANCE_PER_LEVEL * Math.max(0, level));
}

/** 激光形态的伤害占比：激光穿透 20%，百步穿杨形态 100%；纳米科技再按级加成。 */
export function laserShare(levels: UpgradeLevels, marksman: boolean) {
  // 百步穿杨的红色超载形态按一次完整狙击伤害结算（每 0.1 秒一次），激光穿透按 20% 起。
  const base = marksman ? MARKSMAN_DAMAGE_SHARE : LASER_DAMAGE_SHARE;
  return base * (1 + LASER_NANO_PER_LEVEL * levelOf(levels, 'sniper_nano'));
}

/**
 * 激光的额外增伤。
 *
 * 激光不爆头、不暴击，但和其它子弹一样吃「趁热打铁」这类瞄准状态增伤：
 * 打燃烧中的目标按级数加成。其它通用增伤（蓄势待发 / 纯净射击 / 强力射击）
 * 在 Game.genericDamageScale 里，由 laserStrike 一并乘上去。
 */
export function laserBonusScale(levels: UpgradeLevels, burning: boolean) {
  const hotStrike = upgradePower(levels, 'hot_strike');
  return burning && hotStrike > 0 ? 1 + HOT_STRIKE_PER_LEVEL * hotStrike : 1;
}

/** 黑洞 / 白洞吞噬的累计收益：攻速倍率与伤害倍率。 */
export function swallowBonuses(levels: UpgradeLevels, swallowed: number) {
  const count = Math.max(0, Math.floor(swallowed));
  return {
    rate: 1 + BLACKHOLE_RATE_PER_KILL * count,
    damage: 1 + WHITEHOLE_DAMAGE_PER_LEVEL * levelOf(levels, 'revolver_whitehole') * count,
  };
}

/** 落雷伤害倍率：双重闪电让它翻倍（百分比部分一起翻）。 */
export function lightningScale(levels: UpgradeLevels) {
  return levelOf(levels, 'rifle_double') > 0 ? 2 : 1;
}

/**
 * 穿心射击：同一发子弹每多穿透一个敌人，伤害再 +20%×等级。
 *
 * 例：穿透 3 名敌人、1 级时，三名敌人分别吃 100% / 120% / 140%。
 * 第一个目标是直接命中，从第 2 个起才递增（index 从 0 开始）。
 */
export function frenzyScale(level: number, index: number): number {
  return level > 0 ? 1 + 0.2 * level * Math.max(0, index) : 1;
}

/** 以暴制暴：穿透每多穿一个目标，后续伤害再衰减 50%。 */
export function penetrationScale(level: number, index: number): number {
  return level > 0 ? 0.5 ** Math.max(0, index) : 1;
}

/** 限时狂热：一条射线上的第 1 个目标是直接命中，只有第 2 个起才算「穿透命中」。 */
export function pierceHitCount(contacts: number): number {
  return Math.max(0, Math.floor(contacts) - 1);
}

/**
 * 杀戮时刻：技能期间每击杀一只僵尸叠一层，每层 +20%×等级，上限 200%×等级。
 * 抽成纯函数，游戏循环与测试共用同一套数字。
 *
 * 加成在 10 次击杀封顶（1 + 0.2×等级×10 = 1 + 2×等级），
 * 「枪身由红转金」用的是同一个进度，所以两处永远同步。
 */
export const SLAUGHTER_FULL_STACKS = 10;
export function slaughterBonus(level: number, kills: number): number {
  if (!(level > 0)) return 1;
  return 1 + Math.min(2 * level, 0.2 * level * Math.max(0, kills));
}

/** 狂风骤雨：连续命中同一目标每层 +5%，封顶 +2000%。 */
export function stormScale(level: number, hits: number): number {
  if (!(level > 0)) return 1;
  return 1 + Math.min(STORM_PER_HIT_PERCENT * Math.max(0, hits), STORM_CAP_PERCENT);
}

/**
 * 狂风骤雨的枪声音高：连击越高越尖，同一只僵尸被打得越久声音越往上走。
 * 上限约 2.2 倍，避免连击几十层时变成刺耳的尖叫。
 */
export function stormPitch(level: number, hits: number): number {
  if (!(level > 0)) return 1;
  return 1 + Math.min(1.2, 0.08 * Math.max(0, hits));
}

/**
 * 越战越勇：技能开启后每满 1 秒，伤害 +50%，最多 +500%。
 * 属于特殊技能乘区，由 Game 在开火时乘进 specialScale。
 */
export const PISTOL_RAMP_PER_SECOND = 0.5;
export const PISTOL_RAMP_CAP = 5;
export function pistolRampScale(level: number, seconds: number) {
  if (!(level > 0)) return 1;
  // 「每过 1 秒」按整秒阶梯：0~0.99 秒没有加成，1 秒起 +50%，10 秒封顶 +500%。
  const steps = Math.min(PISTOL_RAMP_CAP / PISTOL_RAMP_PER_SECOND, Math.floor(Math.max(0, seconds)));
  return 1 + PISTOL_RAMP_PER_SECOND * steps;
}

export function hitWithShot(encounter: Encounter, shot: ShotContext, id: number, head: boolean, hand = 0, hitScale = 1) {
  const { weapon, skill, active, levels } = shot;
  const headMultiplier = weapon.headMultiplier ?? 2;
  const critical = shot.projectiles[hand] === true;
  const multiplier = active ? skill.damageMultiplier : 1;
  // 倾泻火力：技能期间爆头 +600%。技能爆头加成不再来自旧的专属项。
  const barrage = active && weapon.id === 'pistol' && levelOf(levels, 'pistol_barrage') > 0;
  const headshot = head ? headMultiplier * (barrage ? 7 : 1) : 1;
  // 惩戒降临：只要这一发暴击就落雷（打身体也算，不再要求爆头），额外按目标最大生命 5% 追加（没有固定段）。
  const lightning = weapon.id === 'rifle' && critical && levelOf(levels, 'rifle_rhythm') > 0;
  // 暴击倍率：超载暴击把倍率再翻一倍。
  let critMultiplier = shot.criticalMultiplier;
  if (critical && shot.overcharge) critMultiplier *= 2;
  // 冰雪之怒：打减速中的僵尸额外 +200%/级。
  const target = encounter.zombies.find(zombie => zombie.id === id);
  const slowed = (target?.slowRemaining ?? 0) > 0;
  // 怒火要把冰冻也算进来；但极寒领域的「命中减速目标就冻住」不能吃冰冻，
  // 否则冻住的敌人每次被打中都会刷新冻结，变成永久控制。
  const chilled = slowed || (target?.frozenRemaining ?? 0) > 0;
  const wrath = weapon.id === 'p90' ? levelOf(levels, 'p90_wrath') : 0;
  // 趁热打铁：打燃烧中的敌人额外增伤（通用升级，任何武器都吃）。
  // 通用升级的有效等级要含品质带来的 bonus，所以用 upgradePower 而不是裸等级。
  const hotStrike = upgradePower(levels, 'hot_strike');
  const burning = (target?.burnRemaining ?? 0) > 0;
  // 舞王免疫百分比部分：闪电打在它身上只剩固定值。
  const lightningPercent = lightning && target && !target.boss ? target.maxHealth * LIGHTNING_DAMAGE_PERCENT : 0;
  // 乘区结构（从内到外）：
  //   面板 → 爆头 → 暴击 → 通用技能乘区（多个相加）→ 特殊技能乘区（多个相乘）→ 特殊减伤
  // 通用：纯净射击 / 蓄势待发 / 强力射击 / 趁热打铁，各自 +X% 直接相加。
  const generic = 1 + shot.genericBonus + (burning && hotStrike ? HOT_STRIKE_PER_LEVEL * hotStrike : 0);
  // 特殊：杀戮时刻 / 限时狂热 / 白洞吞噬 / 狂风骤雨（开火时算好）与冰雪之怒（逐目标判定）相乘。
  const special = shot.specialScale * (chilled && wrath ? 1 + 2 * wrath : 1);
  const damage = weapon.damage * multiplier * headshot * (critical ? critMultiplier : 1)
    * generic * special * hitScale
    + (lightning ? lightningScale(levels) * lightningPercent : 0);
  // 极寒领域的冰冻由 Game 在命中阶段处理（要读技能剩余时间，持续到技能结束）。
  const result = encounter.hit(id, head, damage);
  if (!result) return null;
  // 超载暴击：这次暴击吃到了「超过 100% 的暴击率」那一层，HUD 要换成红色准星。
  // 致命节奏：这一击触发了闪电，战斗层据此在天上拉一道雷。
  // shotDamage：这一发在扣护甲之前算出来的伤害值。爆炸类效果要用它，
  // 这样爆炸才会跟随暴击、爆头、技能倍率与各种叠加，而不是只按武器面板算。
  return { ...result, critical, overcharge: critical && shot.overcharge, lightning, shotDamage: damage };
}

export function finishShot(shot: ShotContext, gun: Firearm, random: () => number) {
  if (shot.active && shot.weapon.id === 'sniper' && shot.skill.ammoRefundChance > 0 && random() < shot.skill.ammoRefundChance) {
    gun.ammo = Math.min(gun.definition.capacity, gun.ammo + 1);
  }
  // 时来运转：手枪每次开火按概率直接补满。
  const luck = shot.weapon.id === 'pistol' ? 0.01 * levelOf(shot.levels, 'pistol_luck') : 0;
  if (luck > 0 && random() < luck) gun.ammo = gun.definition.capacity;
}
