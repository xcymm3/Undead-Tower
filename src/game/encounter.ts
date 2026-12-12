import { ARMOR_SPAWNS, BOSS_DANCE_TIME, hellHealthScale, BOSS_PHASE_LOCK, BOSS_SKILL_INTERVAL, BOSS_SUMMON_BULK, BOSS_SUMMON_KINDS, BOSS_SUMMON_SPECIAL, BOSS_SUMMON_SPECIAL_WAVE, bossHealth, CONFIG, ENEMY_RULES, FIXED_DIFFICULTY, PRESSURE, SURVIVAL, ZOMBIE_TYPES, emptyZombieCounts, zombieScale } from './config';
import { enemyDamage, interruptSpecial, triggerRage } from './enemyRules';
import type { BestiaryKind, Difficulty, GameMode, ZombieKind } from './config';
import { CrowdMovement } from './movement';
import type { Navigation } from './navigation';

export interface Position { x: number; z: number; }
export interface SpawnPosition extends Position { spawnZone?: string; }
export type EnemyEventType = 'charger-windup' | 'charger-charge' | 'charger-impact' | 'charger-interrupted' | 'howler-windup' | 'howler-command' | 'howler-interrupted' | 'command-ended' | 'berserker-rage' | 'boss-summon' | 'sniper-aim' | 'sniper-fire';
/** 召唤出来的僵尸从地下升到地面所需的时间。 */
export const SUMMON_RISE_TIME = 1.8;
/** 受伤后回血要中断这么久：5 秒内没再挨打，回复天赋才继续生效。 */
export const REGEN_HURT_DELAY = 5;
export interface EnemyEvent { type: EnemyEventType; sourceId: number; targetIds: number[]; x: number; z: number; }
export const ENEMY_EVENT_TYPES: EnemyEventType[] = ['charger-windup', 'charger-charge', 'charger-impact', 'charger-interrupted', 'howler-windup', 'howler-command', 'howler-interrupted', 'command-ended', 'berserker-rage', 'boss-summon', 'sniper-aim', 'sniper-fire'];
export const emptyEnemyEventCounts = () => Object.fromEntries(ENEMY_EVENT_TYPES.map(type => [type, 0])) as Record<EnemyEventType, number>;
export interface Zombie extends SpawnPosition { id: number; kind: ZombieKind; health: number; maxHealth: number; armorHealth: number; teleportAt?: number; downTime: number; bornAt: number; avoidance?: number; heading?: number; slowRemaining?: number; slowFraction?: number; /** 狙击手这类原地单位：不参与移动系统的推进。 */ stationary?: boolean;
  frozenRemaining?: number; /** 燃烧：剩余秒数与每秒伤害（按最大生命折算成绝对值）。 */ burnRemaining?: number; burnDps?: number; /** 被减速/冰冻灭火后，本次状态期间不能再点着。 */ burnImmune?: boolean; swallowed?: boolean; enraged?: boolean; berserk?: boolean; specialState?: 'ready' | 'windup' | 'charging' | 'staggered'; specialRemaining?: number; specialCooldown?: number; commandRemaining?: number; gait?: number; walking?: boolean; boss?: boolean; dancing?: boolean; riseRemaining?: number; }
/** 被黑洞吞噬后的下沉动画时长：这段时间里目标已经算死亡，但外观还留在场上往下沉。 */
export const SWALLOW_TIME = 0.9;
export const PRACTICE_POSITIONS: Position[] = [{ x: -5.8, z: -9.5 }, { x: 0.15, z: -17 }, { x: 5.4, z: -21 }, { x: -1, z: -31 }];
/** 被啃一口后僵尸退开多远（叠加在失败半径之外），给玩家大约 4 秒反应时间。 */
const HIT_KNOCKBACK = 8;
/** 受击后的短暂无敌：一窝僵尸同时贴脸时，不会在同一瞬间把血扣光。 */
const HIT_INVULNERABLE = 0.7;

export function pressureAt(_difficulty: Difficulty, elapsed: number) {
  const profile = PRESSURE;
  const time = Math.max(0, elapsed);
  return { spawnRate: Math.min(SURVIVAL.maxSpawnRate, profile.spawnRate + profile.spawnGrowth * time), speed: profile.speed };
}

/** 积分而非每帧概率，保证不同帧率下的刷新量一致，封顶后稳定每秒 10 只。 */
export function spawnIntegral(_difficulty: Difficulty, from: number, to: number) {
  const profile = PRESSURE;
  const capAt = (SURVIVAL.maxSpawnRate - profile.spawnRate) / profile.spawnGrowth;
  const primitive = (t: number) => {
    const ramp = Math.min(Math.max(0, t), capAt);
    return profile.spawnRate * ramp + profile.spawnGrowth * ramp * ramp / 2 + Math.max(0, t - capAt) * SURVIVAL.maxSpawnRate;
  };
  return Math.max(0, primitive(to) - primitive(from));
}

/** 到失败半径的直线距离下界，不包含绕障路程或拥挤避让。 */
export function distanceToBreach(zombie: SpawnPosition) {
  return Math.max(0, Math.hypot(zombie.x - SURVIVAL.playerX, zombie.z - SURVIVAL.playerZ) - SURVIVAL.breachRadius);
}

export class Encounter {
  mode: GameMode = 'practice';
  difficulty: Difficulty = FIXED_DIFFICULTY;
  elapsed = 0;
  failed = false;
  breachedId: number | null = null;
  /** 玩家血量：僵尸贴脸啃一口扣一次，归零才算失守。 */
  health = SURVIVAL.playerHealth;
  /** 天赋「生命」带来的额外上限，由 Game 在开局前写入。 */
  healthBonus = 0;
  /** 本局已被啃咬的次数；界面用它触发受击反馈。 */
  hitCount = 0;
  /** 受击无敌剩余时间，只挡伤害不挡推回。 */
  invulnerable = 0;
  kills = 0;
  zombies: Zombie[] = [];
  totalSpawned = 0;
  waveQueue: ZombieKind[] | null = null;
  waveTotal = 0;
  waveSpawned = 0;
  waveKills = 0;
  waveSpawnRate = 0;
  /** 普通僵尸的生命倍率：无尽模式第 21 波起由 hellHealthScale 给出，Boss 不使用。 */
  healthScale = 1;
  /** 舞王僵尸：每 10 波投放一只，自带召唤技能与专属血条。 */
  bossId: number | null = null;
  bossWave = 0;
  bossMaxHealth = 0;
  bossDefeated = false;
  /** 半血锁血只触发一次：触发过就正常掉血，不会再锁。 */
  bossPhaseLocked = false;
  /** 舞王起舞期间无敌：任何伤害都不结算，血条同时变灰。 */
  bossInvulnerable = false;
  /** 待出场的舞王波数：等本波第一只僵尸该刷出来时，由它顶替那一只。 */
  bossPending = 0;
  /** 当前波号：狙击手的开火伤害按「波次 × 2」算。 */
  waveNumber = 1;
  /** 受伤后回血的待机计时：> 0 时回复天赋停止工作。 */
  hurtHold = 0;
  /** 生命归零时的复活判定（不屈不挠）。返回 true 表示已复活，本局继续。 */
  tryRevive: (() => boolean) | null = null;
  /** 本局 BOSS 出场时刻与从出场到被击杀的耗时（秒）：「你好，再见」按它判定。 */
  bossSpawnedAt = 0;
  bossClearSeconds = Number.POSITIVE_INFINITY;
  /** 本波名单：舞王在场时，名单刷完一轮就按这份名单从头再来。 */
  private waveKinds: ZombieKind[] = [];
  /** 召唤位置的确定性随机源：同一 seed 的对局必须能重放。 */
  private summonSeed = 0x9e3779b9;
  /** 本局已投放过的敌人种类，供怪物图鉴累积解锁。 */
  seenKinds = new Set<BestiaryKind>();
  private spawnCredit = 0;
  private nextId = 0;
  private normalsSinceCone = 0;
  private conesSinceBucket = 0;
  private movement = new CrowdMovement();
  private navigation?: Navigation;
  private giantNavigation?: Navigation;
  private enemyEvents: EnemyEvent[] = [];

  constructor(mode: GameMode = 'practice') { this.reset(mode, FIXED_DIFFICULTY); }
  setNavigation(navigation: Navigation, giant?: Navigation) { this.navigation = navigation; this.giantNavigation = giant; this.movement = new CrowdMovement(navigation, giant); }
  clearStatuses() { for (const z of this.zombies) { z.slowRemaining = 0; z.slowFraction = 0; z.frozenRemaining = 0; z.commandRemaining = 0; z.burnRemaining = 0; z.burnDps = 0; z.burnImmune = false; } }
  /**
   * 啃咬后把僵尸推回圈子外：同一只不会在同一帧里连续扣血，必须先重新逼近。
   * 推的方向优先沿它来的方向；那里被障碍堵住就换个角度，全堵住也至少推出失败半径。
   */
  /**
   * 远程扣血：狙击手开火用。
   *
   * 和贴脸啃咬走同一套收尾（不屈不挠复活、归零判负），但不推开施袭者，
   * 也不吃受击无敌——远程命中是独立事件。
   */
  damagePlayer(amount: number, sourceId?: number) {
    if (this.health <= 0 || this.failed) return;
    const harm = Number.isFinite(amount) ? Math.max(0, amount) : 0;
    if (harm <= 0) return;
    this.hitCount++;
    // 挨打就打断回血：从这一下开始重新计时 5 秒。
    this.hurtHold = REGEN_HURT_DELAY;
    this.health = Math.max(0, this.health - harm);
    if (this.health <= 0 && this.tryRevive?.()) {
      this.health = SURVIVAL.playerHealth + Math.max(0, this.healthBonus);
      this.invulnerable = HIT_INVULNERABLE;
    }
    if (this.health <= 0) {
      this.failed = true;
      if (sourceId !== undefined) this.breachedId = sourceId;
    }
  }

  /**
   * 燃烧结算：普通僵尸每秒扣「最大生命的百分比」，被减速或冰冻会立刻灭火。
   * 舞王只保留燃烧状态（供燃烧相关增伤判定、显示火苗），不吃这份持续伤害。
   * 普通僵尸的伤害走 hit()，所以锁血、击杀计数、掉落都跟普通伤害一致。
   */
  private applyBurning(delta: number) {
    for (const zombie of this.zombies) {
      const chill = (zombie.slowRemaining ?? 0) > 0 || (zombie.frozenRemaining ?? 0) > 0;
      if (chill) {
        if ((zombie.burnRemaining ?? 0) > 0) zombie.burnRemaining = 0;
        zombie.burnDps = 0;
        zombie.burnImmune = true;
        continue;
      }
      // 减速/冰冻结束后才能重新点着。
      zombie.burnImmune = false;
      if ((zombie.burnRemaining ?? 0) <= 0 || zombie.health <= 0) continue;
      const dps = zombie.burnDps ?? 0;
      zombie.burnRemaining = Math.max(0, (zombie.burnRemaining ?? 0) - delta);
      // 舞王只带状态不掉血；燃烧增伤读的是 burnRemaining，不受这里影响。
      if (zombie.boss || dps <= 0) continue;
      this.hit(zombie.id, false, dps * delta);
    }
  }

  private repel(zombie: Zombie) {
    const spread = SURVIVAL.breachRadius + HIT_KNOCKBACK;
    const base = Math.atan2(zombie.x - SURVIVAL.playerX, zombie.z - SURVIVAL.playerZ) || 0;
    const navigation = zombie.kind === 'giant' ? this.giantNavigation : this.navigation;
    for (const offset of [0, .35, -.35, .7, -.7, 1.1, -1.1, Math.PI]) {
      const angle = base + offset;
      const spot = { x: SURVIVAL.playerX + Math.sin(angle) * spread, z: SURVIVAL.playerZ + Math.cos(angle) * spread };
      if (navigation && !navigation.clear(spot, spot)) continue;
      zombie.x = spot.x; zombie.z = spot.z; zombie.heading = angle;
      return;
    }
    zombie.x = SURVIVAL.playerX + Math.sin(base) * spread;
    zombie.z = SURVIVAL.playerZ + Math.cos(base) * spread;
    zombie.heading = base;
  }
  drainEnemyEvents() { return this.enemyEvents.splice(0); }
  private emit(type: EnemyEventType, source: Zombie, targetIds: number[] = []) { this.enemyEvents.push({ type, sourceId: source.id, targetIds, x: source.x, z: source.z }); }
  slow(id: number, fraction: number, duration: number) {
    const z = this.zombies.find(zombie => zombie.id === id && zombie.health > 0);
    if (!z || this.failed) return false;
    z.slowFraction = Math.min(.95, Math.max(0, fraction)); z.slowRemaining = Math.max(0, duration); return true;
  }
  /**
   * 冰冻：完全无法移动。冻结同时把减速拉满，因为「极寒领域」判定的是被减速的目标，
   * 已经冻住的僵尸不该在解冻前被同一条逻辑反复命中。
   */
  freeze(id: number, duration: number) {
    const z = this.zombies.find(zombie => zombie.id === id && zombie.health > 0);
    if (!z || this.failed) return false;
    const seconds = Math.max(0, duration);
    z.frozenRemaining = Math.max(z.frozenRemaining ?? 0, seconds);
    z.slowFraction = 1; z.slowRemaining = Math.max(z.slowRemaining ?? 0, seconds);
    return true;
  }
  /** 范围爆炸：对圆心半径内的存活僵尸造成固定伤害（不吃暴击与爆头），返回被打到的目标。 */
  blast(x: number, z: number, radius: number, damage: number) {
    const hit: { id: number; killed: boolean; damage: number }[] = [];
    if (!Number.isFinite(damage) || damage <= 0 || !Number.isFinite(radius) || radius <= 0) return hit;
    for (const zombie of this.zombies) {
      if (zombie.health <= 0) continue;
      if (Math.hypot(zombie.x - x, zombie.z - z) > radius) continue;
      const result = this.hit(zombie.id, false, damage);
      if (result) hit.push({ id: zombie.id, killed: result.killed, damage: result.damage });
    }
    return hit;
  }
  /**
   * 点燃：燃烧之魂命中时调用。
   *
   * 被减速或冰冻的目标点不着——这是隐藏机制，玩家看不到说明但在冰场/冰冻弹下会发现烧不起来。
   * 已经在燃烧的目标只刷新时长与取更高的每秒伤害，不会叠加成复数火。
   * 舞王可以挂上燃烧状态（吃燃烧相关增伤、显示火苗），但每秒伤害固定为 0：
   * 它免疫按最大生命百分比结算的燃烧 DOT，状态本身照常计时。
   */
  ignite(id: number, dps: number, seconds: number) {
    const zombie = this.zombies.find(z => z.id === id && z.health > 0);
    if (!zombie || !Number.isFinite(dps) || dps <= 0) return false;
    if ((zombie.slowRemaining ?? 0) > 0 || (zombie.frozenRemaining ?? 0) > 0) {
      zombie.burnImmune = true;
      zombie.burnRemaining = 0;
      return false;
    }
    if (zombie.burnImmune) return false;
    zombie.burnDps = zombie.boss ? 0 : Math.max(zombie.burnDps ?? 0, dps);
    zombie.burnRemaining = Math.max(zombie.burnRemaining ?? 0, seconds);
    return true;
  }

  /** 吞噬：直接吃掉一个敌人（黑洞）。返回被吞噬的僵尸坐标，找不到就返回 null。 */
  swallow(id: number) {
    const zombie = this.zombies.find(z => z.id === id && z.health > 0);
    if (!zombie || this.failed) return null;
    const spot = { id: zombie.id, kind: zombie.kind, x: zombie.x, z: zombie.z };
    const result = this.hit(zombie.id, false, zombie.health + zombie.armorHealth);
    return result ? spot : null;
  }
  startWave(kinds: ZombieKind[], rate: number, healthScale = 1) {
    // 第三参数是这一波的生命倍率（1 = 原血量）；非法值退回 1，避免整波变成 0 血。
    this.healthScale = Number.isFinite(healthScale) && healthScale > 0 ? healthScale : 1;
    this.zombies = []; this.waveQueue = [...kinds]; this.waveTotal = kinds.length;
    this.waveSpawned = 0; this.waveKills = 0; this.waveSpawnRate = Math.min(SURVIVAL.maxSpawnRate, Math.max(0, Number.isFinite(rate) ? rate : 0)); this.spawnCredit = 1; this.enemyEvents = [];
    this.waveKinds = [...kinds];
    this.bossId = null; this.bossWave = 0; this.bossMaxHealth = 0; this.bossDefeated = false; this.bossPhaseLocked = false; this.bossInvulnerable = false; this.bossPending = 0; this.clearDelay = 0; this.corpseHold = false;
  }

  /**
   * 投放舞王僵尸：基础生命按档位（第 10 波 4 万 / 第 20 波起 32 万），
   * 再乘本波生命倍率；护甲清零，
   * 体型与移速由 enemies.json 的 dancer 条目给出（与巨人一致）。
   */
  spawnBoss(position: SpawnPosition, wave: number, replaceFirst = false) {
    const zombie = this.makeZombie(position, 'dancer');
    // Boss 也吃无尽模式的生命倍率：第 20 波起基础 32 万，再按 ×1.5 逐波放大。
    const health = Math.max(1, Math.round(bossHealth(wave) * hellHealthScale(wave)));
    zombie.health = health; zombie.maxHealth = health; zombie.armorHealth = 0;
    zombie.boss = true; zombie.specialState = 'ready'; zombie.specialCooldown = BOSS_SKILL_INTERVAL;
    this.zombies.push(zombie);
    this.totalSpawned++;
    // 顶替第一只僵尸时，它本来就是这一波名单里的一员，不能再把总数加一。
    if (!replaceFirst) this.waveTotal += 1;
    this.bossId = zombie.id; this.bossWave = wave; this.bossMaxHealth = health; this.bossDefeated = false;
    this.bossSpawnedAt = this.elapsed; this.bossClearSeconds = Number.POSITIVE_INFINITY;
    this.bossPhaseLocked = false; this.bossInvulnerable = false;
    return zombie;
  }

  /** 预约舞王：不立刻出场，等本波第一只僵尸该刷出来时顶替它。 */
  queueBoss(wave: number) { this.bossPending = wave; }

  /** 舞王仍在场时返回血条数据；不暴露具体血量，只给比例与是否正在跳舞。 */
  get boss() {
    if (this.bossId === null) return null;
    const zombie = this.zombies.find(z => z.id === this.bossId && z.health > 0);
    if (!zombie) return null;
    return {
      ratio: this.bossMaxHealth > 0 ? Math.max(0, Math.min(1, zombie.health / this.bossMaxHealth)) : 0,
      dancing: zombie.dancing === true,
      invulnerable: this.bossInvulnerable,
    };
  }

  /**
   * 召唤随舞王的波次分档：
   * - 第 10 波：只有 10 只铁桶；
   * - 第 20 波及以后：10 只铁桶 + 5 只特殊（橄榄球 / 突进者 / 巫师轮流取）。
   * 召唤出来的也吃本波生命倍率。
   */
  private summonBossAdds(boss: Zombie) {
    const kinds: ZombieKind[] = [];
    for (let i = 0; i < BOSS_SUMMON_BULK; i++) kinds.push('bucket');
    if (this.bossWave >= BOSS_SUMMON_SPECIAL_WAVE) {
      for (let i = 0; i < BOSS_SUMMON_SPECIAL; i++) kinds.push(BOSS_SUMMON_KINDS[i % BOSS_SUMMON_KINDS.length]);
    }
    for (const kind of kinds) {
      // 召唤圈从原来的 2.4–5 米扩到 4.2–7.6 米：太近时新怪会直接叠在舞王身上。
      let position = { x: boss.x, z: boss.z };
      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = this.rand() * Math.PI * 2;
        const radius = 4.2 + this.rand() * 3.4;
        const spot = { x: boss.x + Math.cos(angle) * radius, z: boss.z + Math.sin(angle) * radius };
        position = spot;
        if (!this.navigation || this.navigation.clear(spot, spot)) break;
      }
      const zombie = this.makeZombie(position, kind);
      // 破土而出：1.8 秒内从地下升到地面，由 ZombieField 按剩余时间抬升模型。
      zombie.riseRemaining = SUMMON_RISE_TIME;
      this.zombies.push(zombie);
      this.totalSpawned++;
    }
  }

  private rand() {
    this.summonSeed = (Math.imul(this.summonSeed, 1664525) + 1013904223) >>> 0;
    return this.summonSeed / 4294967296;
  }

  /**
   * 击败舞王：本波其余僵尸一起倒下（播放死亡动画），本波立刻结束。
   * 这批不算玩家击杀，避免结算里的击杀数超过命中数可解释的范围。
   */
  private defeatBoss() {
    this.bossDefeated = true;
    this.bossClearSeconds = Math.max(0, this.elapsed - this.bossSpawnedAt);
    for (const zombie of this.zombies) {
      if (zombie.health > 0) { zombie.health = 0; zombie.downTime = 0.85; }
    }
    this.waveQueue = [];
    this.waveKills = this.waveTotal;
    // 死亡动画播完再收波：否则升级界面会立刻盖住画面，玩家看不到这一波是怎么倒下的。
    this.clearDelay = 0.9;
  }
  /** 舞王倒下后的收尾延迟：留出时间让本波僵尸播完死亡动画，再结束本波。 */
  clearDelay = 0;
  /** 验收专用：为真时尸体计时不再递减，倒地姿态停在画面上（正式对局始终为 false）。 */
  corpseHold = false;
  /** 击败舞王后把收波时间延后到胜利音效播完，死亡动画与音效都完整播完再进三选一。 */
  holdWaveEnd(seconds: number) {
    const value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    this.clearDelay = Math.max(this.clearDelay, value);
  }
  get waveCleared() { return this.waveQueue !== null && this.waveQueue.length === 0 && this.alive === 0 && this.clearDelay <= 0; }

  reset(mode: GameMode, difficulty: Difficulty) {
    this.mode = mode; this.difficulty = difficulty;
    this.elapsed = 0; this.failed = false; this.kills = 0; this.spawnCredit = 0; this.nextId = 0; this.totalSpawned = 0;
    this.healthScale = 1;
    this.health = SURVIVAL.playerHealth + Math.max(0, this.healthBonus); this.hitCount = 0; this.invulnerable = 0;
    this.hurtHold = 0;
    this.breachedId = null; this.waveQueue = null; this.waveTotal = 0; this.waveSpawned = 0; this.waveKills = 0;
    this.normalsSinceCone = 0; this.conesSinceBucket = 0;
    this.enemyEvents = []; this.seenKinds = new Set();
    this.bossId = null; this.bossWave = 0; this.bossMaxHealth = 0; this.bossDefeated = false; this.bossPhaseLocked = false; this.bossInvulnerable = false; this.bossPending = 0; this.clearDelay = 0; this.corpseHold = false;
    this.waveKinds = []; this.summonSeed = 0x9e3779b9;
    this.zombies = mode === 'practice' ? PRACTICE_POSITIONS.map(p => this.makeZombie(p)) : [];
  }

  private nextKind(): ZombieKind {
    if (this.mode === 'practice' || this.difficulty === 'easy') return 'normal';
    if (this.difficulty === 'hard' && this.conesSinceBucket === ARMOR_SPAWNS.conesPerBucket) {
      this.conesSinceBucket = 0;
      return 'bucket';
    }
    if (this.normalsSinceCone === ARMOR_SPAWNS.normalPerCone) {
      this.normalsSinceCone = 0;
      this.conesSinceBucket++;
      return 'cone';
    }
    this.normalsSinceCone++;
    return 'normal';
  }

  private makeZombie(position: SpawnPosition, kind = this.nextKind()): Zombie {
    const type = ZOMBIE_TYPES[kind];
    // 地狱波只按倍率抬生命，护甲、速度、体型全部保持基础值。
    const health = Math.round(type.health * this.healthScale);
    this.seenKinds.add(kind);
    const zombie: Zombie = { ...position, id: this.nextId++, kind, health, armorHealth: type.armor, maxHealth: health, downTime: 0, bornAt: this.elapsed, specialState: kind === 'charger' || kind === 'howler' || kind === 'sniper' ? 'ready' : undefined };
    // 狙击手站着不动：移动系统会跳过它，只在原地瞄准与开火。
    if (kind === 'sniper') { zombie.stationary = true; zombie.specialCooldown = 0; }
    return zombie;
  }
  get pressure() { return this.waveQueue ? { speed: PRESSURE.speed, spawnRate: this.waveSpawnRate } : pressureAt(this.difficulty, this.elapsed); }
  get alive() { return this.zombies.filter(z => z.health > 0).length; }

  get zombieCounts(): Record<ZombieKind, number> {
    const counts = emptyZombieCounts();
    for (const zombie of this.zombies) if (zombie.health > 0) counts[zombie.kind]++;
    return counts;
  }
  get nearest(): number | null {
    let nearest = Infinity;
    for (const z of this.zombies) if (z.health > 0) nearest = Math.min(nearest, Math.hypot(z.x - SURVIVAL.playerX, z.z - SURVIVAL.playerZ));
    return Number.isFinite(nearest) ? nearest : null;
  }

  hit(id: number, head: boolean, hitDamage?: number) {
    const zombie = this.zombies.find(z => z.id === id && z.health > 0);
    if (!zombie || this.failed) return null;
    // 舞王起舞期间无敌：这一整段技能都打不动它。
    if (zombie.boss && this.bossInvulnerable) return null;
    const damage = hitDamage ?? (head ? CONFIG.target.headDamage : CONFIG.target.bodyDamage);
    if (!Number.isFinite(damage) || damage <= 0) return null;
    const applied = enemyDamage(zombie, head, damage);
    // 舞王半血锁血：这一击会把它打到 50% 以下时，先钳在 50% 并立刻起舞。
    // 只有第一次有效，技能结束后恢复正常掉血。
    let lockSkill = false;
    if (zombie.boss && !this.bossPhaseLocked && zombie.health - applied.healthDamage <= zombie.maxHealth * BOSS_PHASE_LOCK) {
      applied.healthDamage = Math.max(0, zombie.health - zombie.maxHealth * BOSS_PHASE_LOCK);
      this.bossPhaseLocked = true;
      this.bossInvulnerable = true;
      lockSkill = true;
    }
    const armorHit = applied.armorDamage > 0 ? zombie.kind : null;
    zombie.armorHealth = Math.max(0, zombie.armorHealth - applied.armorDamage);
    zombie.health = Math.max(0, zombie.health - applied.healthDamage);
    // 锁血的那一击：血条先停在 50%，随后立刻起舞（技能期间无敌）。
    if (lockSkill) this.triggerBossSkill();
    const enraged = triggerRage(zombie);
    const interrupted = interruptSpecial(zombie);
    if (interrupted) this.emit(interrupted, zombie);
    if (enraged) this.emit('berserker-rage', zombie);
    const armorBroken = armorHit !== null && zombie.armorHealth === 0;
    if (armorBroken && (zombie.kind === 'cone' || zombie.kind === 'bucket')) zombie.kind = 'normal';
    const killed = zombie.health === 0;
    if (zombie.kind === 'wizard' && !killed) zombie.teleportAt ??= this.elapsed + .5;
    if (killed) { this.kills++; this.waveKills++; zombie.downTime = this.mode === 'practice' ? CONFIG.target.respawn : 0.85; if (zombie.boss) this.defeatBoss(); }
    // damage 只报「扣掉的血量」：护甲是独立的一层，把它加进来会让带甲敌人的
    // 伤害数字和统计虚高（30 点伤害显示成 60），实际掉血并没有翻倍。
    return { killed, armorHit, armorBroken, enraged, damage: applied.healthDamage };
  }

  /**
   * 结算一次「固定值 + 目标最大生命百分比」的伤害。
   *
   * 舞王免疫百分比部分：同一个技能打在它身上只剩固定值，
   * 否则按血量比例的伤害会在 Boss 身上放大成秒杀。
   */
  hitWithPercent(id: number, flat: number, fraction: number) {
    const zombie = this.zombies.find(z => z.id === id && z.health > 0);
    if (!zombie) return null;
    const percent = Number.isFinite(fraction) && fraction > 0 ? zombie.maxHealth * fraction : 0;
    return this.hit(id, false, flat + (zombie.boss ? 0 : percent));
  }

  private howlerTargets(source: Zombie) {
    return this.zombies.filter(target => target.id !== source.id && target.health > 0 && Math.hypot(target.x - source.x, target.z - source.z) <= ENEMY_RULES.howler.radius && (!this.navigation || this.navigation.clear(source, target)));
  }

  private prepareSpecials() {
    for (const z of this.zombies) {
      if (z.health <= 0 || (z.specialCooldown ?? 0) > 1e-8 || z.specialState !== 'ready') continue;
      if (z.kind === 'charger') {
        const range = distanceToBreach(z), target = this.navigation?.waypoint(z);
        // 贴边生成的突进者原来只要“到下一个路点”通畅就起冲，冲刺过程中撞墙停住。
        // 这里额外要求前方整段冲刺距离都通畅才允许蓄力。
        const clearRun = !this.navigation || (target && (() => {
          const dx = target.x - z.x, dz = target.z - z.z, length = Math.hypot(dx, dz) || 1;
          const probe = Math.min(length, ENEMY_RULES.charger.maximumRange);
          return this.navigation!.clear(z, { x: z.x + dx / length * probe, z: z.z + dz / length * probe });
        })());
        if (range >= ENEMY_RULES.charger.minimumRange && range <= ENEMY_RULES.charger.maximumRange && clearRun) {
          z.specialState = 'windup'; z.specialRemaining = ENEMY_RULES.charger.windup; this.emit('charger-windup', z);
        }
      } else if (z.kind === 'howler' && this.howlerTargets(z).length >= ENEMY_RULES.howler.requiredAllies) {
        z.specialState = 'windup'; z.specialRemaining = ENEMY_RULES.howler.windup; this.emit('howler-windup', z);
      }
    }
  }

  private advanceSpecials(duration: number) {
    for (const z of this.zombies) {
      if ((z.specialCooldown ?? 0) > 0) z.specialCooldown = Math.max(0, z.specialCooldown! - duration);
      if ((z.commandRemaining ?? 0) > 0) {
        z.commandRemaining = Math.max(0, z.commandRemaining! - duration);
        if (z.commandRemaining === 0 && z.health > 0) this.emit('command-ended', z);
      }
      if (z.health <= 0 || z.specialState === 'ready' || !z.specialState) continue;
      z.specialRemaining = Math.max(0, (z.specialRemaining ?? 0) - duration);
      if (z.specialRemaining > 1e-8) continue;
      if (z.kind === 'charger' && z.specialState === 'windup') {
        z.specialState = 'charging'; z.specialRemaining = ENEMY_RULES.charger.chargeDuration; this.emit('charger-charge', z);
      } else if (z.kind === 'charger') {
        // 撞墙或冲刺结束进入常规冷却；被打断的硬直不吃冷却，硬直结束就能再次蓄力。
        const staggered = z.specialState === 'staggered';
        z.specialState = 'ready';
        z.specialCooldown = staggered ? 0 : Math.max(z.specialCooldown ?? 0, ENEMY_RULES.charger.cooldown);
      } else if (z.kind === 'howler' && z.specialState === 'windup') {
        const targets = this.howlerTargets(z);
        for (const target of targets) target.commandRemaining = Math.max(target.commandRemaining ?? 0, ENEMY_RULES.howler.duration);
        z.specialState = 'ready'; z.specialCooldown = ENEMY_RULES.howler.cooldown; this.emit('howler-command', z, targets.map(target => target.id));
      } else if (z.kind === 'sniper' && z.specialState === 'windup') {
        // 瞄准结束：打玩家 10 点，然后进入冷却。
        z.specialState = 'ready';
        z.specialCooldown = ENEMY_RULES.sniper.cooldown;
        z.specialRemaining = 0;
        this.emit('sniper-fire', z);
        // 伤害随波次线性增长：第 10 波 20 点、第 20 波 40 点。
        this.damagePlayer(ENEMY_RULES.sniper.damagePerWave * Math.max(1, Math.round(this.waveNumber)), z.id);
      } else if (z.kind === 'dancer' && z.specialState === 'windup') {
        // 舞王跳完这一段恢复行走，技能冷却重新开始计时；半血起舞的那次同时解除无敌。
        z.specialState = 'ready'; z.specialRemaining = 0; z.dancing = false;
        if (z.id === this.bossId) this.bossInvulnerable = false;
      }
    }
    // 狙击手：冷却结束就重新起手瞄准，起手时抛事件给上层播上膛音效。
    for (const z of this.zombies) {
      if (z.kind !== 'sniper' || z.health <= 0 || z.specialState !== 'ready' || (z.specialCooldown ?? 0) > 1e-8) continue;
      z.specialState = 'windup';
      z.specialRemaining = ENEMY_RULES.sniper.aimSeconds;
      this.emit('sniper-aim', z);
    }
    // 舞王：冷却到点就原地起舞并召唤，跳舞期间 specialState='windup' 让移动系统把速度归零。
    const boss = this.bossId === null ? undefined : this.zombies.find(z => z.id === this.bossId && z.health > 0);
    if (boss && !this.bossDefeated && boss.specialState === 'ready' && (boss.specialCooldown ?? 0) <= 1e-8) {
      this.triggerBossSkill();
    }
  }

  /**
   * 立刻触发一次舞王技能：原地起舞并召唤 10 只普通 + 5 只特殊。
   * 正常运行由冷却驱动；验收与测试用它跳过 10 秒等待。
   */
  triggerBossSkill() {
    const boss = this.bossId === null ? undefined : this.zombies.find(z => z.id === this.bossId && z.health > 0);
    if (!boss || this.bossDefeated) return false;
    boss.specialState = 'windup'; boss.specialRemaining = BOSS_DANCE_TIME; boss.dancing = true;
    boss.specialCooldown = BOSS_SKILL_INTERVAL;
    this.summonBossAdds(boss);
    this.emit('boss-summon', boss);
    return true;
  }

  update(delta: number, spawnPosition: (kind?: ZombieKind) => SpawnPosition | null) {
    if (this.failed || !Number.isFinite(delta) || delta <= 0) return;
    if (this.hurtHold > 0) this.hurtHold = Math.max(0, this.hurtHold - delta);
    // 小步推进可防止快移速跨过失败半径，也确保新生僵尸只移动其出生后的时间。
    let remaining = delta;
    while (remaining > 1e-8 && !this.failed) {
      this.prepareSpecials();
      let step = Math.min(remaining, 0.05);
      // 一次遍历同时取最小步长与「是否存在尸体」：原来这里连着扫四遍全量数组。
      let hasDead = false;
      for (const z of this.zombies) {
        const slow = z.slowRemaining ?? 0, special = z.specialRemaining ?? 0, command = z.commandRemaining ?? 0;
        if (slow > 1e-8 && slow < step) step = slow;
        if (special > 1e-8 && special < step) step = special;
        if (command > 1e-8 && command < step) step = command;
        if (!hasDead && z.health <= 0) hasDead = true;
      }
      remaining -= step;
      this.clearDelay = Math.max(0, this.clearDelay - step);
      for (const zombie of this.zombies) if (zombie.health === 0) {
        if (this.corpseHold) continue;
        zombie.downTime = Math.max(0, zombie.downTime - step);
        if (zombie.downTime === 0 && this.mode === 'practice') zombie.health = zombie.maxHealth;
      }
      if (this.mode === 'practice') continue;
      // 只有真的出现尸体时才压缩数组，避免每步都分配新数组。
      if (hasDead) {
        let write = 0;
        for (let read = 0; read < this.zombies.length; read++) {
          const z = this.zombies[read];
          if (z.health > 0 || z.downTime > 0) this.zombies[write++] = z;
        }
        this.zombies.length = write;
      }
      const speed = pressureAt(this.difficulty, this.elapsed + step / 2).speed;
      const movement = this.movement.advance(this.zombies, step, speed);
      for (const zombie of this.zombies) zombie.slowRemaining = Math.max(0, (zombie.slowRemaining ?? 0) - movement.duration);
      for (const zombie of this.zombies) zombie.frozenRemaining = Math.max(0, (zombie.frozenRemaining ?? 0) - movement.duration);
      for (const zombie of this.zombies) zombie.riseRemaining = Math.max(0, (zombie.riseRemaining ?? 0) - movement.duration);
      for (const id of movement.blockedIds) {
        const z = this.zombies.find(candidate => candidate.id === id && candidate.kind === 'charger' && candidate.specialState === 'charging');
        if (z) { z.specialState = 'ready'; z.specialRemaining = 0; z.specialCooldown = ENEMY_RULES.charger.cooldown; this.emit('charger-impact', z); }
      }
      this.advanceSpecials(movement.duration);
      this.applyBurning(movement.duration);
      const previous = this.elapsed;
      this.elapsed += movement.duration;
      if (movement.failed) {
        const attacker = this.zombies.find(z => z.id === movement.breachedId && z.health > 0);
        // 一窝僵尸同时贴脸时，受击无敌内的后续啃咬只推回、不扣血。
        if (this.invulnerable <= 0) {
          this.hitCount++;
          this.invulnerable = HIT_INVULNERABLE;
          this.health = Math.max(0, this.health - SURVIVAL.hitDamage);
        }
        // 血空了先问「不屈不挠」：复活成功就补满生命继续打，失败才进失守特写。
        if (this.health <= 0 && this.tryRevive?.()) {
          this.health = SURVIVAL.playerHealth + Math.max(0, this.healthBonus);
          this.invulnerable = HIT_INVULNERABLE;
        }
        if (this.health <= 0) {
          this.failed = true;
          this.breachedId = movement.breachedId;
          return;
        }
        if (attacker) this.repel(attacker);
      }
      this.invulnerable = Math.max(0, this.invulnerable - movement.duration);
      if (this.waveQueue !== null) {
        // 舞王还在场：本波名单刷完一轮就按这份名单从头再来，直到它被打倒。
        if (!this.waveQueue.length && this.bossId !== null && !this.bossDefeated && this.waveKinds.length) {
          this.waveQueue = [...this.waveKinds];
          this.waveSpawned = 0;
        }
        this.spawnCredit += movement.duration * this.waveSpawnRate;
        if (this.spawnCredit >= 1 - 1e-9 && this.waveQueue.length && this.zombies.length < SURVIVAL.maxZombies) {
          const position = spawnPosition(this.waveQueue[0]);
          if (position) {
            if (this.bossPending) {
              // 舞王顶替本波第一只僵尸：出场时机、名额都与那只僵尸完全一致。
              this.waveQueue.shift();
              this.spawnBoss(position, this.bossPending, true);
              this.bossPending = 0;
            } else {
              this.zombies.push(this.makeZombie(position, this.waveQueue.shift()!));
              this.totalSpawned++;
            }
            this.waveSpawned++; this.spawnCredit -= 1;
          }
        }
        // 保留成功投放后的分数余量，满槽或无合法入口时最多保留一次待投放。
        this.spawnCredit = Math.min(1, Math.max(0, this.spawnCredit));
        continue;
      }
      this.spawnCredit += spawnIntegral(this.difficulty, previous, this.elapsed);
      while (this.spawnCredit >= 1 - 1e-9) {
        this.spawnCredit = Math.max(0, this.spawnCredit - 1);
        if (this.zombies.length < SURVIVAL.maxZombies) {
          const position = spawnPosition();
          if (!position) continue;
          this.zombies.push(this.makeZombie(position));
          this.totalSpawned++;
        }
      }
    }
  }
}
