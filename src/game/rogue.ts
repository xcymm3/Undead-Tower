import type { WeaponDefinition, WeaponId } from './weapons';
import type { ZombieKind } from './config';
import { ENEMY_RULES, ZOMBIE_KINDS } from './config';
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
const DIFFICULTY_STEP = 3;
// 玩家每清一波获得一次升级，敌群按旧曲线的 1、4、7、10 档取样。
const difficultyTier = (wave: number) => 1 + (wave - 1) * DIFFICULTY_STEP;
export const ENEMY_INTEL: Partial<Record<ZombieKind, { wave: number; tip: string }>> = {
  football: { wave: 2, tip: '橄榄球僵尸：移动很快，优先拦截' },
  wizard: { wave: 3, tip: '巫师：非致命受击后 0.5 秒瞬移，重新寻找目标' },
  giant: { wave: 5, tip: '巨人：体型巨大但缓慢，集中火力并留意其他通路' },
  charger: { wave: 7, tip: '突进者：蓄力时射击可打断，否则会沿通路高速突进' },
  howler: { wave: 8, tip: '号令者：举杖时优先击杀，避免附近尸群获得加速' },
  berserker: { wave: 9, tip: `狂暴者：生命降至${Math.round(ENEMY_RULES.berserker.threshold * 100)}%后永久狂暴，保留爆发火力完成击杀` },
};
export const waveIntel = (wave: number) => Object.values(ENEMY_INTEL).filter(intel => intel.wave === wave).map(intel => intel.tip);

/**
 * The opening twenty waves are hand-authored pressure checkpoints rather than
 * a formula that accidentally trades the horde away for armoured targets.
 * Normal zombies remain the readable baseline; role enemies add decisions.
 */
const WAVE_COMPOSITIONS: Partial<Record<ZombieKind, number>>[] = [
  { normal: 10 },
  { normal: 12 },
  { normal: 14, cone: 2 },
  { normal: 15, cone: 3, football: 1 },
  { normal: 16, cone: 4, bucket: 2, football: 1 },
  { normal: 17, cone: 4, bucket: 3, football: 1, wizard: 1 },
  { normal: 18, cone: 5, bucket: 4, football: 1, wizard: 1 },
  { normal: 18, cone: 6, bucket: 4, football: 2, giant: 1, wizard: 1 },
  { normal: 19, cone: 6, bucket: 5, football: 2, giant: 1, wizard: 1 },
  { normal: 20, cone: 7, bucket: 5, football: 2, giant: 1, wizard: 2 },
  { normal: 20, cone: 7, bucket: 6, football: 2, giant: 1, wizard: 2 },
  { normal: 21, cone: 7, bucket: 6, football: 2, giant: 1, wizard: 2 },
  { normal: 21, cone: 8, bucket: 6, football: 3, giant: 1, wizard: 2, charger: 1 },
  { normal: 22, cone: 8, bucket: 7, football: 3, giant: 1, wizard: 2, charger: 1 },
  { normal: 22, cone: 8, bucket: 7, football: 3, giant: 2, wizard: 2, charger: 2, howler: 1 },
  { normal: 22, cone: 9, bucket: 7, football: 3, giant: 2, wizard: 3, charger: 2, howler: 1 },
  { normal: 23, cone: 9, bucket: 8, football: 4, giant: 2, wizard: 3, charger: 2, howler: 1 },
  { normal: 23, cone: 9, bucket: 8, football: 4, giant: 2, wizard: 3, charger: 3, howler: 1, berserker: 1 },
  { normal: 24, cone: 10, bucket: 8, football: 4, giant: 3, wizard: 3, charger: 3, howler: 2, berserker: 1 },
  { normal: 24, cone: 10, bucket: 9, football: 5, giant: 3, wizard: 4, charger: 3, howler: 2, berserker: 2 },
];
function baseWaveCounts(wave: number) {
  if (!Number.isSafeInteger(wave) || wave < 1) throw new Error('Invalid wave');
  const counts = Object.fromEntries(KINDS.map(kind => [kind, 0])) as Record<ZombieKind, number>;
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
  counts.normal += Math.floor((afterCheckpoint + 1) / 2);
  counts.cone += Math.floor(afterCheckpoint / 3);
  counts.bucket += Math.floor(afterCheckpoint / 4);
  const rotation: ZombieKind[] = ['football', 'charger', 'wizard', 'howler', 'giant', 'berserker'];
  const addedRoles = afterCheckpoint + Math.floor(Math.max(0, afterCheckpoint - 8) ** 2 / 8);
  // 第 8 波原有的两个新增名额中只保留橄榄球。第 9 波起，
  // 原基准表的 4 个游走者名额及全部后续增量在六类特殊敌人间轮分。
  const specialSlots = wave === 8 ? 1 : addedRoles + 4;
  rotation.forEach((kind, index) => {
    counts[kind] += Math.floor(specialSlots / rotation.length) + Number(index < specialSlots % rotation.length);
  });
  return counts;
}
// 只在普通、路障、铁桶之间重新分配基础名额，特殊敌人沿用原波表。
const fifthTier = WAVE_COMPOSITIONS[difficultyTier(5) - 1];
const fixedConeCount = (fifthTier.normal ?? 0) + (fifthTier.cone ?? 0);

export function originalWaveCounts(wave: number) {
  const counts = baseWaveCounts(wave);
  if (wave < 3) return counts;
  const normalAndCone = counts.normal + counts.cone;
  counts.normal = wave < 5 ? 18 : 0;
  if (wave < 6) {
    counts.cone = normalAndCone - counts.normal;
  } else {
    counts.cone = wave < 10 ? fixedConeCount : 0;
    counts.bucket += normalAndCone - counts.cone;
  }
  return counts;
}

/** 在原第 3、4 波后各加一次清波与升级，其余波次沿用原有配额。 */
export function waveCounts(wave: number) {
  if (wave === 4) return { ...originalWaveCounts(3), cone: 7, bucket: 5, football: 2 };
  if (wave === 6) return { ...originalWaveCounts(4), normal: 9, cone: 19, bucket: 6, football: 3 };
  const inserted = Number(wave > 4) + Number(wave > 6);
  return originalWaveCounts(wave - inserted);
}
// 每波首只立即出现；常见波次把剩余出怪时间控制在约 11 秒内。
export function waveRate(wave: number) {
  const total = Object.values(waveCounts(wave)).reduce((sum, count) => sum + count, 0);
  return Math.min(10, Math.max(1.6, (total - 1) / 11));
}
export function waveEnemies(wave: number, random: () => number) {
  const counts = waveCounts(wave);
  const enemies = shuffle(KINDS.flatMap(kind => Array<ZombieKind>(counts[kind]).fill(kind)), random);
  const debut = KINDS.filter(kind => ENEMY_INTEL[kind]?.wave === wave);
  for (const kind of debut) enemies.splice(enemies.indexOf(kind), 1);
  return [...debut, ...enemies];
}
export interface RogueResult {
  version: 2; ruleset?: 'skills-v2' | 'waves-v3'; weapon: WeaponId; seed: number; completed: number; failedWave: number; waveKills: number;
  waveTotal: number; clearTime: number; levels: UpgradeLevels;
}
export interface RogueSnapshot {
  wave: number; total: number; remaining: number; completed: number; countdown: number;
  weapon: WeaponId; levels: UpgradeLevels; choices: UpgradeId[]; qualities: ChoiceQualities; stats: WeaponDefinition;
  skill: SkillSnapshot; skillStats: SkillStats;
}
