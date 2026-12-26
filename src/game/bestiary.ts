import {
  BESTIARY_KINDS, BOSS_DANCE_TIME, BOSS_PHASE_LOCK, BOSS_SKILL_INTERVAL, BOSS_SUMMON_BULK, BOSS_SUMMON_SPECIAL, BOSS_SUMMON_SPECIAL_WAVE,
  BOSS_WAVE_INTERVAL, bossHealth, ENEMY_RULES, ZOMBIE_TYPES, zombieScale, zombieSpeed,
  type BestiaryKind, type ZombieKind,
} from './config';
import { debutWave } from './rogue';
import { UPGRADE_IDS, type UpgradeId } from './upgrades';

export const BESTIARY_KEY = 'undead-tower.bestiary-v1';

/** 图鉴正文：写玩家能据此调整打法的信息，数值来自 ZOMBIE_TYPES。 */
export const BESTIARY_NOTES: Record<BestiaryKind, string> = {
  normal: '机体没有护甲，瞄准正面的橙色圆灯可以造成爆头伤害。',
  cone: `锥形装甲有 ${ZOMBIE_TYPES.cone.armor} 点护甲。护甲耗尽后变成${ZOMBIE_TYPES.normal.label}，继续瞄准圆灯。`,
  bucket: `瞄准顶部的橙色横灯。履带底盘搭载厚重装甲，护甲耗尽后变成${ZOMBIE_TYPES.normal.label}。`,
  football: `移速是${ZOMBIE_TYPES.normal.label}的 ${zombieSpeed('football') / zombieSpeed('normal')} 倍。击碎护甲后它仍会全速突进。`,
  giant: `体型是${ZOMBIE_TYPES.normal.label}的 ${zombieScale('giant')} 倍，装甲厚重，移动缓慢。趁它还远时集中火力。`,
  wizard: '受伤后若未被击毁，会在 0.5 秒后尝试瞬移。它与哨塔的距离不变，沿两侧寻找它的新位置。',
  charger: `机头的 V 形灯闪烁时，涡轮正在蓄力。蓄力 ${ENEMY_RULES.charger.windup} 秒后沿通道冲锋，撞上防线会造成一次伤害并被推回。蓄力时击中它可以打断冲锋，使它陷入 ${ENEMY_RULES.charger.staggerDuration} 秒硬直。`,
  howler: `${ENEMY_RULES.howler.radius} 米内有至少 ${ENEMY_RULES.howler.requiredAllies} 台友军时蓄力。声波使附近友军的移速提升至 ${ENEMY_RULES.howler.speedMultiplier} 倍，持续 ${ENEMY_RULES.howler.duration} 秒。优先击毁指挥机。`,
  sniper: `原地瞄准 ${ENEMY_RULES.sniper.aimSeconds} 秒后对哨塔开火，每枪伤害为当前波数 × ${ENEMY_RULES.sniper.damagePerWave}。它不会靠近，趁瞄准时击毁它。`,
  berserker: `生命降至 ${Math.round(ENEMY_RULES.berserker.threshold * 100)}% 或更低时，熔核过载，移速永久提升至 ${ENEMY_RULES.berserker.speedMultiplier} 倍。预留弹药，一口气击毁它。`,
  dancer: `每 ${BOSS_WAVE_INTERVAL} 波出现。每 ${BOSS_SKILL_INTERVAL} 秒召唤 ${BOSS_SUMMON_BULK} 台${ZOMBIE_TYPES.bucket.label}，第 ${BOSS_SUMMON_SPECIAL_WAVE} 波起额外召唤 ${BOSS_SUMMON_SPECIAL} 台特殊机。生命降至 ${BOSS_PHASE_LOCK * 100}% 时立即召唤并无敌 ${BOSS_DANCE_TIME} 秒。击毁它可清除其余敌人。`,
};

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

export function readBestiary(): BestiaryKind[] {
  try {
    const raw = store()?.getItem(BESTIARY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return BESTIARY_KINDS.filter(kind => parsed.includes(kind));
  } catch {
    return [];
  }
}

/** 把本局遇到的种类并入图鉴，返回按固定顺序排列的全部已解锁种类。 */
export function mergeBestiary(kinds: Iterable<BestiaryKind>): BestiaryKind[] {
  const known = new Set(readBestiary());
  for (const kind of kinds) if (BESTIARY_KINDS.includes(kind)) known.add(kind);
  const ordered = BESTIARY_KINDS.filter(kind => known.has(kind));
  try {
    store()?.setItem(BESTIARY_KEY, JSON.stringify(ordered));
  } catch {
    // 隐私模式或存储已满时无法持久化，本次会话内仍然显示已解锁条目。
  }
  return ordered;
}

/** 清空机器人图鉴。设置里的「重置进度」不会影响排行榜成绩。 */
export function clearBestiary() {
  try { store()?.removeItem(BESTIARY_KEY); } catch { /* 清不掉也不影响本次会话 */ }
}

export interface BestiaryEntry {
  kind: BestiaryKind; label: string; health: number; armor: number; wave: number; note: string;
  /** 生命词条：界面只显示这一条，护甲不单独出现也不再标注。 */
  healthText: string;
}

export const bestiaryEntry = (kind: BestiaryKind): BestiaryEntry => {
  const type = kind as ZombieKind;
  const boss = kind === 'dancer';
  const health = boss ? bossHealth(BOSS_WAVE_INTERVAL) : ZOMBIE_TYPES[type].health;
  const armor = ZOMBIE_TYPES[type].armor;
  // 首领的生命随波数变化，图鉴只显示问号。
  const healthText = boss ? '？？？' : String(health);
  return { kind, label: ZOMBIE_TYPES[type].label, health, armor, wave: debutWave(type), note: BESTIARY_NOTES[kind], healthText };
};

/** 移速 / 体型倍率直接取种类的基础配置。 */
export const bestiaryType = (kind: BestiaryKind) => ZOMBIE_TYPES[kind as ZombieKind];

/** 升级图鉴：记录玩家真正选过哪些升级，只在图鉴里展示已解锁的类型。 */
export const UPGRADE_DEX_KEY = 'undead-tower.upgrade-dex-v1';

export function readUpgradeDex(): UpgradeId[] {
  try {
    const raw = store()?.getItem(UPGRADE_DEX_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return UPGRADE_IDS.filter(id => parsed.includes(id));
  } catch {
    return [];
  }
}

export function mergeUpgradeDex(ids: Iterable<UpgradeId>): UpgradeId[] {
  const known = new Set(readUpgradeDex());
  for (const id of ids) if (UPGRADE_IDS.includes(id)) known.add(id);
  const ordered = UPGRADE_IDS.filter(id => known.has(id));
  try {
    store()?.setItem(UPGRADE_DEX_KEY, JSON.stringify(ordered));
  } catch {
    // 存储不可用时本次会话内仍然显示已解锁条目。
  }
  return ordered;
}

/** 清空升级图鉴（「重置进度」用）。 */
export function clearUpgradeDex() {
  try { store()?.removeItem(UPGRADE_DEX_KEY); } catch { /* 同上 */ }
}
