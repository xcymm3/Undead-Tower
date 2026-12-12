/**
 * 成就：定义、持久化与累计进度。
 *
 * 每条成就只存「解锁条件」；名称与图标在未解锁前不对外展示，
 * 所以界面拿到的是 condition，名字只在已解锁时出现在列表里。
 */
export type AchievementId =
  | 'shenzhen-hero' | 'mythic' | 'kills-100' | 'kills-1000' | 'kills-5000'
  | 'leaderboard' | 'weapon-master' | 'hardcore' | 'pure-aim'
  | 'lightning-king' | 'laser-lover' | 'reaper-self' | 'blast-king' | 'ice-throne' | 'hello-goodbye';

/** 稀有成就：列表里用金色边框与「稀有」角标区分。 */
export type AchievementRarity = 'normal' | 'rare';

export interface AchievementDefinition {
  id: AchievementId;
  /** 成就名：未解锁时也显示，只是压暗。 */
  name: string;
  /** 解锁条件，始终显示。 */
  condition: string;
  /** 图标强调色：每条成就各有自己的颜色，列表里一眼能分辨。 */
  accent: string;
  rarity: AchievementRarity;
}

export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { id: 'shenzhen-hero', name: '深圳英雄', condition: '首次通关普通模式（守住第 20 波）', accent: '#ffd06a', rarity: 'normal' },
  { id: 'mythic', name: '成就神话', condition: '第一次选到神话品质的升级', accent: '#c78bff', rarity: 'normal' },
  { id: 'kills-100', name: '小试牛刀', condition: '累计总击杀数达到 100', accent: '#7fd3a3', rarity: 'normal' },
  { id: 'kills-1000', name: '大展身手', condition: '累计总击杀数达到 1000', accent: '#6fb8ff', rarity: 'normal' },
  { id: 'kills-5000', name: '无人可挡', condition: '累计总击杀数达到 10000', accent: '#ff8a7a', rarity: 'rare' },
  { id: 'leaderboard', name: '榜上有名', condition: '第一次登上全服排行榜', accent: '#ffbe5c', rarity: 'normal' },
  { id: 'weapon-master', name: '武器大师', condition: '解锁全部五把武器（累计通过 50 波）', accent: '#b9a6ff', rarity: 'rare' },
  { id: 'hardcore', name: '硬核玩家', condition: '关闭辅助瞄准，至少坚持到第 20 波', accent: '#ff9d5c', rarity: 'rare' },
  { id: 'pure-aim', name: '纯净瞄准', condition: '全程不使用技能，且至少坚持到第 20 波', accent: '#7fe3e8', rarity: 'rare' },
  { id: 'lightning-king', name: '闪电之王', condition: '累计用步枪召唤 500 道闪电', accent: '#8fd4ff', rarity: 'normal' },
  { id: 'laser-lover', name: '激情四射', condition: '用激光造成 10000 点伤害', accent: '#ff7fb0', rarity: 'normal' },
  { id: 'reaper-self', name: '死神本人', condition: '累计用左轮吞噬 50 个敌人', accent: '#9f8bff', rarity: 'normal' },
  { id: 'blast-king', name: '爆炸之王', condition: '累计用半自动手枪造成 100 次爆炸', accent: '#ffae5c', rarity: 'normal' },
  { id: 'ice-throne', name: '冰封王座', condition: '累计用 P90 冰冻 100 个敌人', accent: '#8fe6ff', rarity: 'normal' },
  { id: 'hello-goodbye', name: '你好，再见', condition: '在 15 秒内击杀第 20 波的 BOSS', accent: '#ffd98f', rarity: 'rare' },
];

export const ACHIEVEMENT_IDS = ACHIEVEMENTS.map(item => item.id);

/** 跨局累计的五项战斗统计，供武器相关成就判定与进度显示。 */
export interface LifetimeStats {
  /** 步枪闪电的道数。 */
  lightning: number;
  /** 狙击枪激光造成的总伤害。 */
  laserDamage: number;
  /** 左轮吞噬的敌人数。 */
  swallow: number;
  /** 半自动手枪的爆炸次数。 */
  explosion: number;
  /** P90 冰冻的敌人数。 */
  freeze: number;
}

export const freshLifetimeStats = (): LifetimeStats => ({ lightning: 0, laserDamage: 0, swallow: 0, explosion: 0, freeze: 0 });

/** 每条成就的「分母」：次数类读对应统计，其余是 0/1 的一次性事件。 */
export const ACHIEVEMENT_GOALS: Record<AchievementId, number> = {
  'shenzhen-hero': 1,
  mythic: 1,
  'kills-100': 100,
  'kills-1000': 1000,
  'kills-5000': 10000,
  leaderboard: 1,
  'weapon-master': 50,
  hardcore: 1,
  'pure-aim': 1,
  'lightning-king': 500,
  'laser-lover': 10000,
  'reaper-self': 50,
  'blast-king': 100,
  'ice-throne': 100,
  'hello-goodbye': 1,
};

/**
 * 成就进度：未解锁时给出「当前 / 目标」，让玩家看到还差多少。
 *
 * 击杀类读累计击杀、武器大师读累计波数、武器成就读对应的累计统计；
 * 其余没有可累计的数值，就按 0/1 显示（已解锁统一显示成满）。
 */
export function achievementProgress(
  id: AchievementId,
  context: { lifetimeKills: number; clearedWaves: number; stats?: LifetimeStats },
  unlocked: boolean,
): { current: number; goal: number } {
  const goal = ACHIEVEMENT_GOALS[id];
  if (unlocked) return { current: goal, goal };
  const stats = context.stats ?? freshLifetimeStats();
  const raw = id === 'kills-100' || id === 'kills-1000' || id === 'kills-5000' ? context.lifetimeKills
    : id === 'weapon-master' ? context.clearedWaves
    : id === 'lightning-king' ? stats.lightning
    : id === 'laser-lover' ? stats.laserDamage
    : id === 'reaper-self' ? stats.swallow
    : id === 'blast-king' ? stats.explosion
    : id === 'ice-throne' ? stats.freeze
    : 0;
  return { current: Math.max(0, Math.min(goal, Math.floor(raw))), goal };
}

const ACHIEVEMENTS_KEY = 'undead-tower.achievements-v1';
/** 累计击杀数：跨局累加，小试牛刀 / 大展身手 / 无人可挡 按它判定。 */
const LIFETIME_KILLS_KEY = 'undead-tower.lifetime-kills-v1';
/** 跨局的武器统计：闪电、激光伤害、吞噬、爆炸、冰冻。 */
const LIFETIME_STATS_KEY = 'undead-tower.lifetime-stats-v1';

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

export function readAchievements(): AchievementId[] {
  try {
    const raw = store()?.getItem(ACHIEVEMENTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return ACHIEVEMENT_IDS.filter(id => parsed.includes(id));
  } catch {
    return [];
  }
}

/** 解锁一条成就；已解锁过返回 false，方便上层只对新解锁弹提示。 */
export function unlockAchievement(id: AchievementId): boolean {
  const known = new Set(readAchievements());
  if (known.has(id)) return false;
  known.add(id);
  try { store()?.setItem(ACHIEVEMENTS_KEY, JSON.stringify(ACHIEVEMENT_IDS.filter(item => known.has(item)))); }
  catch { /* 隐私模式下本次会话内仍然算解锁 */ }
  return true;
}

export function clearAchievements() {
  try {
    store()?.removeItem(ACHIEVEMENTS_KEY);
    store()?.removeItem(LIFETIME_KILLS_KEY);
    store()?.removeItem(LIFETIME_STATS_KEY);
  } catch { /* 同上 */ }
}

export function readLifetimeKills(): number {
  try {
    const value = Number(store()?.getItem(LIFETIME_KILLS_KEY));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

/** 把本局击杀累加进总击杀并落盘，返回累加后的值。 */
export function addLifetimeKills(kills: number, previous = readLifetimeKills()): number {
  const next = Math.max(0, Math.floor(previous)) + Math.max(0, Math.floor(kills));
  try { store()?.setItem(LIFETIME_KILLS_KEY, String(next)); } catch { /* 同上 */ }
  return next;
}

export function readLifetimeStats(): LifetimeStats {
  const stats = freshLifetimeStats();
  try {
    const raw = store()?.getItem(LIFETIME_STATS_KEY);
    if (!raw) return stats;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return stats;
    for (const key of Object.keys(stats) as (keyof LifetimeStats)[]) {
      const value = Number((parsed as Record<string, unknown>)[key]);
      stats[key] = Number.isFinite(value) && value > 0 ? value : 0;
    }
  } catch { /* 存档损坏时按 0 处理 */ }
  return stats;
}

/** 把本局的增量累加进跨局统计，返回累加后的总值。 */
export function addLifetimeStats(delta: Partial<LifetimeStats>): LifetimeStats {
  const current = readLifetimeStats();
  const next = freshLifetimeStats();
  for (const key of Object.keys(next) as (keyof LifetimeStats)[]) {
    next[key] = Math.max(0, current[key] + Math.max(0, Number(delta[key]) || 0));
  }
  try { store()?.setItem(LIFETIME_STATS_KEY, JSON.stringify(next)); } catch { /* 同上 */ }
  return next;
}

/** 累计击杀到了哪一档；返回这次新跨过的成就，按阈值从低到高。 */
export function killMilestones(crossed: number): AchievementId[] {
  const unlocked: AchievementId[] = [];
  if (crossed >= 100) unlocked.push('kills-100');
  if (crossed >= 1000) unlocked.push('kills-1000');
  if (crossed >= 5000) unlocked.push('kills-5000');
  return unlocked;
}

/** 上传结果决定「榜上有名」：只有真的进了榜（result=OK）才算。 */
export function achievementsForUpload(result: string): AchievementId[] {
  return result === 'OK' ? ['leaderboard'] : [];
}

/**
 * 自检用的存档快照：验收会把成就全部写成解锁状态，
 * 跑完再用它原样写回，玩家的真实进度不会被测试覆盖。
 */
export interface AchievementSnapshot { achievements: string | null; lifetimeKills: string | null; lifetimeStats: string | null }

export function snapshotAchievementProgress(): AchievementSnapshot {
  return {
    achievements: store()?.getItem(ACHIEVEMENTS_KEY) ?? null,
    lifetimeKills: store()?.getItem(LIFETIME_KILLS_KEY) ?? null,
    lifetimeStats: store()?.getItem(LIFETIME_STATS_KEY) ?? null,
  };
}

export function restoreAchievementProgress(snapshot: AchievementSnapshot) {
  const storage = store();
  if (!storage) return;
  try {
    if (snapshot.achievements === null) storage.removeItem(ACHIEVEMENTS_KEY);
    else storage.setItem(ACHIEVEMENTS_KEY, snapshot.achievements);
    if (snapshot.lifetimeKills === null) storage.removeItem(LIFETIME_KILLS_KEY);
    else storage.setItem(LIFETIME_KILLS_KEY, snapshot.lifetimeKills);
    if (snapshot.lifetimeStats === null) storage.removeItem(LIFETIME_STATS_KEY);
    else storage.setItem(LIFETIME_STATS_KEY, snapshot.lifetimeStats);
  } catch { /* 存储不可写时保持现状 */ }
}

/**
 * 结算时补判「本局才能决定」的成就。
 *
 * 硬核玩家 / 纯净瞄准都要至少坚持到第 20 波；武器类按跨局累计统计判定；
 * 「你好，再见」要求第 20 波的 BOSS 在 15 秒内被击杀。
 */
export function runAchievements({ reachedWave, aimAssist, skillUses, stats, bossWave, bossClearSeconds }: {
  reachedWave: number; aimAssist: boolean; skillUses: number;
  stats?: LifetimeStats; bossWave?: number; bossClearSeconds?: number;
}): AchievementId[] {
  const unlocked: AchievementId[] = [];
  if (reachedWave >= 20) {
    if (!aimAssist) unlocked.push('hardcore');
    if (skillUses === 0) unlocked.push('pure-aim');
  }
  const lifetime = stats ?? readLifetimeStats();
  if (lifetime.lightning >= ACHIEVEMENT_GOALS['lightning-king']) unlocked.push('lightning-king');
  if (lifetime.laserDamage >= ACHIEVEMENT_GOALS['laser-lover']) unlocked.push('laser-lover');
  if (lifetime.swallow >= ACHIEVEMENT_GOALS['reaper-self']) unlocked.push('reaper-self');
  if (lifetime.explosion >= ACHIEVEMENT_GOALS['blast-king']) unlocked.push('blast-king');
  if (lifetime.freeze >= ACHIEVEMENT_GOALS['ice-throne']) unlocked.push('ice-throne');
  if (bossWave === 20 && (bossClearSeconds ?? Number.POSITIVE_INFINITY) <= 15) unlocked.push('hello-goodbye');
  return unlocked;
}
