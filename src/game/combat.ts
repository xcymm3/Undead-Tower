import type { Encounter } from './encounter';
import type { Firearm } from './firearm';
import type { WeaponDefinition, WeaponId } from './weapons';
import { skillStats, criticalStats } from './upgrades';
import { seededRandom } from './geometry';
import type { UpgradeLevels, SkillStats } from './upgrades';

export interface ShotContext { weapon: WeaponDefinition; skill: SkillStats; active: boolean; targetLimit: number; criticalMultiplier: number; projectiles: readonly boolean[]; }
export const criticalRandom = (seed: number) => seededRandom(seed ^ 0x6c8e9cf5);
/** One roll per emitted ray, including misses; penetration never rolls again. */
export function createShot(weapon: WeaponDefinition, levels: UpgradeLevels, active: boolean, random: () => number): ShotContext {
  const critical = criticalStats(weapon.id, levels, active);
  return { weapon, skill: skillStats(weapon.id, levels), active, targetLimit: active && weapon.id === 'sniper' ? Infinity : 1, criticalMultiplier: critical.multiplier,
    projectiles: Array.from({ length: projectileCount(weapon.id, active) }, () => random() < critical.chance) };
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
export function projectileCount(weapon: WeaponId, active: boolean) { return active && weapon === 'pistol' ? 2 : 1; }
export function hitWithShot(encounter: Encounter, shot: ShotContext, id: number, head: boolean, hand = 0) {
  const { weapon, skill, active } = shot;
  const headMultiplier = weapon.headMultiplier ?? 2;
  const critical = shot.projectiles[hand] === true;
  const multiplier = active ? skill.damageMultiplier * (hand ? skill.offhandMultiplier : 1) : 1;
  const damage = weapon.damage * multiplier * (head ? headMultiplier : 1) * (critical ? shot.criticalMultiplier : 1);
  const result = encounter.hit(id, head, damage);
  if (!result) return null;
  if (active && !result.killed && weapon.id === 'p90') encounter.slow(id, skill.slowFraction, skill.slowDuration);
  return { ...result, critical };
}

export function finishShot(shot: ShotContext, gun: Firearm, random: () => number) {
  if (shot.active && shot.weapon.id === 'sniper' && shot.skill.ammoRefundChance > 0 && random() < shot.skill.ammoRefundChance) {
    gun.ammo = Math.min(gun.definition.capacity, gun.ammo + 1);
  }
}
