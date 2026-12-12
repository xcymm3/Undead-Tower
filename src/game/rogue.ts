import type { WeaponDefinition, WeaponId } from './weapons';
import type { ZombieKind } from './config';
import { BOSS_WAVE_INTERVAL, BOSS_WAVE_SPAWN_RATE_SCALE, isBossWave, SURVIVAL, ZOMBIE_KINDS } from './config';
import waves from '../../configs/waves.json';
import type { UpgradeLevels, UpgradeId, ChoiceQualities, SkillStats } from './upgrades';
import type { SkillSnapshot } from './skills';
export * from './upgrades';

export const LEGACY_ROGUE_KEY = 'undead-tower.leaderboard.rogue-v1';
export const LEGACY_SIX_ROGUE_KEY = 'undead-tower.leaderboard.rogue-six-v2';
export const ROGUE_KEY = 'undead-tower.leaderboard.rogue-blitz-v4';
export function shuffle<T>(values: T[], random: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [values[i], values[j]] = [values[j], values[i]]; }
  return values;
}
const KINDS = ZOMBIE_KINDS;
const DIFFICULTY_STEP = waves.difficultyStep;
// 旧曲线：玩家每清一波获得一次升级，敌群按固定档位取样。现表只用于复核历史成绩。
const difficultyTier = (wave: number) => 1 + (wave - 1) * DIFFICULTY_STEP;
/** 插入波的位置来自 configs/waves.json 的 inserted 键；其余波号按插入数量前移。 */
/** 狙击手的登场波与分档数量：8 波起 1 只、13 波起 2 只、21 波起 4 只。 */
export const SNIPER_DEBUT_WAVE = 8;
export const sniperCountFor = (wave: number) => (wave >= 21 ? 4 : wave >= 13 ? 2 : wave >= SNIPER_DEBUT_WAVE ? 1 : 0);

const INSERTED_WAVES = Object.fromEntries(Object.entries(waves.inserted).map(([key, counts]) => [Number(key.replace('wave', '')), counts])) as Record<number, Partial<Record<ZombieKind, number>>>;
const INSERTED_NUMBERS = Object.keys(INSERTED_WAVES).map(Number).sort((a, b) => a - b);
const insertedWave = (wave: number) => INSERTED_NUMBERS.includes(wave);
/**
 * 显示波号 → 基准波号。
 * 第 2、4 波是新增的插入波，其后的插入波整体后移两波；
 * 从第 13 波起改回与原版显示波号一一对应（原版第 13 波之前有 5 个插入波：
 * 4、6、8、10、12），这样第 11、12 波复用原 10、12 的难度后，
 * 后续波次仍落在原版同一档，不会跟着错位。
 */
const SHIFT_FROM_WAVE = 13;
const SHIFT_AMOUNT = 5;
const sourceWave = (wave: number) => wave >= SHIFT_FROM_WAVE
  ? wave - SHIFT_AMOUNT
  : wave - INSERTED_NUMBERS.filter(number => number < wave).length;
export const ENEMY_INTEL = waves.intel as Partial<Record<ZombieKind, { wave: number; tip: string }>>;
export const waveIntel = (wave: number) => Object.values(ENEMY_INTEL).filter(intel => intel.wave === wave).map(intel => intel.tip);

/**
 * 前二十波是手写的压力检查点，全部来自 configs/waves.json 的 base.wave1–wave20。
 * 普通僵尸保持可读基线，特殊敌人只增加决策点。
 */
const BASE_WAVES = waves.base as Record<string, Partial<Record<ZombieKind, number>>>;
const WAVE_COMPOSITIONS: Partial<Record<ZombieKind, number>>[] = Object.keys(BASE_WAVES)
  .map(key => Number(key.replace('wave', '')))
  .sort((a, b) => a - b)
  .map(wave => BASE_WAVES[`wave${wave}`]);
function countsFrom(source: Partial<Record<ZombieKind, number>>) {
  const counts = Object.fromEntries(KINDS.map(kind => [kind, 0])) as Record<ZombieKind, number>;
  for (const kind of KINDS) counts[kind] = source[kind] ?? 0;
  return counts;
}
function baseWaveCounts(wave: number, displayWave = wave) {
  if (!Number.isSafeInteger(wave) || wave < 1) throw new Error('Invalid wave');
  const counts = countsFrom({});
  const tier = difficultyTier(wave);
  const authored = WAVE_COMPOSITIONS[tier - 1];
  if (authored) {
    for (const kind of KINDS) counts[kind] = authored[kind] ?? 0;
    return counts;
  }
  const afterCheckpoint = tier - WAVE_COMPOSITIONS.length;
  const checkpoint = WAVE_COMPOSITIONS[WAVE_COMPOSITIONS.length - 1];
  for (const kind of KINDS) counts[kind] = checkpoint[kind] ?? 0;
  // Post-20 is intentionally open-ended: the horde continues to grow while a
  // rotating role quota rewards a coherent build instead of a single DPS check.
  // 波后成长曲线同样来自 configs/waves.json 的 growth。
  const growth = waves.growth;
  counts.normal += Math.floor((afterCheckpoint + 1) / growth.normalEvery);
  counts.cone += Math.floor(afterCheckpoint / growth.coneEvery);
  counts.bucket += Math.floor(afterCheckpoint / growth.bucketEvery);
  const rotation: ZombieKind[] = ['football', 'charger', 'wizard', 'howler', 'giant', 'berserker'];
  const addedRoles = afterCheckpoint + Math.floor(Math.max(0, afterCheckpoint - growth.roleRampStart) ** 2 / growth.roleRampDivisor);
  // 第 8 波（显示的波号）原有的两个新增名额中只保留橄榄球；插入波改动基准波号后
  // 仍按显示波号判断，避免其他波次被误降档。第 9 波起，原基准表的 4 个游走者名额
  // 及全部后续增量在六类特殊敌人间轮分。
  const specialSlots = displayWave === 8 ? growth.wave8SpecialSlots : addedRoles + growth.addedRoleBase;
  rotation.forEach((kind, index) => {
    counts[kind] += Math.floor(specialSlots / rotation.length) + Number(index < specialSlots % rotation.length);
  });
  return counts;
}
// 只在普通、路障、铁桶之间重新分配基础名额，特殊敌人沿用原波表。
const fifthTier = WAVE_COMPOSITIONS[difficultyTier(5) - 1];
const fixedConeCount = (fifthTier.normal ?? 0) + (fifthTier.cone ?? 0);

/** 插入两波之前的波表；历史成绩复核仍按原波号计算。 */
export function legacyWaveCounts(wave: number, displayWave = wave) {
  const counts = baseWaveCounts(wave, displayWave);
  if (wave < 3) return counts;
  const legacy = waves.legacy;
  const normalAndCone = counts.normal + counts.cone;
  counts.normal = wave < legacy.normalUntilWave ? legacy.normalPerWave : 0;
  if (wave < legacy.coneModeUntilWave) {
    counts.cone = normalAndCone - counts.normal;
  } else {
    counts.cone = wave < legacy.coneUntilWave ? fixedConeCount : 0;
    counts.bucket += normalAndCone - counts.cone;
  }
  return counts;
}

/**
 * 第 5 波之后：普通僵尸名额全部转为路障（路障僵尸）；
 * 第 8 波之后：普通与路障名额再全部转为铁桶（铁桶僵尸）。
 * 总名额不变，只换种类，特殊敌人沿用原波表。
 */
/** 普通模式的波数；第 21 波起阵容固定为这一波的配置。 */
const CLASSIC_WAVE_COUNT = 20;

export function waveCounts(wave: number): Record<ZombieKind, number> {
  if (!Number.isSafeInteger(wave) || wave < 1) throw new Error('Invalid wave');
  // 第 21 波起人数不再增长：沿用第 20 波的阵容（141 只，种类配比也一样），
  // 无尽模式的压力只来自血量倍率与刷怪节奏，而不是无限膨胀的人数。
  // 无尽沿用第 20 波阵容，但狙击手按 21 波起的档位补到 4 只。
  if (wave > CLASSIC_WAVE_COUNT) return { ...waveCounts(CLASSIC_WAVE_COUNT), sniper: sniperCountFor(wave) };
  const counts = insertedWave(wave) ? countsFrom(INSERTED_WAVES[wave]!) : legacyWaveCounts(sourceWave(wave), wave);
  if (wave > 8) { counts.bucket += counts.normal + counts.cone; counts.normal = 0; counts.cone = 0; }
  else if (wave > 5) { counts.cone += counts.normal; counts.normal = 0; }
  // 狙击手从第 14 波起固定每波两只；无尽模式沿用第 20 波阵容，也带着这两只。
  counts.sniper = sniperCountFor(wave);
  return counts;
}
// 每波首只立即出现；速率随本波人数上升，但单只间隔最快 0.5 秒（2 只/秒）后不再加快。
// Boss 波的入口小怪再减半：舞王在场时名单刷完会循环重放，2 只/秒再叠加起舞召唤太挤。
// 只动入口速率；起舞召唤由 BOSS_SKILL_INTERVAL 独立控制，仍按原节拍。
export function waveRate(wave: number) {
  const total = Object.values(waveCounts(wave)).reduce((sum, count) => sum + count, 0);
  const base = Math.min(SURVIVAL.maxSpawnRate, Math.max(waves.minRate, (total - 1) / waves.rateWindow));
  return isBossWave(wave) ? base * BOSS_WAVE_SPAWN_RATE_SCALE : base;
}

/**
 * 每种敌人的真实首次登场波次：直接扫波表得出，不维护第二份手写数据。
 * 图鉴的「第 N 波起登场」用它，波表改了也不会漂移。
 */
const DEBUT_WAVES: Partial<Record<ZombieKind, number>> = (() => {
  const found: Partial<Record<ZombieKind, number>> = {};
  for (let wave = 1; wave <= 40; wave++) {
    const counts = waveCounts(wave);
    for (const kind of KINDS) if (found[kind] === undefined && counts[kind] > 0) found[kind] = wave;
  }
  return found;
})();
/** 舞王僵尸不写在波表里（每 10 波由 Boss 波单独投放），登场波按规则直接补上，否则图鉴会显示第 0/1 波。 */
DEBUT_WAVES.dancer = BOSS_WAVE_INTERVAL;
export const debutWave = (kind: ZombieKind) => DEBUT_WAVES[kind] ?? 0;
export function waveEnemies(wave: number, random: () => number) {
  const counts = waveCounts(wave);
  const enemies = shuffle(KINDS.flatMap(kind => Array<ZombieKind>(counts[kind]).fill(kind)), random);
  // 队列前置只针对带提示的特殊敌人；普通/路障/铁桶的首次出场交给波表自然铺开。
  const debut = KINDS.filter(kind => ENEMY_INTEL[kind]?.wave === wave);
  for (const kind of debut) enemies.splice(enemies.indexOf(kind), 1);
  return [...debut, ...enemies];
}
export interface RogueResult {
  version: 2; ruleset?: 'skills-v2'; weapon: WeaponId; seed: number; completed: number; failedWave: number; waveKills: number;
  waveTotal: number; clearTime: number; levels: UpgradeLevels;
  /** 对局模式：普通模式在通关时带 won 标记；旧成绩没有这个字段，按无尽模式读。 */
  runMode?: 'classic' | 'endless';
  won?: boolean;
}
export interface RogueSnapshot {
  wave: number; total: number; remaining: number; completed: number; countdown: number;
  weapon: WeaponId; levels: UpgradeLevels; choices: UpgradeId[]; qualities: ChoiceQualities; stats: WeaponDefinition;
  skill: SkillSnapshot; skillStats: SkillStats; rerolls: number;
}
