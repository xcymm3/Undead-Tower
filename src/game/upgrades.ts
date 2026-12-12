import { WEAPONS } from './weapons';
import type { WeaponDefinition, WeaponId } from './weapons';
import data from '../../configs/upgrades.json';
import { LIGHTNING_DAMAGE_PERCENT, THUNDER_DAMAGE_PERCENT, THUNDER_DURATION_SCALE } from './config';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export interface RarityDefinition { label: string; weight: number; multiplier: number; }
/** 品质权重与每级额外加成（multiplier - 1）来自 configs/upgrades.json。 */
export const RARITIES = data.rarities as unknown as Record<Rarity, RarityDefinition>;

export interface UpgradeDefinition { name: string; detail: string; max: number; weapon?: WeaponId; skill?: true; rarity?: Rarity; pending?: boolean; requires?: UpgradeId[]; }

/** 升级条目的固定顺序，决定抽取权重与面板展示顺序。 */
export const UPGRADE_IDS = [
  'damage', 'rate', 'magazine', 'reload', 'critical_chance', 'critical_damage', 'duration', 'cooldown',
  'charge_shot', 'burn_soul', 'pure_shot', 'hot_strike', 'sturdy', 'vigor_shot',
  'bloodlust', 'undying', 'inhuman', 'burn_all',
  'rifle_rhythm', 'rifle_thunder', 'rifle_double', 'rifle_endless', 'rifle_slaughter', 'rifle_core', 'rifle_overcharge',
  'p90_storm', 'p90_frostfield', 'p90_deepfreeze', 'p90_spread', 'p90_chill', 'p90_bolt', 'p90_wrath',
  'pistol_warlord', 'pistol_burn', 'pistol_chain', 'pistol_barrage', 'pistol_momentum', 'pistol_armsrace', 'pistol_luck',
  'revolver_reaper', 'revolver_blackhole', 'revolver_whitehole', 'revolver_giant', 'revolver_lock', 'revolver_draw', 'revolver_justice',
  'sniper_retaliate', 'sniper_laser', 'sniper_nano', 'sniper_marksman', 'sniper_endless', 'sniper_barrel', 'sniper_frenzy',
] as const;
export type UpgradeId = typeof UPGRADE_IDS[number];

interface RawUpgradeDefinition { name: string; detail: string; max: number; weapon: string; skill: boolean; rarity: string; pending: boolean; requires?: string[]; }
const rawDefinitions = data.definitions as unknown as Record<UpgradeId, RawUpgradeDefinition>;
/** max 为负数表示不限级；weapon 为空表示通用升级；requires 是前置，任一满足即可出现。 */
export const UPGRADES = Object.fromEntries(UPGRADE_IDS.map(id => {
  const raw = rawDefinitions[id];
  const entry: UpgradeDefinition = { name: raw.name, detail: raw.detail, max: raw.max < 0 ? Infinity : raw.max };
  if (raw.weapon) {
    entry.weapon = raw.weapon as WeaponId;
    // 品质由等级上限决定，不采信配置里的字面值：能升到 2 级以上的是传奇，只能升一级的是神话。
    // 这样把某条专属的上限从 3 改成 1 时，稀有度会自动跟着变成神话。
    entry.rarity = entry.max > 1 ? 'legendary' : 'mythic';
  } else if (raw.rarity === 'legendary') {
    // 通用升级里的传奇档：抽到时品质固定为传奇、只出一级，权重另算（见 drawWeighted）。
    entry.rarity = 'legendary';
  }
  if (raw.skill) entry.skill = true;
  if (raw.requires?.length) entry.requires = raw.requires as UpgradeId[];
  // 条件机制还没接上的条目先不进抽取池，避免抽到一张不生效的卡。
  if (raw.pending) entry.pending = true;
  return [id, entry] as const;
})) as Record<UpgradeId, UpgradeDefinition>;

export type ChoiceQualities = Partial<Record<UpgradeId, Rarity>>;
export type UpgradeLevels = Record<UpgradeId, number> & { bonus?: Partial<Record<UpgradeId, number>> };
/** 每级加成系数集中在 configs/upgrades.json 的 bonuses 下。 */
const B = data.bonuses;

/**
 * 临时调试开关（`configs/upgrades.json` 的 `debug` 段），用于手动试玩：
 *
 * - `lockCriticalChance`：把所有武器的暴击率下限抬到 100%，方便观察暴击/超载表现。
 *   正式配置里必须是 false，否则调低 `bonuses.baseCriticalChance` 也不会生效——
 *   单测会直接读配置文件的这个字段来钉住它（`tests/setup.ts` 关的是内存里的副本）。
 */
interface DebugFlags { lockCriticalChance: boolean; }
const rawDebug = (data as unknown as { debug?: Partial<DebugFlags> }).debug ?? {};
let debugFlags: DebugFlags = {
  lockCriticalChance: rawDebug.lockCriticalChance === true,
};
/** 只给测试与调试入口用：临时改写调试开关。 */
export function setDebugOverrides(next: Partial<DebugFlags>) { debugFlags = { ...debugFlags, ...next }; }
export function debugOverrides(): DebugFlags { return { ...debugFlags }; }
/** 惩戒降临：暴击时从天上劈下的闪电（打身体也算），固定伤害，不吃暴击倍率与爆头倍率。 */
export const RHYTHM_LIGHTNING_PERCENT = LIGHTNING_DAMAGE_PERCENT;
/** 雷霆领域：技能期每秒落雷数，与单道闪电的固定伤害。 */
export const THUNDER_STRIKES_PER_SECOND = B.thunderStrikesPerSecond;
export const THUNDER_DAMAGE = B.thunderDamage;
/** 双重闪电：每级「再劈一次」的概率。 */
export const DOUBLE_LIGHTNING_CHANCE = B.doubleLightningChance;
/** 冰冻相关：持续时间、冰冻三尺每级每秒伤害、冰雪蔓延的命中数与目标数。 */
export const FREEZE_DURATION = B.freezeDuration;
export const FREEZE_BURN_PER_LEVEL = B.freezeBurnPerLevel;
export const SPREAD_HITS_REQUIRED = B.spreadHitsRequired;
export const SPREAD_FREEZE_TARGETS = B.spreadFreezeTargets;
/** 战争之王：蓄爆间隔、基础半径、每发备弹的半径加成与上限。 */
export const WARLORD_INTERVAL = B.warlordInterval;
export const WARLORD_BASE_RADIUS = B.warlordBaseRadius;
export const WARLORD_RADIUS_PER_AMMO = B.warlordRadiusPerAmmo;
export const WARLORD_RADIUS_CAP = B.warlordRadiusCap;
/** 烧尽一切：每级爆炸伤害加成；连锁反应：每级击杀触发爆炸的概率。 */
export const BURN_DAMAGE_PER_LEVEL = B.burnDamagePerLevel;
/** 狂风骤雨的增伤上限：+2000%（封顶倍率 ×21）。 */
export const STORM_CAP_PERCENT = B.stormCapPercent;
export const STORM_PER_HIT_PERCENT = B.stormPerHitPercent;
/** 寒冷刺骨：每级让减速强度 +20%。 */
export const CHILL_SLOW_PER_LEVEL = B.chillSlowPerLevel;
/** 冰冻三尺：新冻结触发时按最大生命的比例结算（5%/级）。 */
export const DEEPFREEZE_PERCENT = B.deepfreezePercent;
/** 冰雪蔓延：减速最近 5 个未被控制的敌人。 */
export const SPREAD_SLOW_TARGETS = B.spreadSlowTargets;
/** 通用新机制：蓄势待发、燃烧、纯净射击、回血、体魄、强力射击、不屈不挠。 */
export const CHARGE_DAMAGE_PER_LEVEL = B.chargeDamagePerLevel;
export const BURN_MAX_HP_PER_SECOND = B.burnMaxHpPerSecond;
/** 燃烧之魂的每秒伤害上限：30% 最大生命，升到上限后这张卡不再出现。 */
export const BURN_MAX_HP_CAP = 0.3;
/** 当前燃烧每秒伤害占比（未封顶），供 UI 与可用性判断共用。 */
export const burnPercent = (levels: UpgradeLevels) => BURN_MAX_HP_PER_SECOND * power(levels, 'burn_soul');
/** 实际生效的燃烧占比：封顶 30%。 */
export const burnPercentCapped = (levels: UpgradeLevels) => Math.min(BURN_MAX_HP_CAP, burnPercent(levels));
export const BURN_SECONDS = B.burnSeconds;
export const PURE_SHOT_PER_LEVEL = B.pureShotPerLevel;
export const PURE_SHOT_BLOCK_SECONDS = B.pureShotBlockSeconds;
export const HOT_STRIKE_PER_LEVEL = B.hotStrikePerLevel;
/** 趁热打铁：对燃烧目标的额外伤害占比（普通品质 1 级 = 100%）。 */
export const hotStrikePercent = (levels: UpgradeLevels) => HOT_STRIKE_PER_LEVEL * power(levels, 'hot_strike');
export const STURDY_MAX_HEALTH_PER_LEVEL = B.sturdyMaxHealthPerLevel;
export const VIGOR_DAMAGE_PER_TEN_HP = B.vigorDamagePerTenHp;
export const UNDYING_CHANCE_STEP = B.undyingChanceStep;
export const CHAIN_CHANCE_PER_LEVEL = B.chainChancePerLevel;
/** 越战越勇：技能开启后每秒的伤害增幅与上限（神话专属，固定值）。 */
export const PISTOL_RAMP_TEXT = { perSecond: 50, cap: 500 } as const;
/** 黑洞吞噬：每次开火触发概率、每次吞噬的永久攻速；白洞吞噬：每次吞噬的伤害加成。 */
export const BLACKHOLE_CHANCE = B.blackholeChance;
export const BLACKHOLE_RATE_PER_KILL = B.blackholeRatePerKill;
export const WHITEHOLE_DAMAGE_PER_LEVEL = B.whiteholeDamagePerLevel;
export const GIANT_SWALLOW_INTERVAL = B.giantSwallowInterval;
/** 激光：结算间隔、激光穿透的伤害占比、纳米科技每级增幅、百步穿杨的触发概率与持续。 */
export const LASER_TICK = B.laserTick;
export const LASER_DAMAGE_SHARE = B.laserDamageShare;
/** 百步穿杨形态的单次伤害占比：100%（配合 0.1 秒结算）。 */
export const MARKSMAN_DAMAGE_SHARE = 1;
export const LASER_NANO_PER_LEVEL = B.laserNanoPerLevel;
export const MARKSMAN_CHANCE_PER_LEVEL = B.marksmanChancePerLevel;
export const MARKSMAN_DURATION = B.marksmanDuration;
/** 死神之枪：一次攻击额外命中的敌人数，连同主目标共 4 个。 */
export const REAPER_EXTRA_TARGETS = 3;
const power = (levels: UpgradeLevels, id: UpgradeId) => (levels[id] ?? 0) + (levels.bonus?.[id] ?? 0);
/** 有效等级（含品质带来的额外加成），新机制的数值统一按它换算。 */
export const upgradePower = (levels: UpgradeLevels, id: UpgradeId) => power(levels, id);
export const freshLevels = (): UpgradeLevels => Object.fromEntries(UPGRADE_IDS.map(id => [id, 0])) as Record<UpgradeId, number>;
/** 专属就是「带武器归属」的条目；通用升级没有 weapon 字段。 */
export const isExclusive = (id: UpgradeId) => 'weapon' in UPGRADES[id];
/**
 * 这条升级的固定品质：专属由等级上限推导（能升到 2 级以上 = 传奇，只能升一级 = 神话），
 * 不采信配置里专属条目的 rarity 字面值；通用里只有少数固定传奇档，
 * 其余抽出来才滚品质，这里返回 undefined。
 */
export function upgradeRarity(id: UpgradeId): Rarity | undefined {
  return UPGRADES[id].rarity;
}
/** 技能类升级在卡片内容区前面标 [技能]，不再占用标题。 */
export const isSkillUpgrade = (id: UpgradeId) => UPGRADES[id].skill === true;
/** 条件机制还没接入的条目：留在数据与图鉴里，但不进抽取池。 */
export const isPendingUpgrade = (id: UpgradeId) => UPGRADES[id].pending === true;
export function eligibleUpgrades(weapon: WeaponId) {
  // 三选一候选 = 当前这把枪的专属 + 通用升级；别的枪的专属永远不会出现。
  // 通用升级对所有枪都成立，所以它们跟着枪走但只强化基础属性。
  return UPGRADE_IDS.filter(id => !isPendingUpgrade(id) && (!isExclusive(id) || UPGRADES[id].weapon === weapon));
}
export function maxUpgradeCount(weapon: WeaponId) { return eligibleUpgrades(weapon).reduce((sum, id) => sum + UPGRADES[id].max, 0); }

/** All growth is computed from immutable base definitions; previews and combat use this function. */
export function weaponStats(weapon: WeaponId, levels: UpgradeLevels): WeaponDefinition {
  const base = WEAPONS.find(gun => gun.id === weapon)!;
  const damageBonus = weapon === 'rifle' ? B.rifleDamagePerLevel * levels.rifle_core
    : weapon === 'sniper' ? B.sniperDamagePerLevel * levels.sniper_barrel : 0;
  // 死神之枪：只把弹容锁定为 1，其余属性不变（额外命中在 targetLimitFor 里）。
  const reaper = weapon === 'revolver' && levels.revolver_reaper > 0;
  // 死神之枪：必定暴击并让伤害 +200%，所以这里的武器伤害直接乘 3。
  const reaperDamage = reaper ? 1 + B.reaperDamageBonus : 1;
  const speed = 1 + B.ratePerLevel * power(levels, 'rate') + (weapon === 'p90' ? B.p90RatePerLevel * levels.p90_bolt : 0);
  // 极速拔枪：装填速度不再设上限。
  const reloadSpeed = 1 + B.reloadPerLevel * power(levels, 'reload')
    + (weapon === 'revolver' ? B.revolverReloadPerLevel * levels.revolver_draw : 0);
  return { ...base, damage: base.damage * reaperDamage * (1 + B.damagePerLevel * power(levels, 'damage') + damageBonus) * talentMods.damageScale,
    headMultiplier: base.headMultiplier ?? B.baseHeadMultiplier,
    interval: base.interval / speed, fireDuration: base.fireDuration / speed,
    capacity: reaper ? 1 : Math.round(base.capacity * (1 + B.magazinePerLevel * power(levels, 'magazine')
      + (weapon === 'revolver' ? B.revolverCapacityPerLevel * levels.revolver_draw : 0)
      + (weapon === 'pistol' ? B.pistolCapacityPerLevel * levels.pistol_armsrace : 0))),
    reloadDuration: base.reloadDuration / reloadSpeed,
  };
}
// Compatibility for practice/legacy consumers; formal sessions always supply their weapon.
export const pistolStats = (levels: UpgradeLevels) => weaponStats('pistol', levels);

export interface SkillDefinition { name: string; detail: string; duration: number; cooldown: number; color: string; }
/** 技能基础持续与冷却来自 configs/upgrades.json 的 skills 下。 */
export const SKILLS = data.skills as unknown as Record<WeaponId, SkillDefinition>;

export interface SkillStats {
  duration: number; cooldown: number; damageMultiplier: number; criticalChanceBonus: number;
  slowFraction: number; slowDuration: number; headshotBonus: number;
  ammoRefundChance: number;
}
/**
 * 技能在 HUD 上显示的名字。
 *
 * P90 拿到「极寒领域」后，技能被整个顶替成「命中即冰冻」，
 * 名字也要跟着换，否则界面还在写「霜冻弹幕 · 减速」。
 */
export function skillName(weapon: WeaponId, levels: UpgradeLevels) {
  if (weapon === 'p90' && (levels.p90_frostfield ?? 0) > 0) return '极寒领域';
  // 雷霆领域把步枪技能改成落雷，HUD 不能再写「弹药超载」。
  if (weapon === 'rifle' && (levels.rifle_thunder ?? 0) > 0) return '雷霆领域';
  return SKILLS[weapon].name;
}

export function skillStats(weapon: WeaponId, levels: UpgradeLevels): SkillStats {
  const base = SKILLS[weapon], cooldown = base.cooldown / (1 + B.skillCooldownPerLevel * power(levels, 'cooldown'));
  // 雷霆领域：技能持续减半（换来每秒 5 道、每道 500 + 20% 的落雷）。
  const thunderScale = weapon === 'rifle' && levels.rifle_thunder > 0 ? THUNDER_DURATION_SCALE : 1;
  const duration = base.duration * (1 + B.skillDurationPerLevel * power(levels, 'duration')) * thunderScale;
  return { cooldown, duration,
    damageMultiplier: 1,
    criticalChanceBonus: weapon === 'revolver' ? B.revolverCritChancePerLevel * levels.revolver_lock : 0,
    // P90 的减速覆盖整个技能持续期，所以「余效」就等于 duration；
    // 冰冻三尺不再改减速数值，它把冰冻变成持续伤害（见 combat/Game 的冰冻结算）。
    // 寒冷刺骨：每级让减速强度 +20%，仍然受 90% 上限约束。
    slowFraction: Math.min(B.p90SlowMax, B.p90BaseSlowFraction * (1 + CHILL_SLOW_PER_LEVEL * levels.p90_chill)),
    slowDuration: duration,
    headshotBonus: 0,
    ammoRefundChance: Math.min(1, B.sniperRefundPerLevel * levels.sniper_endless),
  };
}

/** Independent from head location; legacy head levels never enter these formulas. */
export function criticalStats(weapon: WeaponId, levels: UpgradeLevels, active = false) {
  // 暴击率不在这里封顶：超过 100% 的部分由 createShot 转成「超载暴击率」。
  const raw = Math.max(0, B.baseCriticalChance + talentMods.criticalBonus + B.criticalChancePerLevel * power(levels, 'critical_chance')
    + (active ? skillStats(weapon, levels).criticalChanceBonus : 0)
    + (weapon === 'rifle' ? 0.4 * levels.rifle_overcharge : 0));
  return {
    // 调试开关只把下限抬到 100%，不替掉这条公式：否则超过 100% 的溢出被压成 0，
    // 步枪「超载暴击」在调试状态下永远摇不中，机制看起来像没实现。
    chance: debugFlags.lockCriticalChance ? Math.max(1, raw) : raw,
    multiplier: (B.baseCriticalMultiplier + B.criticalDamagePerLevel * power(levels, 'critical_damage')
      + (active && weapon === 'revolver' ? B.revolverCritMultiplierPerLevel * levels.revolver_lock : 0))
      * (levels.bloodlust > 0 ? 2 : 1),
  };
}

/**
 * 前置条件：requires 里的任意一条已经拥有即满足。
 * 图鉴仍然列出它（知道有这条路），但三选一池要等前置到手后才放出来。
 */
export function prerequisiteMet(levels: UpgradeLevels, id: UpgradeId) {
  const requires = UPGRADES[id].requires;
  return !requires?.length || requires.some(need => (levels[need] ?? 0) > 0);
}

/**
 * 狙击两个技能形态互斥：以暴制暴是常驻激光炮射击，激光穿透是技能期持续激光。
 * 这个关系是玩法规则而不是可调参数，所以留在代码里；抽取池与单次三选一都按它过滤。
 */
export const EXCLUSIVE_PAIRS: readonly (readonly [UpgradeId, UpgradeId])[] = [
  ['sniper_retaliate', 'sniper_laser'],
];
export function conflicts(a: UpgradeId, b: UpgradeId) {
  return EXCLUSIVE_PAIRS.some(([left, right]) => (left === a && right === b) || (left === b && right === a));
}
function blockedByOwned(levels: UpgradeLevels, id: UpgradeId) {
  return EXCLUSIVE_PAIRS.some(([left, right]) =>
    (id === left && (levels[right] ?? 0) > 0) || (id === right && (levels[left] ?? 0) > 0));
}

/**
 * 有效等级上限：致命概率默认 10 级（100% 暴击率），拿到步枪「超载暴击」后放开到 20 级（200%），
 * 超出 100% 的部分由 createShot 转成超载暴击率。其余升级仍用配置里的固定上限。
 */
export function upgradeMax(levels: UpgradeLevels, id: UpgradeId) {
  if (id === 'critical_chance') return levels.rifle_overcharge > 0 ? 20 : UPGRADES[id].max;
  return UPGRADES[id].max;
}

function available(weapon: WeaponId, levels: UpgradeLevels, id: UpgradeId) {
  if ((levels[id] ?? 0) >= upgradeMax(levels, id)) return false;
  if (!prerequisiteMet(levels, id)) return false;
  if (blockedByOwned(levels, id)) return false;
  // 暴击率上限：没超载暴击时到 100% 就没收益；有超载暴击后按「致命概率本身 +200%」放开，
  // 也就是 20 级（基础/超载暴击附带的暴击率不计入这条上限）。
  if (id === 'critical_chance') {
    if (levels.rifle_overcharge > 0) return B.criticalChancePerLevel * power(levels, 'critical_chance') < 2;
    return criticalStats(weapon, levels).chance < 1;
  }
  // 燃烧之魂到 30% 封顶后不再进池（再点也没有收益）。
  if (id === 'burn_soul') return burnPercent(levels) < BURN_MAX_HP_CAP;
  return true;
}

/** 供平衡/回归脚本使用：判断某张升级当前是否真的可被选取。 */
export function isUpgradeAvailable(weapon: WeaponId, levels: UpgradeLevels, id: UpgradeId) {
  return available(weapon, levels, id);
}

/** 通用里的传奇档只有其他通用升级的 10% 权重，稀有度靠低权重体现。 */
export const LEGENDARY_GENERIC_WEIGHT = 0.1;

/** 专属品质权重：普通升级为基准 1，传奇专属 0.15，神话专属 0.075。 */
function drawWeighted(pool: UpgradeId[], random: () => number): UpgradeId {
  const luck = talentMods.luckScale;
  const weights = pool.map(id => (isExclusive(id) ? exclusiveWeight(upgradeRarity(id)) * luck
    : upgradeRarity(id) === 'legendary' ? LEGENDARY_GENERIC_WEIGHT : 1));
  let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const drawn = weights.findIndex(weight => (roll -= weight) < 0);
  return pool.splice(drawn < 0 ? pool.length - 1 : drawn, 1)[0];
}

/** 只有专属带 rarity；通用升级按基准 1 计（权重 0.3 / 0.15 都是相对它的比例）。 */
function exclusiveWeight(rarity?: Rarity): number {
  if (rarity === 'legendary') return .15;
  if (rarity === 'mythic') return .075;
  return 1;
}

/**
 * 天赋带来的全局修正。Game 启动时写一次，武器数值、暴击与抽取都从这里读，
 * 避免把天赋参数一路传进 20 多个 weaponStats 调用点。
 */
export interface TalentModifiers {
  damageScale: number;
  criticalBonus: number;
  luckScale: number;
  exclusiveGuarantee: boolean;
}
let talentMods: TalentModifiers = { damageScale: 1, criticalBonus: 0, luckScale: 1, exclusiveGuarantee: false };
export function setTalentModifiers(next: Partial<TalentModifiers>) { talentMods = { ...talentMods, ...next }; }
export function talentModifiers(): TalentModifiers { return { ...talentMods }; }

/** 神话品质从第 5 波起的抽卡就可能出现（新手保底也落在这一波）。 */
export const MYTHIC_MIN_WAVE = 5;

/** 新手保护：前两局的第 5 波打完后保底一张神话，第三局起不再强制。 */
export const MYTHIC_GUARANTEE_RUNS = 2;
/** 第 runsPlayed 局（从 1 开始）、第 wave 波：要不要触发神话保底。 */
export function mythicGuaranteeFor(runsPlayed: number, wave: number) {
  return runsPlayed > 0 && runsPlayed <= MYTHIC_GUARANTEE_RUNS && wave === MYTHIC_MIN_WAVE;
}

/**
 * 专属保底：天赋「保底」点亮后，第 5、10、15、20… 波打完后那一次三选一保证有一张本武器专属。
 *
 * 做法是抽满三张后，把随机一张通用升级换成专属：既不会挤掉本来抽到的专属，
 * 也不会在本武器专属全部升满时凭空造卡。神话同样属于专属，所以先做神话保底再做这一层，
 * 两次替换不会互相抵消。没有天赋时这条规则完全不生效。
 */
/** 「专属·传奇」：本武器的专属里能升多级的那些。 */
export const isExclusiveLegendary = (id: UpgradeId) => isExclusive(id) && upgradeRarity(id) === 'legendary';

export const EXCLUSIVE_GUARANTEE_INTERVAL = 5;
export const isExclusiveWave = (wave: number) => Number.isFinite(wave) && wave > 0 && wave % EXCLUSIVE_GUARANTEE_INTERVAL === 0;

/**
 * 首抽保底：本局第一次三选一里，如果三张都不是「专属·传奇」，就随机换一张上去。
 *
 * 只改本局第一抽，之后完全按正常抽取；池子里没有可用的专属传奇时（都升满了）什么都不做。
 */
export function upgradeChoices(levels: UpgradeLevels, random: () => number, weapon: WeaponId = 'pistol',
  wave = Number.POSITIVE_INFINITY, guaranteeMythic = false, firstPick = false): UpgradeId[] {
  const mythicAllowed = wave >= MYTHIC_MIN_WAVE;
  const pool = eligibleUpgrades(weapon).filter(id => available(weapon, levels, id)
    && (mythicAllowed || upgradeRarity(id) !== 'mythic'));
  const choices: UpgradeId[] = [];
  while (choices.length < 3 && pool.length) {
    const drawn = drawWeighted(pool, random);
    choices.push(drawn);
    // 同一次三选一里也不摆出互斥的两条：抽到一条就把它的对立面从剩余池移除。
    for (let i = pool.length - 1; i >= 0; i--) {
      if (choices.some(chosen => conflicts(chosen, pool[i]))) pool.splice(i, 1);
    }
  }
  // 首次对局第 6 波：三张里必须有一张神话，把随机一张非神话换掉。
  if (guaranteeMythic && mythicAllowed && choices.length) {
    const mythics = eligibleUpgrades(weapon).filter(id => upgradeRarity(id) === 'mythic'
      && available(weapon, levels, id) && !choices.includes(id)
      && !choices.some(chosen => conflicts(chosen, id)));
    const replaceable = choices.filter(id => upgradeRarity(id) !== 'mythic');
    if (mythics.length && replaceable.length) {
      const target = replaceable[Math.floor(random() * replaceable.length)];
      choices[choices.indexOf(target)] = drawWeighted(mythics, random);
    } else if (mythics.length && choices.every(id => upgradeRarity(id) !== 'mythic')) {
      // 三张全是非神话且没有可替换项时，直接换掉第一张，保证神话一定出现。
      choices[0] = drawWeighted(mythics, random);
    }
  }
  // 首抽保底：本局第一抽保证有一张「专属·传奇」。放在其它保底之后，避免被后续替换顶掉。
  if (firstPick && choices.length && !choices.some(isExclusiveLegendary)) {
    const legendaries = eligibleUpgrades(weapon).filter(id => isExclusiveLegendary(id) && available(weapon, levels, id)
      && !choices.includes(id) && !choices.some(chosen => conflicts(chosen, id)));
    if (legendaries.length) {
      const target = choices[Math.floor(random() * choices.length)];
      choices[choices.indexOf(target)] = drawWeighted(legendaries, random);
    }
  }
  // 五波保底：把随机一张通用升级换成当前武器的专属。已经没有通用可换（或专属全满）时什么都不做。
  if (talentMods.exclusiveGuarantee && isExclusiveWave(wave) && choices.length) {
    const exclusives = eligibleUpgrades(weapon).filter(id => isExclusive(id) && !choices.includes(id)
      && available(weapon, levels, id)
      && !choices.some(chosen => conflicts(chosen, id))
      && (mythicAllowed || upgradeRarity(id) !== 'mythic'));
    const replaceable = choices.filter(id => !isExclusive(id));
    if (exclusives.length && replaceable.length) {
      const target = replaceable[Math.floor(random() * replaceable.length)];
      choices[choices.indexOf(target)] = drawWeighted(exclusives, random);
    }
  }
  return choices;
}

const sameSet = (a: readonly UpgradeId[], b: readonly UpgradeId[]) => a.length === b.length && a.every(id => b.includes(id));

/**
 * 刷新三选一：重新抽取并尽量避开上一组。可选池不足三种时无法完全避开，
 * 所以只重试有限次数，保证一定返回可用结果。
 */
export function rerollChoices(levels: UpgradeLevels, random: () => number, weapon: WeaponId = 'pistol',
  previous: readonly UpgradeId[] = [], wave = Number.POSITIVE_INFINITY, guaranteeMythic = false): UpgradeId[] {
  let next = upgradeChoices(levels, random, weapon, wave, guaranteeMythic);
  // 可选池刚好等于展示数量时三张必然相同，重试只会白费随机数。
  const pool = eligibleUpgrades(weapon).filter(id => available(weapon, levels, id)
    && (wave >= MYTHIC_MIN_WAVE || upgradeRarity(id) !== 'mythic')).length;
  for (let attempt = 0; attempt < 8 && pool > next.length && sameSet(next, previous); attempt++) {
    next = upgradeChoices(levels, random, weapon, wave, guaranteeMythic);
  }
  return next;
}

export function rollQualities(choices: readonly UpgradeId[], random: () => number): ChoiceQualities {
  const qualities: ChoiceQualities = {};
  // 通用升级只滚普通 / 稀有 / 史诗；传奇与神话只属于专属，不参与通用品质抽取。
  const generic = (Object.keys(RARITIES) as Rarity[]).filter(rarity => RARITIES[rarity].weight > 0);
  for (const id of choices) {
    // 专属升级的品质写死在数据里（传奇 / 神话），不参与抽取；通用升级才滚品质。
    const fixed = upgradeRarity(id);
    if (fixed) { qualities[id] = fixed; continue; }
    let roll = random() * 100;
    qualities[id] = generic.find(rarity => (roll -= RARITIES[rarity].weight) < 0) ?? 'common';
  }
  return qualities;
}

function upgraded(levels: UpgradeLevels, id: UpgradeId, rarity: Rarity): UpgradeLevels {
  const next = { ...levels, [id]: levels[id] + 1 };
  const extra = isExclusive(id) || upgradeRarity(id) !== undefined ? 0 : RARITIES[rarity].multiplier - 1;
  if (extra) next.bonus = { ...levels.bonus, [id]: (levels.bonus?.[id] ?? 0) + extra };
  return next;
}

export function acceptsUpgrade(weapon: WeaponId, id: UpgradeId) {
  // 三选一池只出专属（见 eligibleUpgrades），但历史记录、排行榜校验与内部构造仍会直接应用通用升级，
  // 所以「能不能被采纳」比「能不能被抽到」宽一档：本武器的专属，或通用升级。
  const owner = UPGRADES[id].weapon;
  return owner === undefined || owner === weapon;
}

export function applyUpgrade(weapon: WeaponId, levels: UpgradeLevels, choices: readonly UpgradeId[], id: UpgradeId, qualities: ChoiceQualities = {}): UpgradeLevels | null {
  if (!choices.includes(id) || !acceptsUpgrade(weapon, id) || !available(weapon, levels, id)) return null;
  return upgraded(levels, id, qualities[id] ?? 'common');
}

export function levelLabel(id: UpgradeId, count: number, max = UPGRADES[id].max) {
  return Number.isFinite(max) ? `${count} / ${max} 级` : `${count} 级`;
}

interface PreviewMetric { label: string; before: number; after: number; digits: number; unit: string; }

/**
 * 卡片与图鉴共用的数字格式：按精度四舍五入后去掉多余的 0，
 * 单位紧贴数字（`0 → 30%`、`1 → 2倍`），读起来就是「当前 → 升级后」。
 */
export function formatMetricValue(value: number, digits: number) {
  const text = value.toFixed(digits);
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/**
 * 卡片与图鉴共用的一组数值，一律写成「当前 → 升级后」。
 *
 * 大部分升级的收益直接体现在 weaponStats / skillStats / criticalStats 上，这里只做前后差值；
 * 少数专属（闪电、连击、弹道、换弹首击等）不走这三条公式，单独补一条同样格式的前后对比。
 */
/** 不屈不挠的复活概率：拿到就是 100%，之后每次触发降 10%。 */
const this0 = (_levels: UpgradeLevels, _id: UpgradeId) => 100;

export function upgradePreview(weapon: WeaponId, levels: UpgradeLevels, id: UpgradeId, rarity: Rarity = 'common', next = upgraded(levels, id, rarity)): PreviewMetric[] {
  const a = weaponStats(weapon, levels), b = weaponStats(weapon, next), sa = skillStats(weapon, levels), sb = skillStats(weapon, next);
  const ca = criticalStats(weapon, levels), cb = criticalStats(weapon, next);
  const metrics: PreviewMetric[] = [];
  const add = (label: string, before: number, after: number, digits: number, unit: string) => { if (Math.abs(after - before) > 1e-8) metrics.push({ label, before, after, digits, unit }); };
  add('伤害', a.damage, b.damage, 1, ''); add('射速', 1 / a.interval, 1 / b.interval, 2, '发/秒');
  add('弹容', a.capacity, b.capacity, 0, '发'); add('单次装填', a.reloadDuration, b.reloadDuration, 2, '秒');
  // 暴击率超过 100% 的部分单独列成「超载暴击率」，卡片上不会出现 130% 这种读不懂的数字。
  add('暴击率', Math.min(1, ca.chance) * 100, Math.min(1, cb.chance) * 100, 0, '%');
  if (weapon === 'rifle') add('超载暴击率', Math.max(0, ca.chance - 1) * 100, Math.max(0, cb.chance - 1) * 100, 0, '%');
  add('暴击伤害', ca.multiplier, cb.multiplier, 2, '倍');
  add('持续', sa.duration, sb.duration, 1, '秒'); add('冷却', sa.cooldown, sb.cooldown, 1, '秒');
  // P90 的减速就覆盖整个技能持续期，所以只显示「减速」比例；时长与上面的「持续」是同一个数，
  // 再单列一行「余效」只会让同一条卡出现两个一样的秒数。
  // 寒冷刺骨自己会单独写「减速强度 +20%/级」，这里不再重复一行总减速比例。
  if (weapon === 'p90' && id !== 'p90_chill') add('减速', sa.slowFraction * 100, sb.slowFraction * 100, 0, '%');
  if (weapon === 'revolver' && id === 'revolver_lock') {
    add('死眼暴击率', criticalStats(weapon, levels, true).chance * 100, criticalStats(weapon, next, true).chance * 100, 0, '%');
    add('死眼倍率', criticalStats(weapon, levels, true).multiplier, criticalStats(weapon, next, true).multiplier, 2, '倍');
  }
  if (weapon === 'sniper') add('回弹率', sa.ammoRefundChance * 100, sb.ammoRefundChance * 100, 0, '%');
  // 不经过上面公式的专属效果：按「本次升级前后」补一条，格式与武器数值完全一致。
  const level = levels[id] ?? 0, after = next[id] ?? 0;
  const owned = after > 0;
  switch (id) {
    // 闪电是「固定值 + 目标最大生命百分比」：卡面把两段写在同一行，避免多占一行把卡片撑出边框。
    case 'rifle_rhythm': if (owned) add('闪电伤害', 0, LIGHTNING_DAMAGE_PERCENT * 100, 0, '% 最大生命'); break;
    case 'rifle_thunder':
      // 卡面只保留「每秒落雷 0→5 道」；单道伤害（500 点 + 20% 最大生命）写在正文里，不再单独占一行。
      if (owned) add('每秒落雷', 0, THUNDER_STRIKES_PER_SECOND, 0, '道');
      break;
    case 'rifle_double':
      add('连劈概率', DOUBLE_LIGHTNING_CHANCE[level - 1] * 100 || 0, DOUBLE_LIGHTNING_CHANCE[after - 1] * 100 || 0, 0, '%');
      // 双重闪电同时让落雷的固定伤害翻倍（百分比部分不变），卡面要写出来。
      add('落雷伤害', level > 0 ? 200 : 100, 200, 0, '%');
      break;
    case 'rifle_endless': if (owned) add('未暴击延长', 0, 0.1, 1, '秒'); break;
    case 'rifle_slaughter':
      add('每杀增伤', 0.2 * level * 100, 0.2 * after * 100, 0, '%');
      add('叠加上限', 2 * level * 100, 2 * after * 100, 0, '%');
      break;
    case 'p90_storm':
      if (owned) add('每层伤害', 0, STORM_PER_HIT_PERCENT * 100, 0, '%');
      if (owned) add('增伤上限', 0, STORM_CAP_PERCENT * 100, 0, '%');
      break;
    case 'p90_frostfield': if (owned) add('冰冻时长', 0, skillStats('p90', levels).duration, 1, '秒（技能结束解冻）'); break;
    case 'p90_deepfreeze': add('冻结伤害', DEEPFREEZE_PERCENT * level * 100, DEEPFREEZE_PERCENT * after * 100, 0, '% 最大生命'); break;
    case 'p90_spread':
      if (owned) { add('连击所需', 0, SPREAD_HITS_REQUIRED, 0, '次'); add('减速目标', 0, SPREAD_SLOW_TARGETS, 0, '个（未被控住）'); }
      break;
    case 'p90_chill':
      // 只写「每级 +20%」这层加成，不重复列技能本身的减速比例。
      add('减速强度', CHILL_SLOW_PER_LEVEL * level * 100, CHILL_SLOW_PER_LEVEL * after * 100, 0, '%');
      break;
    case 'p90_wrath': add('受控目标增伤', 2 * level * 100, 2 * after * 100, 0, '%'); break;
    case 'pistol_warlord':
      if (owned) { add('爆炸半径', 0, WARLORD_BASE_RADIUS, 0, '米'); add('每发备弹增伤', 0, 10, 0, '%（当前弹匣）'); }
      break;
    case 'pistol_burn': add('爆炸半径', WARLORD_BASE_RADIUS * (1 + 0.5 * level), WARLORD_BASE_RADIUS * (1 + 0.5 * after), 1, '米'); break;
    case 'pistol_chain': add('连锁概率', CHAIN_CHANCE_PER_LEVEL * level * 100, CHAIN_CHANCE_PER_LEVEL * after * 100, 0, '%'); break;
    case 'pistol_barrage':
      if (owned) { add('爆头伤害', 0, 600, 0, '%'); add('每发弹耗', 1, 4, 0, '发'); }
      break;
    case 'pistol_momentum':
      // 神话专属：技能开启后每秒 +50% 伤害，10 秒封顶 +500%（特殊技能乘区）。
      if (owned) { add('每秒增伤', 0, PISTOL_RAMP_TEXT.perSecond, 0, '%'); add('增伤上限', 0, PISTOL_RAMP_TEXT.cap, 0, '%'); }
      break;
    case 'pistol_luck': add('补满概率', level, after, 0, '%'); break;
    case 'revolver_reaper': if (owned) add('额外索敌', 0, REAPER_EXTRA_TARGETS, 0, '个'); break;
    case 'revolver_blackhole':
      if (owned) { add('吞噬概率', 0, BLACKHOLE_CHANCE * 100, 0, '%'); add('每次攻速', 0, BLACKHOLE_RATE_PER_KILL * 100, 0, '%'); }
      break;
    case 'revolver_whitehole': add('吞噬增伤', WHITEHOLE_DAMAGE_PER_LEVEL * level * 100, WHITEHOLE_DAMAGE_PER_LEVEL * after * 100, 0, '%'); break;
    case 'revolver_giant': if (owned) add('吞噬间隔', 0, GIANT_SWALLOW_INTERVAL, 0, '秒'); break;
    case 'revolver_justice':
      // 窗口内必定暴击，暴击率不再是这条升级的收益，卡片不再列暴击率；
      // 倍率按「面板暴击伤害 + 每级 +2 倍」写，和 createShot 的 criticalMultiplier + justice.multiplier 一致。
      add('窗口暴击倍率', ca.multiplier + 2 * level, cb.multiplier + 2 * after, 1, '倍');
      break;
    case 'sniper_retaliate': if (owned) add('穿透衰减', 0, 50, 0, '%'); break;
    case 'sniper_laser': if (owned) add('激光伤害', 0, LASER_DAMAGE_SHARE * 100, 0, '%'); break;
    case 'sniper_nano': add('激光增伤', LASER_NANO_PER_LEVEL * level * 100, LASER_NANO_PER_LEVEL * after * 100, 0, '%'); break;
    case 'sniper_marksman':
      add('激光概率', MARKSMAN_CHANCE_PER_LEVEL * level * 100, MARKSMAN_CHANCE_PER_LEVEL * after * 100, 0, '%');
      if (owned) add('形态持续', 0, MARKSMAN_DURATION, 0, '秒');
      break;
    case 'sniper_frenzy': add('穿透增伤', 20 * level, 20 * after, 0, '%/目标'); break;
    // 通用新机制：数值都按「有效等级」换算，所以普通/稀有/史诗会显示不同幅度。
    case 'charge_shot':
      add('弹匣增伤', CHARGE_DAMAGE_PER_LEVEL * (level + (levels.bonus?.charge_shot ?? 0)) * 100,
        CHARGE_DAMAGE_PER_LEVEL * (after + (next.bonus?.charge_shot ?? 0)) * 100, 0, '%');
      break;
    case 'burn_soul':
      add('每秒燃烧', Math.min(BURN_MAX_HP_CAP, BURN_MAX_HP_PER_SECOND * (level + (levels.bonus?.burn_soul ?? 0))) * 100,
        Math.min(BURN_MAX_HP_CAP, BURN_MAX_HP_PER_SECOND * (after + (next.bonus?.burn_soul ?? 0))) * 100, 1, '% 最大生命');
      if (owned) add('燃烧持续', 0, BURN_SECONDS, 0, '秒');
      break;
    case 'pure_shot':
      add('平时增伤', PURE_SHOT_PER_LEVEL * (level + (levels.bonus?.pure_shot ?? 0)) * 100,
        PURE_SHOT_PER_LEVEL * (after + (next.bonus?.pure_shot ?? 0)) * 100, 0, '%');
      if (owned) add('技能后失效', 0, PURE_SHOT_BLOCK_SECONDS, 0, '秒');
      break;
    case 'hot_strike':
      add('燃烧增伤', HOT_STRIKE_PER_LEVEL * (level + (levels.bonus?.hot_strike ?? 0)) * 100,
        HOT_STRIKE_PER_LEVEL * (after + (next.bonus?.hot_strike ?? 0)) * 100, 0, '%');
      break;
    case 'sturdy':
      add('生命上限', STURDY_MAX_HEALTH_PER_LEVEL * (level + (levels.bonus?.sturdy ?? 0)) * 100,
        STURDY_MAX_HEALTH_PER_LEVEL * (after + (next.bonus?.sturdy ?? 0)) * 100, 0, '%');
      break;
    case 'vigor_shot':
      add('血量增伤', VIGOR_DAMAGE_PER_TEN_HP * (level + (levels.bonus?.vigor_shot ?? 0)) * 100,
        VIGOR_DAMAGE_PER_TEN_HP * (after + (next.bonus?.vigor_shot ?? 0)) * 100, 1, '%');
      break;
    case 'bloodlust': if (owned) { add('暴击倍数', ca.multiplier, cb.multiplier, 2, '倍'); add('每发失血', 0, 1, 0, '点'); } break;
    case 'undying': if (owned) add('复活概率', 0, this0(levels, 'undying'), 0, '%'); break;
    case 'inhuman': if (owned) add('上限倍率', 1, 2, 0, '倍'); break;
    case 'burn_all': if (owned) add('燃烧增伤', 0, 100, 0, '%'); break;
  }
  return metrics;
}
