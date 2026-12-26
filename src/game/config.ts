import type { RogueResult, RogueSnapshot } from './rogue';
import type { WeaponId } from './weapons';
import enemies from '../../configs/enemies.json';
import upgradeData from '../../configs/upgrades.json';
import assistData from '../../configs/assist.json';
import type { AimAssistConfig } from './aimAssist';

export const CONFIG = {
  camera: { fov: 61, height: 4.8, pitch: -0.105 },
  weapon: { capacity: 30, interval: 0.15, reloadDuration: 1.55, range: 180 },
  // 靶子与命中伤害来自 configs/enemies.json，可在面板直接调整。
  target: enemies.target,
};

export type GameMode = 'practice' | 'survival';
/** 对局模式：普通模式打通 20 波即胜利；无尽模式沿用现有曲线一直打下去。 */
export type RunMode = 'classic' | 'endless';
export type Difficulty = 'easy' | 'normal' | 'hard';
export const FIXED_DIFFICULTY = 'hard' satisfies Difficulty;

/**
 * 地狱波起点：普通模式的第 20 波是终点，之后（无尽）每一波僵尸生命乘 1.4。
 *
 * 是复利而不是加法：第 21 波 ×1.4、第 22 波 ×1.96、第 25 波 ×5.38、第 30 波 ×28.9。
 * 例：第 21 波 1.4¹，第 25 波 1.4⁵。
 */
export const HELL_WAVE = 20;
/** 无尽模式里每往后一波，僵尸生命在前一波基础上的倍率。 */
export const HELL_WAVE_MULTIPLIER = 1.5;
/** 某一波的全场生命倍率；1 表示不提升。第 20 波及之前都是 1。 */
export function hellHealthScale(wave: number) {
  if (!Number.isFinite(wave) || wave <= HELL_WAVE) return 1;
  return HELL_WAVE_MULTIPLIER ** (Math.floor(wave) - HELL_WAVE);
}

/** 生命倍率的显示文本：最多两位小数，去掉多余的零（1.4 / 1.96 / 28.9）。 */
export function formatHealthScale(scale: number) {
  if (!Number.isFinite(scale)) return '1';
  const digits = scale < 10 ? 2 : 1;
  return scale.toFixed(digits).replace(/\.?0+$/, '');
}

/** 普通模式的总波数：打通第 20 波就算守到天亮。 */
export const CLASSIC_WAVES = 20;
/** 每隔这么多波出现一只舞王僵尸。 */
export const BOSS_WAVE_INTERVAL = 10;
export const isBossWave = (wave: number) => Number.isSafeInteger(wave) && wave > 0 && wave % BOSS_WAVE_INTERVAL === 0;
/** 舞王基础生命：第 10 波 4 万，第 20 波及以后 32 万；再乘无尽模式的生命倍率。 */
export const BOSS_HEALTH_FIRST = 40000;
export const BOSS_HEALTH_LATER = 320000;
export const bossHealth = (wave: number) => (Number.isFinite(wave) && wave >= 20 ? BOSS_HEALTH_LATER : BOSS_HEALTH_FIRST);
/** 舞王僵尸每 10 秒召唤一次，召唤时原地跳舞。 */
export const BOSS_SKILL_INTERVAL = 10;
/**
 * Boss 关只放慢从入口刷出的小怪：舞王在场时本波名单会循环重放，按这个倍率降低刷出速率。
 * 起舞召唤仍由 BOSS_SKILL_INTERVAL 独立控制，节拍与单次召唤数量都不变。
 */
export const BOSS_WAVE_SPAWN_RATE_SCALE = 0.5;
export const BOSS_DANCE_TIME = 1.8;
/**
 * 舞王半血锁血：血量掉到一半时强制停在 50%，立刻起舞召唤，技能期间无敌。
 * 技能结束（BOSS_DANCE_TIME）后解除无敌，可以继续往下打。
 */
export const BOSS_PHASE_LOCK = 0.5;
/** 惩戒降临的闪电：按目标最大生命结算的比例；舞王免疫这一部分。 */
export const LIGHTNING_DAMAGE_PERCENT = 0.05;
/** 雷霆领域每道落雷的百分比段：按目标最大生命结算；舞王免疫这一部分。 */
export const THUNDER_DAMAGE_PERCENT = 0.2;
/** 闪电的固定伤害部分（雷霆领域的每一道雷都带这一段）。 */
export const LIGHTNING_DAMAGE_FLAT = 500;
/** 雷霆领域：技能持续减半的倍率。 */
export const THUNDER_DURATION_SCALE = 0.5;

/** 舞王每次召唤的重装履带机数量。 */
export const BOSS_SUMMON_BULK = 10;
export const BOSS_SUMMON_SPECIAL = 5;
/** 第 20 波起舞王才会额外召唤特殊敌人，第 10 波只召唤重装履带机。 */
export const BOSS_SUMMON_SPECIAL_WAVE = 20;
/** 召唤出来的「特殊僵尸」从这几类里轮流取。 */
export const BOSS_SUMMON_KINDS = ['football', 'charger', 'wizard'] as const;

/** 机器人机型的固定顺序，决定 HUD 计数、图鉴与波次抽取顺序。 */
export const ZOMBIE_KINDS = ['normal', 'cone', 'bucket', 'football', 'giant', 'wizard', 'charger', 'howler', 'berserker', 'sniper', 'dancer'] as const;
export type ZombieKind = typeof ZOMBIE_KINDS[number];
/** 图鉴与出怪种类一一对应，没有额外的特殊条目。 */
export type BestiaryKind = ZombieKind;
export const BESTIARY_KINDS: BestiaryKind[] = [...ZOMBIE_KINDS];
export interface ZombieType { label: string; health: number; armor: number; speed: number; scale: number; }
export type GamePhase = 'ready' | 'playing' | 'paused' | 'breaching' | 'failed' | 'countdown' | 'upgrade' | 'victory';

/** 生命、护甲、移速倍率与体型倍率都在 configs/enemies.json 的 types 下。 */
export const ZOMBIE_TYPES = enemies.types as unknown as Record<ZombieKind, ZombieType>;
export const emptyZombieCounts = () => Object.fromEntries(ZOMBIE_KINDS.map(kind => [kind, 0])) as Record<ZombieKind, number>;

export const PRESSURE = enemies.pressure;
export const ENEMY_RULES = enemies.rules;
export const ARMOR_SPAWNS = enemies.armorSpawns;
export const SURVIVAL = enemies.survival;
export const CROWD = enemies.crowd;
/** 每局可用的三选一刷新次数，来自 configs/upgrades.json。 */
export const ROGUE_RULES = { rerollsPerRun: upgradeData.rerollsPerRun };
/** 攻击吸附（PC 与手机通用），来自 configs/assist.json。 */
export const AIM_ASSIST = assistData as AimAssistConfig;

export const DIFFICULTIES = {
  easy: { label: '简单', description: '仅双足机，爆头 1 枪击毁' },
  normal: { label: '普通', description: `开局即按比例混入${ZOMBIE_TYPES.cone.label}，爆头需 2 枪` },
  hard: { label: '困难', description: `开局即按比例加入${ZOMBIE_TYPES.cone.label}与${ZOMBIE_TYPES.bucket.label}，${ZOMBIE_TYPES.bucket.label}爆头需 4 枪` },
} as const;

export const zombieSpeed = (kind: ZombieKind) => ZOMBIE_TYPES[kind].speed;
export const zombieScale = (kind: ZombieKind) => ZOMBIE_TYPES[kind].scale;

export interface RunResult {
  rogue?: RogueResult;
  id: string;
  difficulty: Difficulty;
  duration: number;
  kills: number;
  shots: number;
  hits: number;
  endedAt: string;
  /** 玩家在暂停菜单主动结束本局：仍算一次失败成绩，照常计入排行榜。 */
  forfeited?: boolean;
}
export interface GameSnapshot {
  rogue?: RogueSnapshot;
  /** 当前对局模式：普通（20 波）或无尽。 */
  runMode: RunMode;
  /** 无尽模式是否已解锁（通关过一次普通模式）。 */
  endlessUnlocked: boolean;
  /** 普通模式通关后停在选择界面：true 时结算面板显示「进入无尽 / 退回主菜单」。 */
  victoryChoice: boolean;
  /** 通关字幕阶段：先播「你坚守到了天亮」，字幕结束才出现选择弹窗。 */
  victoryCaption: boolean;
  /** 开局字幕中：界面显示「你是最后的守望者」字幕，并隐藏 HUD 与波次横幅。 */
  introCaption?: boolean;
  /** 开局前的黑色加载界面：着色器编译期间盖住画面。 */
  loading?: boolean;
  /** 本波僵尸生命倍率（普通模式恒为 1，无尽第 21 波起逐波提升）。 */
  waveHealthScale: number;
  /** 本局开过几次技能：纯净瞄准成就用。 */
  skillUses: number;
  /** 累计总击杀（含本局）：小试牛刀 / 大展身手 / 无人可挡用。 */
  lifetimeKills: number;
  /** 累计通过的总波数：枪械解锁按它算。 */
  clearedWaves: number;
  /** 每把枪当前是否可选：锁着的枪在部署界面置灰并写出还差几波。 */
  weaponUnlocks: Record<WeaponId, boolean>;
  /** 舞王僵尸血条：只给比例，界面不显示具体数值。 */
  boss: { ratio: number; dancing: boolean; invulnerable: boolean } | null;
  weaponsReady: boolean; weaponIndex: number; requestedWeapon: number; switching: boolean; reloadQueued: boolean; inventory: number[];
  phase: GamePhase;
  mode: GameMode;
  difficulty: Difficulty;
  survived: number;
  alive: number;
  zombieCounts: Record<ZombieKind, number>;
  nearest: number | null;
  spawnRate: number;
  speed: number;
  result: RunResult | null;
  ammo: number;
  reloading: boolean;
  shots: number;
  hits: number;
  kills: number;
  fps: number;
  yaw: number;
  pitch: number;
  sound: boolean;
  volume: number;
  breach: { id: number; kind: ZombieKind; x: number; y: number; side: string } | null;
  /** 玩家血量与上限；归零才结束本局。 */
  health: number;
  maxHealth: number;
  /** 已挨啃的次数，用作受击反馈的重播标识。 */
  hurt: number;
  /** 鼠标灵敏度（仅 PC 设置使用）。 */
  sensitivity: number;
  /** 触屏灵敏度：手机上的拖动/点按瞄准按它缩放。 */
  touchSensitivity: number;
  /** 开火时的画面抖动，设置里可关闭。 */
  shake: boolean;
  /** 命中伤害数字，设置里可关闭。 */
  damageNumbers: boolean;
  assist: { enabled: boolean; radiusPx: number; maxDistance: number };
}
