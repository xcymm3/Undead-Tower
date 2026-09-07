import type { WeaponDefinition, WeaponId } from './weapons';
import type { ZombieKind } from './config';
import { ZOMBIE_KINDS } from './config';
import type { UpgradeLevels, UpgradeId, SkillStats } from './upgrades';
import type { SkillSnapshot } from './skills';
export * from './upgrades';

export const LEGACY_ROGUE_KEY = 'undead-tower.leaderboard.rogue-v1';
export const LEGACY_SIX_ROGUE_KEY = 'undead-tower.leaderboard.rogue-six-v2';
export const ROGUE_KEY = 'undead-tower.leaderboard.rogue-revision-v3';
export function shuffle<T>(values: T[], random: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [values[i], values[j]] = [values[j], values[i]]; }
  return values;
}
const KINDS = ZOMBIE_KINDS;
export const ENEMY_INTEL: Partial<Record<ZombieKind, { wave: number; tip: string }>> = {
  football: { wave: 4, tip: '橄榄球僵尸：移动很快，优先拦截' },
  wizard: { wave: 6, tip: '巫师：非致命受击后瞬移，重新寻找目标' },
  giant: { wave: 8, tip: '巨人：体型巨大但缓慢，集中火力并留意其他通路' },
  skitter: { wave: 10, tip: '游走者：左右变向接近，持续跟枪或用散弹覆盖' },
  charger: { wave: 13, tip: '突进者：蓄力时射击可打断，否则会沿通路高速突进' },
  howler: { wave: 15, tip: '号令者：打断蓄势或优先击杀，避免附近尸群获得加速' },
  berserker: { wave: 18, tip: '狂暴者：生命降至40%后永久狂暴，保留爆发火力完成击杀' },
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
  { normal: 20, cone: 7, bucket: 5, football: 2, giant: 1, wizard: 2, skitter: 1 },
  { normal: 20, cone: 7, bucket: 6, football: 2, giant: 1, wizard: 2, skitter: 1 },
  { normal: 21, cone: 7, bucket: 6, football: 2, giant: 1, wizard: 2, skitter: 2 },
  { normal: 21, cone: 8, bucket: 6, football: 3, giant: 1, wizard: 2, skitter: 2, charger: 1 },
  { normal: 22, cone: 8, bucket: 7, football: 3, giant: 1, wizard: 2, skitter: 2, charger: 1 },
  { normal: 22, cone: 8, bucket: 7, football: 3, giant: 2, wizard: 2, skitter: 2, charger: 2, howler: 1 },
  { normal: 22, cone: 9, bucket: 7, football: 3, giant: 2, wizard: 3, skitter: 2, charger: 2, howler: 1 },
  { normal: 23, cone: 9, bucket: 8, football: 4, giant: 2, wizard: 3, skitter: 3, charger: 2, howler: 1 },
  { normal: 23, cone: 9, bucket: 8, football: 4, giant: 2, wizard: 3, skitter: 3, charger: 3, howler: 1, berserker: 1 },
  { normal: 24, cone: 10, bucket: 8, football: 4, giant: 3, wizard: 3, skitter: 3, charger: 3, howler: 2, berserker: 1 },
  { normal: 24, cone: 10, bucket: 9, football: 5, giant: 3, wizard: 4, skitter: 4, charger: 3, howler: 2, berserker: 2 },
];
export function waveCounts(wave: number) {
  if (!Number.isSafeInteger(wave) || wave < 1) throw new Error('Invalid wave');
  const counts = Object.fromEntries(KINDS.map(kind => [kind, 0])) as Record<ZombieKind, number>;
  const authored = WAVE_COMPOSITIONS[wave - 1];
  if (authored) {
    for (const kind of KINDS) counts[kind] = authored[kind] ?? 0;
    return counts;
  }
  const afterCheckpoint = wave - WAVE_COMPOSITIONS.length;
  const checkpoint = WAVE_COMPOSITIONS[WAVE_COMPOSITIONS.length - 1];
  for (const kind of KINDS) counts[kind] = checkpoint[kind] ?? 0;
  // Post-20 is intentionally open-ended: the horde continues to grow while a
  // rotating role quota rewards a coherent build instead of a single DPS check.
  counts.normal += Math.floor((afterCheckpoint + 1) / 2);
  counts.cone += Math.floor(afterCheckpoint / 3);
  counts.bucket += Math.floor(afterCheckpoint / 4);
  const unlocked = (Object.entries(ENEMY_INTEL) as [ZombieKind, { wave: number; tip: string }][]).filter(([, intel]) => intel.wave <= wave).map(([kind]) => kind);
  const rotation: ZombieKind[] = ['skitter', 'football', 'charger', 'wizard', 'howler', 'giant', 'berserker'];
  const addedRoles = afterCheckpoint + Math.floor(Math.max(0, afterCheckpoint - 8) ** 2 / 8);
  for (let index = 0; index < addedRoles; index++) counts[rotation[index % unlocked.length]]++;
  return counts;
}
// 波内恒定速率：前十波允许新手建立构筑，之后用稳定斜率收紧清场窗口。
export const waveRate = (wave: number) => Math.min(10, .75 + .09 * (wave - 1) + .025 * Math.max(0, wave - 10));
export function waveEnemies(wave: number, random: () => number) {
  const counts = waveCounts(wave);
  const enemies = shuffle(KINDS.flatMap(kind => Array<ZombieKind>(counts[kind]).fill(kind)), random);
  const first = KINDS.find(kind => ENEMY_INTEL[kind]?.wave === wave);
  if (first) enemies.unshift(...enemies.splice(enemies.indexOf(first), 1));
  return enemies;
}
export interface RogueResult {
  version: 2; weapon: WeaponId; seed: number; completed: number; failedWave: number; waveKills: number;
  waveTotal: number; clearTime: number; levels: UpgradeLevels;
}
export interface RogueSnapshot {
  wave: number; total: number; remaining: number; completed: number; countdown: number;
  weapon: WeaponId; levels: UpgradeLevels; choices: UpgradeId[]; stats: WeaponDefinition;
  skill: SkillSnapshot; skillStats: SkillStats;
}
