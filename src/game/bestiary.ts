import {
  BESTIARY_KINDS, BOSS_WAVE_INTERVAL, bossHealth, ENEMY_RULES, ZOMBIE_TYPES, zombieScale, zombieSpeed,
  type BestiaryKind, type ZombieKind,
} from './config';
import { ENEMY_INTEL, debutWave } from './rogue';
import { UPGRADE_IDS, type UpgradeId } from './upgrades';

export const BESTIARY_KEY = 'undead-tower.bestiary-v1';

/** 图鉴正文：写玩家能据此调整打法的信息，数值来自 ZOMBIE_TYPES。 */
export const BESTIARY_NOTES: Record<BestiaryKind, string> = {
  normal: '基础尸群单位，无护甲。',
  cone: '正面佩带路障护甲，护甲耗尽后变成普通僵尸。',
  bucket: '佩带铁桶护甲，护甲值为全部敌人中最高；护甲耗尽后变成普通僵尸。',
  football: `移动速度约为普通僵尸的 ${(zombieSpeed('football') / zombieSpeed('normal')).toFixed(1)} 倍。`,
  giant: `体型是普通僵尸的 ${zombieScale('giant').toFixed(2)} 倍，护甲极厚，移动缓慢。`,
  wizard: '受到非致命伤害后 0.5 秒瞬移，并重新选择目标。',
  charger: `蓄力 ${ENEMY_RULES.charger.windup} 秒后沿通路高速突进；突进到防线会造成一次啃咬伤害并将其推回。蓄力期间被击中会打断，并进入 ${ENEMY_RULES.charger.staggerDuration} 秒硬直。`,
  howler: '蓄势完成后使附近僵尸在一段时间内提速。',
  sniper: '站在原地不动，瞄准 3 秒后对哨塔开火，造成 10 点伤害；被打断的唯一办法是击杀它。',
  berserker: `生命降到 ${Math.round(ENEMY_RULES.berserker.threshold * 100)}% 以下时进入永久狂暴，移动速度提升 ×${ENEMY_RULES.berserker.speedMultiplier}。`,
  dancer: '每 10 波出现一次。每 10 秒原地起舞并召唤 10 只普通僵尸与 5 只特殊僵尸。击败它会带走本波其余僵尸，本波立刻结束。',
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

/** 清空怪物图鉴。设置里的「重置进度」使用；排行榜成绩不在这里，不受影响。 */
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
  // 舞王的生命随波数变化，写死一个数字会误导，直接留问号；其余只写生命值本身。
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
