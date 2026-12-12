import { PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, type Intersection } from 'three';
import { CLASSIC_WAVES, CONFIG, CROWD, ENEMY_RULES, PRESSURE, SURVIVAL, ZOMBIE_TYPES, emptyZombieCounts, hellHealthScale, zombieScale, zombieSpeed, type ZombieKind } from '../src/game/config';
import { Encounter, distanceToBreach, emptyEnemyEventCounts } from '../src/game/encounter';
import { Arsenal } from '../src/game/arsenal';
import { ActiveSkill } from '../src/game/skills';
import { finishShot, createShot, followUpShot, hitWithShot, penetrationScale, projectileCount, projectileHits, criticalRandom, stormScale } from '../src/game/combat';
import { seededRandom } from '../src/game/geometry';
import { Navigation, NAV_RADIUS } from '../src/game/navigation';
import { createWorld } from '../src/game/world';
import { spawnEnemy, visiblePoint } from '../src/game/sceneRules';
import { frameClocks, PREPARATION_SECONDS } from '../src/game/timing';
import { SpawnDirector } from '../src/game/spawn';
import { ZombieField } from '../src/game/zombies';
import { resolveWizardTeleports } from '../src/game/teleport';
import { WEAPONS, type WeaponId } from '../src/game/weapons';
import { applyUpgrade, freshLevels, skillStats, weaponStats, upgradeChoices, SKILLS, UPGRADES, upgradePower, PURE_SHOT_PER_LEVEL, PURE_SHOT_BLOCK_SECONDS, STURDY_MAX_HEALTH_PER_LEVEL, VIGOR_DAMAGE_PER_TEN_HP, UNDYING_CHANCE_STEP, SPREAD_HITS_REQUIRED, SPREAD_SLOW_TARGETS, type ChoiceQualities, type UpgradeId, type UpgradeLevels } from '../src/game/upgrades';
import { rollQualities, waveCounts, waveEnemies, waveRate } from '../src/game/rogue';
import { RogueAgent, chooseAgentUpgrade, strategyFor, type ProfileId, type Strategy } from './rogue-agent';
import { StaticCollision } from './static-collision';

let shared: ReturnType<typeof createArena> | undefined;
function createArena() {
  const scene = new Scene(), world = createWorld(scene); scene.updateMatrixWorld(true);
  return { scene, collision: new StaticCollision(world.surfaces), navigation: new Navigation(world.obstacles), giant: new Navigation(world.obstacles, NAV_RADIUS * zombieScale('giant')) };
}
export interface ChooserRuntime { pureCoverage: number; elapsed: number; healthRatio: number; }
export type UpgradeChooser = (choices: readonly UpgradeId[], levels: UpgradeLevels, qualities: ChoiceQualities, wave: number, runtime?: ChooserRuntime) => UpgradeId | null;
export interface RunOptions { weapon: WeaponId; profile: ProfileId; seed: number; fps: number; seedIndex?: number; maxSeconds?: number; maxWaves?: number; choose?: UpgradeChooser; useWaveUpgrades?: boolean; allowAnyUpgrade?: boolean; healthBonus?: number; regenPerSecond?: number; headOnly?: boolean; endless?: boolean; qualityFor?: (id: UpgradeId) => string; noSkill?: boolean; }
export function simulateRogueRun(options: RunOptions, trace?: (frame: { time: number; wave: number; shots: number; target: number | null; visible: number[]; zombies: { id: number; kind: string; health: number; x: number; z: number }[] }) => void) {
  const { weapon, profile, seed, fps } = options;
  if (![30, 60].includes(fps)) throw new Error('FPS must be 30 or 60');
  const arena = shared ??= createArena();
  const camera = new PerspectiveCamera(CONFIG.camera.fov, 1440 / 900, .025, 220);
  camera.position.set(0, CONFIG.camera.height, 9); camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ'); camera.updateMatrixWorld(true);
  const encounter = new Encounter(); encounter.reset('survival', 'hard'); encounter.setNavigation(arena.navigation, arena.giant);
  encounter.healthBonus = Math.max(0, options.healthBonus ?? 0);
  encounter.health = SURVIVAL.playerHealth + encounter.healthBonus;
  const field = new ZombieField(), arsenal = new Arsenal(), skill = new ActiveSkill();
  arsenal.active = arsenal.requested = WEAPONS.findIndex(w => w.id === weapon);
  const gun = arsenal.gun, agent = new RogueAgent(profile, seed);
  const strategy: Strategy = strategyFor(profile, options.seedIndex ?? Math.max(0, Math.round((seed - 42031) / 177)));
  const waves = seededRandom(seed), upgrades = seededRandom(seed ^ 0x12345678), teleports = seededRandom(seed ^ 0x5a5a5a5a);
  const critical = criticalRandom(seed);
  let criticalHits = 0, criticalHeadHits = 0;
  const enemyEventCounts = emptyEnemyEventCounts();
  let teleportCount = 0;
  const decisions = seededRandom(seed ^ 0x27182818), spawns = new SpawnDirector(seededRandom(seed ^ 0x87654321));
  let levels = freshLevels(), wave = 1, completed = 0, hits = 0, headHits = 0, skillTime = 0, maxAlive = 0, clearTime = 0;
  let observedSpawns = 0, lockedId: number | null = null, preparation = PREPARATION_SECONDS;
  const spawned = emptyZombieCounts(), killedKinds = emptyZombieCounts(), originalKinds = new Map<number, keyof typeof spawned>();
  const upgradeHistory: { wave: number; choices: string[]; selected: string | null; quality?: string; shown?: boolean }[] = [];
  const dt = 1 / fps, aim = new Vector2();
  // 通用卡里不进入 weaponStats 的三项：纯净射击（平时增伤）、强健体魄 / 非人体魄（生命上限）、
  // 不屈不挠（复活）。它们只在 Game 层实现，规则模拟必须自己补上，否则拿了这些牌等于白拿。
  let pureBlockUntil = 0, undyingChance = 1, revives = 0, pureClear = 0, counted = 0;
  const reviveRandom = seededRandom(seed ^ 0x6b1d2f3a);
  encounter.tryRevive = () => {
    if ((levels.undying ?? 0) <= 0) return false;
    if (reviveRandom() >= undyingChance) return false;
    undyingChance = Math.max(0, undyingChance - UNDYING_CHANCE_STEP);
    revives++;
    return true;
  };
  const maxHealthNow = () => SURVIVAL.playerHealth
    * (1 + STURDY_MAX_HEALTH_PER_LEVEL * upgradePower(levels, 'sturdy')) * ((levels.inhuman ?? 0) > 0 ? 2 : 1)
    + Math.max(0, options.healthBonus ?? 0);
  /** 上限升高时补进当前生命，与 Game.syncMaxHealth 的规则一致。 */
  const syncMaxHealth = () => {
    const before = SURVIVAL.playerHealth + encounter.healthBonus;
    encounter.healthBonus = Math.max(0, maxHealthNow() - SURVIVAL.playerHealth);
    const after = SURVIVAL.playerHealth + encounter.healthBonus;
    encounter.health = after > before ? Math.min(after, encounter.health + (after - before)) : Math.min(after, encounter.health);
  };
  // 狂风骤雨（连续命中同一目标叠伤，最高 +2000%）与冰雪蔓延（连中 10 次后减速周围 5 个）
  // 都只在 Game 层实现，规则模拟必须自己补，否则这两张牌在模拟里等于没拿。
  let stormHits = 0, lastHitTarget: number | null = null, spreadHits = 0, spreadTarget: number | null = null, spreadSlows = 0;
  const slowNearest = (x: number, z: number, count: number) => {
    const stats = skillStats('p90', levels);
    const targets = encounter.zombies
      .filter(item => item.health > 0 && (item.slowRemaining ?? 0) <= 0 && (item.frozenRemaining ?? 0) <= 0)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || a.id - b.id)
      .slice(0, count);
    for (const target of targets) encounter.slow(target.id, stats.slowFraction, stats.slowDuration);
    return targets.length;
  };
  const pureBlockedNow = () => skill.active || encounter.elapsed < pureBlockUntil;
  const genericBonus = () => {
    let bonus = 0;
    if (!pureBlockedNow() && (levels.pure_shot ?? 0) > 0) bonus += PURE_SHOT_PER_LEVEL * upgradePower(levels, 'pure_shot');
    if ((levels.vigor_shot ?? 0) > 0) bonus += VIGOR_DAMAGE_PER_TEN_HP * upgradePower(levels, 'vigor_shot') * Math.floor(Math.max(0, encounter.health) / 10);
    return bonus;
  };
  gun.definition = weaponStats(weapon, levels); gun.reset();
  encounter.startWave(waveEnemies(wave, waves), waveRate(wave), options.endless && wave > CLASSIC_WAVES ? hellHealthScale(wave) : 1);
  const maxSeconds = options.maxSeconds ?? 3600, maxWaves = options.maxWaves ?? 60;
  // 无尽模式在 20 波后按真实规则膨胀敌人血量；经典模式不做该缩放。
  const waveHealthScale = (index: number) => options.endless && index > CLASSIC_WAVES ? hellHealthScale(index) : 1;
  const sync = () => field.syncCollision(encounter);
  const spawnOne = (kind: ZombieKind = 'normal') => {
    // 完美锁头模拟需要出生时至少有一条可见头线；否则站桩/卡住的敌人会让波次永远清不掉。
    for (let attempt = 0; attempt < 24; attempt++) {
      const point = spawnEnemy(kind, encounter, camera, spawns, arena.navigation, arena.giant);
      if (!point) return null;
      const target = new Vector3(point.x, 1.83 * zombieScale(kind), point.z), projected = target.clone().project(camera);
      if (Math.abs(projected.x) <= .88 && Math.abs(projected.y) <= .85 && projected.z < 1 && projected.z > -1
        && !arena.collision.blocked(camera.position, target)) return point;
    }
    return null;
  };
  const contacts = (origin: Vector3, target: Vector3, maximum = 1) => {
    const ray = new Raycaster(origin, target.clone().sub(origin).normalize(), 0, CONFIG.weapon.range);
    const intersections: Intersection[] = arena.collision.intersections(ray);
    field.raycast(ray, intersections); intersections.sort((a, b) => a.distance - b.distance);
    return projectileHits(intersections, hit => field.decode(hit), maximum);
  };
  try {
    while (!encounter.failed && completed < maxWaves && encounter.elapsed < maxSeconds) {
      if (preparation > 0) {
        const clocks = frameClocks('countdown', preparation, dt);
        arsenal.update(clocks.player, weapon === 'rifle' && skill.active); skill.update(clocks.player); preparation = clocks.countdown;
        continue;
      }
      // 以暴制暴：狙击技能永久开启，不进入冷却，也不会自己结束。
      if (weapon === 'sniper' && levels.sniper_retaliate > 0) {
        if (!skill.active) skill.press(skillStats(weapon, levels), true);
        if (skill.active) skill.remaining = Math.max(skill.remaining, 1);
      }
      const skillWasActive = skill.active;
      arsenal.update(dt, weapon === 'rifle' && skill.active); skillTime += Math.min(dt, skill.remaining); skill.update(dt);
      // 纯净射击在技能结束后还要失效一段时间；技能自然结束或手动结束时都从这一刻重新计时。
      if (skillWasActive && !skill.active) pureBlockUntil = encounter.elapsed + PURE_SHOT_BLOCK_SECONDS;
      counted++;
      if (!pureBlockedNow()) pureClear++;
      encounter.update(dt, kind => spawnOne(kind ?? 'normal'));
      if (!encounter.failed && (options.regenPerSecond ?? 0) > 0 && encounter.hurtHold <= 0) {
        const maxHealth = SURVIVAL.playerHealth + encounter.healthBonus;
        encounter.health = Math.min(maxHealth, encounter.health + options.regenPerSecond! * dt);
      }
      if (!encounter.failed) teleportCount += resolveWizardTeleports(encounter.elapsed, encounter.zombies, arena.navigation, p => visiblePoint(camera, p, 1, arena.collision.blocked), teleports).length;
      for (const event of encounter.drainEnemyEvents()) enemyEventCounts[event.type]++;
      if (observedSpawns !== encounter.totalSpawned) {
        for (const z of encounter.zombies) if (!originalKinds.has(z.id)) { originalKinds.set(z.id, z.kind); spawned[z.kind]++; }
        observedSpawns = encounter.totalSpawned;
      }
      maxAlive = Math.max(maxAlive, encounter.alive);
      if (encounter.failed) break;
      if (encounter.waveCleared) {
        completed = wave; clearTime = encounter.elapsed; skill.end(); lockedId = null; encounter.clearStatuses(); agent.break();
        if (completed >= maxWaves) break;
        const choices = options.useWaveUpgrades
          ? upgradeChoices(levels, upgrades, weapon, wave, false, wave === 1)
          : upgradeChoices(levels, upgrades, weapon);
        const qualities = rollQualities(choices, upgrades);
        const selected = options.choose
          ? options.choose(choices, levels, qualities, wave, {
            pureCoverage: counted > 0 ? pureClear / counted : 1,
            elapsed: encounter.elapsed,
            healthRatio: encounter.health / Math.max(1, SURVIVAL.playerHealth + encounter.healthBonus),
          })
          : chooseAgentUpgrade(choices, strategy, decisions, weapon, qualities);
        upgradeHistory.push({ wave, choices, selected });
        if (selected) {
          // 直接选全部合法升级时，选中项可能不在三张随机卡里；这时为它补滚一次品质。
          const shown = selected in qualities;
          const override = options.qualityFor?.(selected);
          const finalQualities = shown
            ? { ...qualities }
            : { ...qualities, ...rollQualities([selected], upgrades) };
          if (override) finalQualities[selected] = override;
          upgradeHistory[upgradeHistory.length - 1].quality = finalQualities[selected];
          upgradeHistory[upgradeHistory.length - 1].shown = shown;
          levels = applyUpgrade(weapon, levels, options.allowAnyUpgrade ? [selected] : choices, selected, finalQualities)!;
        }
        syncMaxHealth();
        const shots = gun.shots; gun.definition = weaponStats(weapon, levels); gun.reset(); gun.shots = shots; arsenal.reloadQueued = false;
        wave++; preparation = PREPARATION_SECONDS; encounter.startWave(waveEnemies(wave, waves), waveRate(wave), waveHealthScale(wave)); continue;
      }
      const visible = encounter.zombies.filter(z => {
        if (z.health <= 0) return false;
        if (!options.headOnly) return visiblePoint(camera, z, zombieScale(z.kind), arena.collision.blocked);
        const target = new Vector3(z.x, 1.83 * zombieScale(z.kind), z.z), projected = target.clone().project(camera);
        return Math.abs(projected.x) <= .88 && Math.abs(projected.y) <= .85 && projected.z < 1 && projected.z > -1
          && !arena.collision.blocked(camera.position, target);
      });
      const infinite = skill.active && weapon === 'rifle';
      const action = agent.decide({ time: encounter.elapsed, targets: visible.map(z => ({ id: z.id, distance: distanceToBreach(z), eta: distanceToBreach(z) / (PRESSURE.speed * zombieSpeed(z.kind) * (z.enraged ? ENEMY_RULES.berserker.speedMultiplier : 1) * (1 - (z.slowRemaining ? z.slowFraction ?? 0 : 0))) })),
        ammo: gun.ammo, reloading: gun.reloading, blocked: arsenal.blocked, automatic: gun.definition.automatic,
        canFire: !arsenal.blocked && !gun.reloading && gun.cooldown <= 1e-8 && (infinite || gun.ammo > 0), skillActive: skill.active, skillCooldown: skill.cooldownRemaining, infiniteAmmo: infinite });
      trace?.({ time: encounter.elapsed, wave, shots: gun.shots, target: action.targetId, visible: visible.map(z => z.id), zombies: encounter.zombies.filter(z => z.health > 0).map(({ id, kind, health, x, z }) => ({ id, kind, health, x, z })) });
      if (action.skill && !options.noSkill) {
        if (skill.press(skillStats(weapon, levels), gun.canActivateSkill && !arsenal.blocked)) gun.startAmmoOverload();
        skill.release();
      }
      if (action.reload && !(skill.active && weapon === 'rifle')) arsenal.reload();
      const target = encounter.zombies.find(z => z.id === action.targetId && z.health > 0);
      if (!target) { lockedId = null; continue; }
      const requestedPoint = new Vector3(target.x, (action.shoot && !action.head ? 1.25 : 1.83) * zombieScale(target.kind), target.z);
      if (action.shoot && !action.hit) requestedPoint.y = 35;
      const projected = requestedPoint.clone().project(camera);
      aim.set(Math.max(-1, Math.min(1, projected.x)), Math.max(-1, Math.min(1, projected.y)));
      if (action.shoot || skill.active && weapon === 'revolver') sync();
      // The camera ray chooses its first surface; the separate muzzle ray may be blocked.
      const cameraRay = new Raycaster(); cameraRay.setFromCamera(aim, camera); cameraRay.far = CONFIG.weapon.range;
      let aimPoint = cameraRay.ray.at(CONFIG.weapon.range, new Vector3());
      if (action.shoot) {
        const cameraHits = arena.collision.intersections(cameraRay); field.raycast(cameraRay, cameraHits); cameraHits.sort((a, b) => a.distance - b.distance);
        if (cameraHits[0]) aimPoint = cameraHits[0].point.clone();
      }
      const muzzleFor = (hand: number, point: Vector3) => {
        const root = new Vector3(hand ? -.38 : .38, gun.definition.length < .6 ? -.32 : -.40, -1.16).applyMatrix4(camera.matrixWorld);
        return root.addScaledVector(point.clone().sub(root).normalize(), gun.definition.length * .72);
      };
      if (skill.active && weapon === 'revolver') {
        const candidates = [...visible].sort((a, b) => a.id === lockedId ? -1 : b.id === lockedId ? 1 : Math.hypot(a.x, a.z - 9) - Math.hypot(b.x, b.z - 9) || a.id - b.id);
        const locked = candidates.find(z => { const point = new Vector3(z.x, 1.83 * zombieScale(z.kind), z.z); return field.decode(contacts(muzzleFor(0, point), point)[0])?.id === z.id; });
        lockedId = locked?.id ?? null;
        if (locked) aimPoint.set(locked.x, 1.83 * zombieScale(locked.kind), locked.z);
      } else lockedId = null;
      if (!action.shoot || !arsenal.fire(skill.active && weapon === 'rifle')) continue;
      const specialScale = weapon === 'p90' ? stormScale(levels.p90_storm, stormHits) : 1;
      const shot = createShot(gun.definition, levels, skill.active, critical, { genericBonus: genericBonus(), specialScale });
      let landed = false, headed = false;
      /** 这一枪已经打过的目标：死神之枪的追加子弹据此避免重复打同一只。 */
      const hitIds = new Set<number>();
      for (let hand = 0; hand < projectileCount(weapon, skill.active); hand++) {
        const muzzle = muzzleFor(hand, aimPoint), direction = aimPoint.clone().sub(muzzle).normalize();
        const selected = contacts(muzzle, muzzle.clone().add(direction), shot.targetLimit);
        for (const [index, contact] of selected.entries()) {
          const hit = field.decode(contact); if (!hit) break;
          // 与 Game 一致：先按这一发结算前更新连击层数（层数在开火时已被读走），再算伤害。
          if (weapon === 'p90' && (levels.p90_storm ?? 0) > 0) stormHits = hit.id === lastHitTarget ? stormHits + 1 : 1;
          else stormHits = 0;
          lastHitTarget = hit.id;
          const decay = weapon === 'sniper' ? penetrationScale(levels.sniper_retaliate, index) : 1;
          const damage = hitWithShot(encounter, shot, hit.id, hit.head, hand, decay); if (!damage) continue;
          hitIds.add(hit.id);
          if (weapon === 'p90' && (levels.p90_spread ?? 0) > 0) {
            spreadHits = hit.id === spreadTarget ? spreadHits + 1 : 1;
            spreadTarget = hit.id;
            if (spreadHits >= SPREAD_HITS_REQUIRED) { spreadHits = 0; spreadSlows += slowNearest(contact.point.x, contact.point.z, SPREAD_SLOW_TARGETS); }
          }
          if (damage.critical) { criticalHits++; if (hit.head) criticalHeadHits++; }
          landed = true; headed ||= hit.head;
          const zombie = encounter.zombies.find(z => z.id === hit.id)!;
          if (damage.killed) killedKinds[originalKinds.get(zombie.id) ?? zombie.kind]++;
          sync();
        }
      }
      // 死神之枪：主弹道打完后再自动索敌 3 只，跳过这一枪已打过的目标。
      if (weapon === 'revolver' && levels.revolver_reaper > 0) {
        const origin = muzzleFor(0, aimPoint);
        const extras = encounter.zombies.filter(z => z.health > 0 && !hitIds.has(z.id))
          .sort((a, b) => Math.hypot(a.x - origin.x, a.z - origin.z) - Math.hypot(b.x - origin.x, b.z - origin.z) || a.id - b.id)
          .slice(0, 3);
        for (const zombie of extras) {
          const extra = followUpShot(shot, critical);
          const damage = hitWithShot(encounter, extra, zombie.id, false, 0);
          if (!damage) continue;
          if (damage.killed) killedKinds[originalKinds.get(zombie.id) ?? zombie.kind]++;
          sync();
        }
      }
      finishShot(shot, gun, critical);
      if (landed) hits++; if (headed) headHits++;
    }
    return { ...options, strategy, completed, failedWave: encounter.failed ? wave : null, seconds: encounter.elapsed, clearTime,
      failed: encounter.failed, censored: !encounter.failed, censorReason: encounter.failed ? null : completed >= maxWaves ? 'wave-limit' : 'time-limit',
      finalWave: wave, alive: encounter.alive, waveQueue: encounter.waveQueue?.length ?? null, bossPhaseLocked: encounter.bossPhaseLocked,
      finalZombies: encounter.zombies.filter(z => z.health > 0).map(z => ({ id: z.id, kind: z.kind, x: z.x, z: z.z, health: z.health, frozen: z.frozenRemaining ?? 0 })),
      shots: gun.shots, hits, headHits, criticalHits, criticalHeadHits, requestedShots: agent.requests, requestedHits: agent.requestedHits, requestedHeads: agent.requestedHeads,
      revives, pureCoverage: counted > 0 ? pureClear / counted : 0, spreadSlows, stormHits,
      kills: encounter.kills, waveKills: encounter.waveKills, skillActivations: skill.activations, skillTime, maxAlive, spawned, killedKinds,
      enemyEventCounts, teleportCount, levels, upgradeHistory };
  } finally { field.dispose(); (field.material as import('three').Material).dispose(); }
}
export type RogueRun = ReturnType<typeof simulateRogueRun>;
export const balanceConfiguration = () => ({ weapons: WEAPONS, skills: SKILLS, upgrades: UPGRADES, enemies: ZOMBIE_TYPES, enemyRules: ENEMY_RULES, crowd: CROWD, survival: SURVIVAL, pressure: PRESSURE,
  waves: Array.from({ length: 60 }, (_, i) => ({ wave: i + 1, counts: waveCounts(i + 1), rate: waveRate(i + 1) })) });
