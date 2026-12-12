/**
 * 天赋：主菜单里用「天赋点」永久提升的七条属性。
 *
 * 天赋点按结算击杀 1:1 发放，所以这里只关心「等级 → 效果」的换算与存档，
 * 具体怎么作用到玩法由 Game 读取 `talentEffects()` 后接进各系统。
 */
export type TalentId = 'health' | 'regen' | 'damage' | 'critical' | 'luck' | 'reroll' | 'guarantee';

export interface TalentDefinition {
  id: TalentId;
  name: string;
  /** 每级的效果，写成一句话；等级与价格单独给。 */
  effect: string;
  maxLevel: number;
  /** 每一级的价格，长度与 maxLevel 一致。 */
  prices: readonly number[];
}

export const TALENTS: readonly TalentDefinition[] = [
  { id: 'health', name: '生命', effect: '每级 +20 生命上限', maxLevel: 5, prices: [20, 50, 100, 500, 1000] },
  { id: 'regen', name: '回复', effect: '每级 +1 每秒生命恢复（受伤后停 5 秒）', maxLevel: 5, prices: [20, 50, 100, 500, 1000] },
  { id: 'damage', name: '伤害', effect: '每级 +5% 武器伤害', maxLevel: 5, prices: [20, 50, 100, 500, 1000] },
  { id: 'critical', name: '暴击', effect: '每级 +5% 暴击率', maxLevel: 3, prices: [20, 50, 100] },
  { id: 'luck', name: '幸运', effect: '每级 +20% 专属出现率', maxLevel: 5, prices: [20, 50, 100, 500, 1000] },
  { id: 'reroll', name: '刷新', effect: '每级 +1 次三选一刷新', maxLevel: 5, prices: [20, 50, 100, 500, 1000] },
  { id: 'guarantee', name: '保底', effect: '每五波必出一次专属升级', maxLevel: 1, prices: [20] },
];

export type TalentLevels = Record<TalentId, number>;

export const freshTalentLevels = (): TalentLevels => ({ health: 0, regen: 0, damage: 0, critical: 0, luck: 0, reroll: 0, guarantee: 0 });

const LEVELS_KEY = 'undead-tower.talents-v1';
const POINTS_KEY = 'undead-tower.talent-points-v1';

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

const clampLevel = (id: TalentId, value: number) => {
  const definition = TALENTS.find(item => item.id === id)!;
  return Math.max(0, Math.min(definition.maxLevel, Number.isFinite(value) ? Math.floor(value) : 0));
};

export function readTalents(): TalentLevels {
  const levels = freshTalentLevels();
  try {
    const raw = store()?.getItem(LEVELS_KEY);
    if (!raw) return levels;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return levels;
    for (const item of TALENTS) levels[item.id] = clampLevel(item.id, Number((parsed as Record<string, unknown>)[item.id]));
  } catch { /* 存档损坏时按全 0 级处理 */ }
  return levels;
}

export function writeTalents(levels: TalentLevels) {
  try { store()?.setItem(LEVELS_KEY, JSON.stringify(levels)); } catch { /* 会话内仍然生效 */ }
}

export function readTalentPoints(): number {
  try {
    const value = Number(store()?.getItem(POINTS_KEY));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

/** 结算发放：按本局击杀 1:1 累加，返回新的余额。 */
export function addTalentPoints(points: number): number {
  const next = Math.max(0, readTalentPoints() + Math.max(0, Math.floor(points)));
  try { store()?.setItem(POINTS_KEY, String(next)); } catch { /* 同上 */ }
  return next;
}

export function clearTalents() {
  try { store()?.removeItem(LEVELS_KEY); store()?.removeItem(POINTS_KEY); } catch { /* 同上 */ }
}

/**
 * 已买等级一共花掉多少点：按各条天赋的价格表从第 1 级累加到当前级。
 * 等级先夹到合法范围，存档被改坏也不会凭空多返点数。
 */
export function spentTalentPoints(levels: TalentLevels): number {
  return TALENTS.reduce((total, item) => {
    const level = clampLevel(item.id, levels[item.id]);
    let spent = 0;
    for (let at = 0; at < level; at++) spent += item.prices[at];
    return total + spent;
  }, 0);
}

/**
 * 重置天赋：七条等级全部回 0，已花掉的点数连同当前余额一起退回。
 * 以存档为准而不是界面 state，避免两份数据不同步时多返；已经清零再点一次不会重复返点。
 */
export function resetTalents(): { levels: TalentLevels; points: number; refunded: number } {
  const refunded = spentTalentPoints(readTalents());
  const points = readTalentPoints() + refunded;
  const levels = freshTalentLevels();
  writeTalents(levels);
  try { store()?.setItem(POINTS_KEY, String(points)); } catch { /* 会话内仍然生效 */ }
  return { levels, points, refunded };
}

/** 下一级要花多少点；已满级返回 null。 */
export function nextTalentPrice(id: TalentId, levels: TalentLevels): number | null {
  const definition = TALENTS.find(item => item.id === id)!;
  const level = clampLevel(id, levels[id]);
  if (level >= definition.maxLevel) return null;
  return definition.prices[level];
}

/** 买下一级：点数不够或已满级返回 null，成功返回新等级。 */
export function buyTalent(id: TalentId, levels: TalentLevels): { levels: TalentLevels; points: number } | null {
  const price = nextTalentPrice(id, levels);
  if (price === null) return null;
  const points = readTalentPoints();
  if (points < price) return null;
  const next = { ...levels, [id]: clampLevel(id, levels[id]) + 1 };
  try { store()?.setItem(POINTS_KEY, String(points - price)); } catch { /* 同上 */ }
  writeTalents(next);
  return { levels: next, points: points - price };
}

/** 天赋换算出的实际加成；Game 启动时读一次。 */
export function talentEffects(levels: TalentLevels) {
  return {
    /** 生命上限额外加成（点数）。 */
    maxHealthBonus: 20 * levels.health,
    /** 每秒生命恢复：基础 1 点，每级 +1（满级 6 点/秒）。 */
    regenPerSecond: 1 + levels.regen,
    /** 武器伤害倍率（1 = 无加成）。 */
    damageScale: 1 + 0.05 * levels.damage,
    /** 暴击率绝对值加成（0.15 = +15 个百分点）。 */
    criticalBonus: 0.05 * levels.critical,
    /** 专属升级的权重倍率（1 = 无加成）。 */
    luckScale: 1 + 0.2 * levels.luck,
    /** 三选一的刷新次数：基础 0 次，全靠天赋点出来。 */
    rerolls: levels.reroll,
    /** 保底：第 5/10/15/20 波必出一张专属。 */
    exclusiveGuarantee: levels.guarantee > 0,
  };
}
