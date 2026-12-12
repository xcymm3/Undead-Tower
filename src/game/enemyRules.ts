import { ENEMY_RULES } from './config';
import type { Zombie } from './encounter';

/** Shared by live encounters and the balance agent. Armour never regenerates. */
export function enemyDamage(zombie: Zombie, _head: boolean, damage: number) {
  const armorDamage = Math.min(zombie.armorHealth, damage);
  return { armorDamage, healthDamage: damage };
}

export function triggerRage(zombie: Zombie) {
  // 「狂暴者」种类与带 berserk 标记的僵尸共用半血狂暴规则（狂暴标记已不再由地狱波产生）。
  const rages = zombie.kind === 'berserker' || zombie.berserk === true;
  if (!rages || zombie.enraged || zombie.health <= 0 || zombie.health > zombie.maxHealth * ENEMY_RULES.berserker.threshold) return false;
  zombie.enraged = true;
  return true;
}

export function interruptSpecial(zombie: Zombie) {
  if (zombie.health <= 0) return null;
  if (zombie.kind === 'charger' && zombie.specialState === 'windup') {
    // 硬直期间 specialState 不是 ready，本身就不会蓄力；冷却清零才能让硬直结束立刻重新蓄力。
    zombie.specialState = 'staggered'; zombie.specialRemaining = ENEMY_RULES.charger.staggerDuration; zombie.specialCooldown = 0;
    return 'charger-interrupted' as const;
  }
  return null;
}
