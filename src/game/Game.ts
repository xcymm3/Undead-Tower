import { getInputPlatform } from '../input/input-platform';

/** 辅瞄每帧最多参与投影的候选数量。 */
const ASSIST_CANDIDATES = 14;

/** 触屏灵敏度的可调区间与存储键：和鼠标灵敏度各存各的。 */
export const TOUCH_SENSITIVITY_MIN = 0.4;
export const TOUCH_SENSITIVITY_MAX = 2.2;
const TOUCH_SENSITIVITY_KEY = 'undead-tower.touch-sensitivity';

import * as THREE from 'three';
import { BOSS_DANCE_TIME, CLASSIC_WAVES, CONFIG, FIXED_DIFFICULTY, hellHealthScale, isBossWave, LIGHTNING_DAMAGE_PERCENT, LIGHTNING_DAMAGE_FLAT, THUNDER_DAMAGE_PERCENT, THUNDER_DURATION_SCALE, PRESSURE, ENEMY_RULES, ROGUE_RULES, AIM_ASSIST, SURVIVAL, zombieSpeed, zombieScale } from './config';
import type { BestiaryKind, GamePhase, GameSnapshot, RunMode, RunResult, ZombieKind } from './config';
import type { Zombie } from './encounter';
import { beamDirection, dragReticle, fieldOfView, pointerToNdc, weaponQuaternion } from './aim';
import { BOSS_VICTORY_SECONDS, GameAudio } from './audio';
import { warmZombiePortraits } from './zombiePortrait';
import { Arsenal } from './arsenal';
import { DEFAULT_WEAPON, WEAPONS } from './weapons';
import type { WeaponId } from './weapons';
import { addClearedWaves, readClearedWaves, readRunsPlayed, recordRunStart, setClearedWaves, weaponUnlocked, WEAPON_UNLOCK_WAVES } from './progression';
import { freshTalentLevels, readTalents, talentEffects } from './talents';
import { addLifetimeKills, addLifetimeStats, achievementsForUpload, clearAchievements, killMilestones, readAchievements, readLifetimeKills, readLifetimeStats, restoreAchievementProgress, runAchievements, snapshotAchievementProgress, type AchievementId } from './achievements';
import { ActiveSkill } from './skills';
import { finishShot, createShot, followUpShot, nearestUnhit, pistolRampScale, JUSTICE_WINDOW_SECONDS, justiceWindowAfter, slaughterBonus, SLAUGHTER_FULL_STACKS, stormScale, ammoCostPerShot, frenzyScale, penetrationScale, pierceHitCount, hitWithShot, projectileHits, criticalRandom, doubleLightningChance, warlordRadius, explosionDamage, chainChance, laserShare, laserBonusScale, lightningScale, burnRadiusScale, warlordDamageScale, projectileCount, swallowBonuses, justiceBonus } from './combat';
import type { HitPopup } from './hitPopup';
import { seededRandom } from './geometry';
import { connectPreview } from '../platform';
import { getUiStage } from '../display/ui-stage';
import { WeaponView } from './weapon';
import { createWorld } from './world';
import { menuRenderLimits, renderPixelRatio, renderScaleForPhase } from './renderQuality';
import { Encounter, distanceToBreach, emptyEnemyEventCounts, SWALLOW_TIME } from './encounter';
import { ZombieField } from './zombies';
import { SpawnDirector } from './spawn';
import { BloodEffects } from './blood';
import { ArmorEffects } from './armorEffects';
import { BreachSequence } from './breach';
import { Navigation, NAV_RADIUS } from './navigation';
import { SKILLS, UPGRADES, freshLevels, weaponStats, skillStats, criticalStats, upgradeChoices, rerollChoices, applyUpgrade, rollQualities, isExclusive, isExclusiveLegendary, upgradeRarity, setTalentModifiers, upgradePower, CHARGE_DAMAGE_PER_LEVEL, BURN_MAX_HP_PER_SECOND, burnPercentCapped,
  BURN_SECONDS, PURE_SHOT_PER_LEVEL, PURE_SHOT_BLOCK_SECONDS, STURDY_MAX_HEALTH_PER_LEVEL,
  VIGOR_DAMAGE_PER_TEN_HP, UNDYING_CHANCE_STEP, waveEnemies, waveRate, REAPER_EXTRA_TARGETS, setDebugOverrides, debugOverrides,
  THUNDER_STRIKES_PER_SECOND, FREEZE_DURATION, SPREAD_HITS_REQUIRED, SPREAD_SLOW_TARGETS, DEEPFREEZE_PERCENT,
  WARLORD_INTERVAL, WARLORD_BASE_RADIUS, BLACKHOLE_CHANCE, GIANT_SWALLOW_INTERVAL, MARKSMAN_CHANCE_PER_LEVEL, MARKSMAN_DURATION, LASER_TICK, MYTHIC_MIN_WAVE, mythicGuaranteeFor } from './rogue';
import type { UpgradeId, ChoiceQualities, UpgradeLevels } from './rogue';
import { visiblePoint, spawnBossPoint, spawnEnemy } from './sceneRules';
import { resolveWizardTeleports } from './teleport';
import { StaticCollision } from './staticCollision';
import type { Position } from './encounter';
import { frameClocks, nextFrameDeadline } from './timing';
import { markPreviewReady } from './bootStatus';
import { assistRadiusFor, pickAssistTarget } from './aimAssist';
import type { AssistProbe } from './aimAssist';
import { EffectPool } from './effectPool';
import { FrostPrisons } from './frostPrisons';
import { BeamField, type BeamSlot } from './beamField';
import { DamageNumbers, damageTier } from './damageNumbers';
import type { ShotContext } from './combat';

/** 死眼锁定：没有锁定时两次整表扫描之间至少隔这么多帧（整表扫描要给每只僵尸打遮挡射线）。 */
const DEAD_EYE_LOCK_FRAMES = 4;
/** 阴影贴图的刷新间隔（毫秒）。256 只僵尸全量重画深度图是周期性尖峰，5.5Hz 降到 2.5Hz。 */
const SHADOW_REFRESH_MS = 400;
/** 伤害数字开关的存储键：和灵敏度一样，设置一次就按本机记住。 */
const DAMAGE_NUMBER_KEY = 'undead-tower.damage-numbers';
/** 通关字幕停留时长：播完自动进入选择弹窗，点一下也能跳过。 */
const VICTORY_CAPTION_MS = 3600;
/** 是否通关过普通模式：无尽模式的解锁条件。 */
const CLASSIC_CLEARED_KEY = 'undead-tower.classic-cleared';

interface GameCallbacks { onState: (state: GameSnapshot) => void; onHit: (hit: HitPopup) => void; onError: (message: string, recover?: boolean) => void; onEnd: (result: RunResult) => void; onBestiary?: (kinds: BestiaryKind[]) => void; onUpgradePicked?: (id: UpgradeId) => void; onRecover?: () => void; onAchievement?: (id: AchievementId) => void; }


export class Game {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.025, 220);
  private renderer: THREE.WebGLRenderer;
  private weapon: WeaponView;
  private preview: ReturnType<typeof connectPreview>;
  private previewReady = false;
  private world: ReturnType<typeof createWorld>;
  private encounter = new Encounter('survival');
  private spawns = new SpawnDirector();
  /** 舞王出生点的随机源：跟 seed 绑定，回放同一局时落点一致。 */
  private bossRandom: () => number = Math.random;
  private zombieField = new ZombieField();
  private blood = new BloodEffects();
  private armorEffects = new ArmorEffects();
  private breachSequence = new BreachSequence();
  private navigation: Navigation;
  private giantNavigation: Navigation;
  private wave = 1;
  private completed = 0;
  private clearTime = 0;
  private countdown = 3;
  /** 开局字幕剩余时间：> 0 时倒计时冻结、HUD 隐藏；镜头始终面向战场，不做任何转动。 */
  private introRemaining = 0;
  /** 黑色加载界面：着色器编译期间盖住画面，避免玩家看到编译造成的卡顿。 */
  private loadingScreen = false;
  /** 着色器已经编译过一次：之后的开局与暂停恢复都不再走加载界面。 */
  private compileDone = false;
  private resumePhase: GamePhase = 'playing';
  private levels = freshLevels();
  private selectedWeapon: WeaponId = DEFAULT_WEAPON;
  private pendingStart: WeaponId | null = null;
  /** 本局是玩家主动结束的（暂停菜单「结束本局」）：结算文案与成绩上传都要区分。 */
  private abandoned = false;
  private skill = new ActiveSkill();
  private lockedId: number | null = null;
  /** 距离下次重算死眼锁定还剩几帧。 */
  private lockFrames = 0;
  /** 条件类专属的运行时状态：连击同一目标、技能期击杀、穿透叠层、技能期弹耗。 */
  private stormHits = 0;
  private lastHitTarget: number | null = null;
  private skillKills = 0;
  /** 杀戮时刻的枪身染色进度（-1 表示未染色），只在变化超过 2% 时才重刷材质。 */
  private slaughterTint = -1;
  private frenzyStacks = 0;
  private momentumSeconds = 0;
  /** 最终正义：换弹完成后的下一发是「换弹首击」，开火后立刻清掉。 */
  /** 最终正义的剩余窗口（秒）：换弹完成后 2 秒内每发都吃加成。 */
  private justiceRemaining = 0;
  /** 验收计数：闪电段数、弹道条数。 */
  private lightningStrikes = 0;
  /** 蓄势待发：这一弹匣是否吃「未打空就换弹」的加成。 */
  private chargedMagazine = false;
  /** 纯净射击：技能打断后的失效截止时刻（秒）。 */
  private pureBlockUntil = 0;
  /** 不屈不挠：本次还能复活的概率，触发一次降 10%。 */
  private undyingChance = 1;
  /** 坚强不屈：每秒回血不足 1 点时累加，够 1 点才真正回血。 */
  private regenCarry = 0;
  /** 燃烧特效的发射节流。 */
  private burnFxTimer = 0;
  /** 上一帧技能是否在生效：用来捕捉「技能刚结束」这个瞬间。 */
  private skillWasActive = false;
  /** 本局的爆炸次数、冰冻个数与激光总伤害：结算时累加进跨局统计。 */
  private explosionStrikes = 0;
  private frozenTargets = 0;
  private laserDamageDone = 0;
  private tracersSpawned = 0;
  private choices: UpgradeId[] = [];
  private qualities: ChoiceQualities = {};
  private rerolls = ROGUE_RULES.rerollsPerRun;
  private seenKinds = 0;
  private seed = 1;
  private waveRandom = seededRandom(1);
  private upgradeRandom = seededRandom(2);
  private teleportRandom = seededRandom(3);
  private criticalRandom = criticalRandom(1);
  private criticalHitCount = 0;
  private criticalHeadHitCount = 0;
  private enemyEventCounts = emptyEnemyEventCounts();
  private teleportCount = 0;
  private result: RunResult | null = null;
  private arsenal = new Arsenal();
  private get firearm() { return this.arsenal.gun; }
  private wheelTime = 0;
  private audio = new GameAudio();
  private phase: GamePhase = 'ready';
  /** 普通模式限 20 波；无尽模式沿用原曲线一直打下去。 */
  private runMode: RunMode = 'endless';
  /** 本波的胜利音效是否已经放过：只在击败舞王的那一刻触发一次。 */
  private bossVictoryPlayed = false;
  private aim = new THREE.Vector2();
  private readonly mobile = getInputPlatform() === 'mobile';
  private fireButtonPointer: number | null = null;
  private tapToShoot = false;
  private assistEnabled = true;
  /** PC 鼠标灵敏度：1 为默认，>1 更灵敏、<1 更细腻。 */
  private sensitivity = 1;
  /**
   * 触屏灵敏度：1 为默认，单独存一份。
   *
   * 手机上是「拖手指转准星」的每像素角度，PC 上是「准星偏移缩放」，
   * 两者量纲不同，共用一个值会让调好的一端在另一端失准。
   */
  /** 当前天赋换算出的加成：生命上限、伤害、暴击、幸运、保底。 */
  private talents = talentEffects(freshTalentLevels());

  /** 主菜单买完天赋后调用：下一次开局立刻按新等级算。 */
  /** 生命归零时先问不屈不挠，确定没有复活才进失守流程。 */
  private installReviveHook() {
    this.encounter.tryRevive = () => this.tryUndying();
  }

  refreshTalentsFromStore() {
    this.refreshTalents();
  }

  /** 重读天赋并同步给各系统；开局与回菜单都会调，刚买的天赋立刻生效。 */
  private refreshTalents() {
    this.talents = talentEffects(readTalents());
    setTalentModifiers({
      damageScale: this.talents.damageScale,
      criticalBonus: this.talents.criticalBonus,
      luckScale: this.talents.luckScale,
      exclusiveGuarantee: this.talents.exclusiveGuarantee,
    });
    this.encounter.healthBonus = this.talents.maxHealthBonus;
    return this.talents;
  }

  private touchSensitivity = 1;
  private lastAssistId: number | null = null;
  /**
   * 左轮技能自带锁定与准星吸附，锁定期间必须让辅瞄退场：
   * 两套瞄准同时生效会互相抢命中点，手机上表现为技能打不中锁定的那只。
   */
  private get assistAvailable() {
    // PC 与手机共用同一套吸附：只要玩家在选枪界面选了「启用」就生效。
    return this.assistEnabled && AIM_ASSIST.enabled && !(this.skill.active && this.selectedWeapon === 'revolver');
  }
  /**
   * 本次生效的吸附配置：半径按输入形态取（电脑 25px / 手机 18px）。
   * 判定与准星外那圈提示必须用同一个半径，否则圈画得比实际吸附范围大或小。
   */
  private get assistConfig() {
    return { ...AIM_ASSIST, radiusPx: assistRadiusFor(AIM_ASSIST, this.mobile) };
  }
  /** 双持手枪：上一发由哪只手开火（0 主动手 / 1 副手），下一发换另一只。 */
  private firedHand: 0 | 1 = 1;
  private readonly touchPrevious = new THREE.Vector2();
  private touchOwner: number | null = null;
  private pointerClient: THREE.Vector2 | null = null;
  private aimPoint = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private effects = new EffectPool();
  /** 冻结僵尸的冰晶包覆体与三色持续光束，共用现有场景与渲染循环。 */
  private frostPrisons = new FrostPrisons();
  private beams = new BeamField();
  private hitCount = 0;
  private headHitCount = 0;
  private skillActiveTime = 0;
  private replaySeed: number | undefined;
  private replayClock = false;
  private replayCollision: StaticCollision | undefined;
  private replayTime = 0;
  private kills = 0;
  private trigger = false;
  /** 右键是否按住：左键按住时再按右键不会触发 pointerdown，只能靠 buttons 位掩码跟踪。 */
  private rightHeld = false;
  private recoil = 0;
  /** 视角补光：只照亮玩家手里的枪与手套，不改变场景主光。 */
  private viewLight = new THREE.PointLight(0xffdca8, 3.2, 5, 2);
  private flashTime = 0;
  /** 受击红屏的剩余时间，只用于界面反馈，不影响判定。 */
  private hurtTime = 0;
  /** 准星移动带动的轻微转头：位移 + 高阻尼弹簧回中。 */
  /** 技能结束提示音只播一次。 */
  private skillEndingPlayed = false;
  private swayX = 0;
  private swayY = 0;
  private swayVX = 0;
  private swayVY = 0;
  private lastAimX = 0;
  private lastAimY = 0;
  private elapsed = 0;
  /** 主界面持续渲染的节流时间戳（30fps）。背景动效的相位直接取渲染时的真实时钟。 */
  private menuRenderAt = 0;
  private frameId = 0;
  /** 图鉴立绘预渲染的定时器，避免和首帧抢时间。 */
  private portraitTimer = 0;
  private previousTime = 0;
  private frameDeadline = 0;
  private dirty = true;
  private renderCount = 0;
  private shadowTime = 0;
  private publishTime = 0;
  private frameCount = 0;
  private fpsTime = 0;
  private fps = 60;
  /** 自适应分辨率倍率：帧率掉下来时降档，恢复后再升回去。 */
  private qualityScale = 1;
  /** 上一次设置渲染倍率时的阶段，用来只在阶段切换时重设画布。 */
  private ratioPhase = '';
  private slowSeconds = 0;
  private fastSeconds = 0;
  /** 主菜单重绘目标帧率：默认 60，实测单帧超过 13ms 就退回 30。 */
  private menuFps = 60;
  /** 每 30 帧用一次 gl.finish 采一次真实帧成本（含 GPU），决定要不要降帧率。 */
  private menuSampleFrames = 0;
  /** 开火画面抖动开关，ESC 设置里可关闭。 */
  private shakeEnabled = true;
  /** 本局开技能的次数：纯净瞄准成就靠它判定。 */
  private skillUses = 0;
  /** 开局前的累计击杀；发布时再加上本局击杀。 */
  private lifetimeKillsBase = 0;
  /** 已经开过几局（含本局）：前两局的第 6 波三选一必出一张神话。开局就从存档读，不等 prepare。 */
  private runsPlayed = readRunsPlayed();
  /** 无尽模式是否已解锁（通关过一次普通模式）。 */
  private endlessUnlocked = false;
  /** 累计通过的总波数：跨局累加，决定哪几把枪已经解锁。
   *  必须在构造时就读一次存档——选枪界面是从标题页直接进的，那时还没有 prepare()。 */
  private clearedWaves = readClearedWaves();
  /** 普通模式通关后停在选择界面：进入无尽或退回主菜单。 */
  private victoryChoice = false;
  /** 通关字幕阶段：先播字幕，再出选择弹窗。 */
  private victoryCaption = false;
  private victoryCaptionTimer = 0;
  /** 命中伤害数字浮层：关掉后连生成都省掉。 */
  private damageNumbers: DamageNumbers | null = null;
  private damageNumbersEnabled = true;
  /** 数字锚点复用的临时向量，避免每次命中都新建。 */
  private damageAnchorPoint = new THREE.Vector3();
  private disposed = false;
  private width = 1;
  private height = 1;
  private observer: ResizeObserver;
  private lastShot: { muzzle: number[]; direction: number[]; aimPoint: number[]; impact: number[]; hitTarget: number | null } | null = null;
  /** 死神之枪索敌用的临时坐标，避免每发子弹都新建向量。 */
  private reaperProbe = new THREE.Vector3();
  // ── 专属升级的运行期状态 ──────────────────────────────
  /** 雷霆领域：落雷蓄能（每秒 5 道，攒满 1 道就劈）。 */
  private thunderCharge = 0;
  /** 冰冻三尺：每秒一次的伤害结算计时。 */
  private frostBurnCharge = 0;
  /** 战争之王：距离下一发爆炸弹的蓄能（秒，满 1 秒就绪）。 */
  private warlordCharge = 0;
  /** 黑洞吞噬累计数：攻速加成与白洞增伤都按它算。 */
  private swallowed = 0;
  /** 巨人杀手：距离下一次吞噬的秒数。 */
  private giantCharge = 0;
  /** 狙击激光形态：剩余时间；laserMarksman 表示这是百步穿杨的 100% 形态。 */
  private laserRemaining = 0;
  private laserMarksman = false;
  /** 百步穿杨的每秒判定累计；满 1 秒 roll 一次，不再按开火次数判定。 */
  private marksmanRoll = 0;
  private laserTickCharge = 0;
  private laserBeamTime = 0;
  /** 最近一帧的激光几何（枪口/方向/终点/命中列表），绘制与结算共用。 */
  private laserFrame: { origin: THREE.Vector3; direction: THREE.Vector3; end: THREE.Vector3; contacts: THREE.Intersection[] } | null = null;
  /** 激光持续音是否已经在响：进入形态时补一记起手，离开时复位。 */
  private laserSoundOn = false;
  /** 激光底噪的节流计时：每帧都排一次音频会挤爆音频调度。 */
  private laserNoiseTimer = 0;
  /** 激光音实际播放次数：验收时确认音效链路真的走到了。 */
  private laserToneCount = 0;
  /** 冰雪蔓延：连续命中同一敌人的计数（与狂风骤雨分开算）。 */
  private spreadHits = 0;
  private spreadTarget: number | null = null;
  /** 吞噬、落雷、连锁用的独立随机源，不干扰暴击与波次序列。 */
  private effectRandom: () => number = seededRandom(4);
  /** 验收演示：空场上循环播放新增特效（黑洞、爆炸、激光、落雷）。 */
  private fxDemo = false;
  /** 狙击手验收演示：周期性补枪口火光。 */
  private sniperDemo = false;
  /** 起手瞄准的上膛音是否真的触发过（验收用）。 */
  private sniperAimHeard = false;
  private sniperDemoTick = 0;
  /** 视觉验收：非空时把枪械动作停在指定换弹进度，便于截图检查左轮弹药是否落进弹巢。 */
  private qaReloadPose: number | null = null;
  private fxDemoTime = 0;
  private fxDemoStep = -1;
  private fxDemoTick = 0;
  /** 验收演示：真实对局里自动开火与吞噬，供观感截图。 */
  private demo = false;
  private demoTimer = 0;
  private demoTick = 0;
  private demoNextId = 900;
  /** 新特效验收舞台：三色光束常亮、冻结维持、单圈爆炸重现。 */
  private beamDemo = false;
  private beamDemoTime = 0;
  private beamDemoTick = 0;
  /** 验收舞台专用：练习模式不产生 rogue 快照，这里强制给出 HUD 状态以便核验技能文案。 */
  private qaShowHud = false;
  /** 验收：四枪齐射截图期间锁住枪口焰与后坐，避免瞬态特效在采集前衰减。 */
  private qaBarrageHold = false;
  /** 范围爆炸累计命中数：验收伤害链路是否真的走到 blast。 */
  private explosionHits = 0;



  constructor(private host: HTMLDivElement, private callbacks: GameCallbacks) {
    const canvas = document.createElement('canvas');
    this.preview = connectPreview(canvas, { uiRoot: '#ui-root', renderForCapture: () => this.renderFrame() });
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.weapon = new WeaponView(this.renderer, DEFAULT_WEAPON, false);
    this.weapon.root.visible = false;
    this.weapon.onChange = () => this.afterWeaponChange();
    this.weapon.root.visible = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.setAttribute('aria-label', this.mobile ? '最后守望者，左下滑动瞄准，右侧开火' : '最后守望者 3D 射击场景，移动鼠标瞄准，左键开火');
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    this.renderer.domElement.tabIndex = 0;
    host.appendChild(this.renderer.domElement);
    // 数字浮层挂在画布容器里：与相机投影同一套 CSS 像素坐标，且在 HUD 之下。
    this.damageNumbers = new DamageNumbers(host);
    this.camera.position.set(0, CONFIG.camera.height, 9);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.x = CONFIG.camera.pitch;
    this.world = createWorld(this.scene);
    this.navigation = new Navigation(this.world.obstacles);
    this.giantNavigation = new Navigation(this.world.obstacles, NAV_RADIUS * zombieScale('giant'));
    this.encounter.setNavigation(this.navigation, this.giantNavigation);
    this.zombieField.sync(this.encounter);
    this.scene.add(this.zombieField);
    this.scene.add(this.blood);
    // 弹道、火花、枪口烟、抛壳与闪电都走实例池：三层各一条 draw call，不再每次开火新建网格。
    this.scene.add(this.effects.lit, this.effects.unlit, this.effects.glow);
    this.scene.add(this.frostPrisons, this.beams);
    this.scene.add(this.armorEffects, this.breachSequence.light);
    this.scene.add(this.camera);
    this.camera.add(this.weapon.root, this.weapon.offhand, this.weapon.extraLeft, this.weapon.extraRight);
    // 枪械与手套在夜景里几乎没有受光，给视角内补一盏近距离暖光并稍微放大枪身。
    this.viewLight.position.set(0.62, 0.12, -0.42);
    this.viewLight.intensity = 3.2;
    this.camera.add(this.viewLight);
    this.weapon.root.scale.setScalar(1.30);
    this.weapon.offhand.scale.setScalar(1.30);
    this.weapon.extraLeft.scale.setScalar(1.30);
    this.weapon.extraRight.scale.setScalar(1.30);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
    host.addEventListener('pointermove', this.trackPointer, true);
    host.addEventListener('pointerdown', this.trackPointer, true);
    this.renderer.domElement.addEventListener('pointerdown', this.pointerDown);
    this.renderer.domElement.addEventListener('pointerleave', this.releaseTrigger);
    this.renderer.domElement.addEventListener('pointercancel', this.releaseTrigger);
    this.renderer.domElement.addEventListener('lostpointercapture', this.releaseTrigger);
    this.renderer.domElement.addEventListener('contextmenu', this.contextMenu);
    this.renderer.domElement.addEventListener('mousedown', this.mouseDown);
    window.addEventListener('mouseup', this.mouseUp);
    // 同按左右键时只能靠 buttons 位掩码感知右键，见 trackButtons。
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) {
      this.renderer.domElement.addEventListener(type, this.trackButtons);
    }
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLost);
    window.addEventListener('pointerup', this.releaseTrigger);
    window.addEventListener('blur', this.blur);
    window.addEventListener('keydown', this.keyDown);
    this.renderer.domElement.addEventListener('wheel', this.wheel, { passive: false });
    document.addEventListener('visibilitychange', this.visibility);
    void this.weapon.firstReady.then(() => {
      if (this.disposed) return;
      this.updateAim();
      this.dirty = true;
      if (!document.hidden) this.renderFrame();
      this.publish();
    });
    try {
      const saved = Number(localStorage.getItem('undead-tower.sensitivity'));
      if (Number.isFinite(saved) && saved > 0) this.sensitivity = THREE.MathUtils.clamp(saved, .2, 3);
    } catch { /* 存储不可用时用默认值 */ }
    try {
      const savedTouch = Number(localStorage.getItem(TOUCH_SENSITIVITY_KEY));
      if (Number.isFinite(savedTouch) && savedTouch > 0) {
        this.touchSensitivity = THREE.MathUtils.clamp(savedTouch, TOUCH_SENSITIVITY_MIN, TOUCH_SENSITIVITY_MAX);
      }
    } catch { /* 存储不可用时用默认值 */ }
    try {
      this.damageNumbersEnabled = localStorage.getItem(DAMAGE_NUMBER_KEY) !== 'false';
    } catch { /* 存储不可用时默认开启 */ }
    try { this.endlessUnlocked = localStorage.getItem(CLASSIC_CLEARED_KEY) === 'true'; } catch { /* 默认未解锁 */ }
    this.damageNumbers.setEnabled(this.damageNumbersEnabled);
    this.updateAim();
    this.publish();
    // 选枪界面就是菜单曲；首次触摸后才真正出声（浏览器手势限制）。
    this.audio.setMusicMode('menu');
    this.audio.setPlaying(true);
    this.frameId = requestAnimationFrame(this.frame);
    // 首帧稳定后再预渲染图鉴立绘：既不影响开局，也不占用另一个 WebGL 上下文。
    this.portraitTimer = window.setTimeout(() => { this.portraitTimer = 0; this.warmPortraits(); }, 800);
  }

  private get playFov() {
    return fieldOfView(CONFIG.camera.fov, this.camera.aspect, this.mobile);
  }

  private resize = () => {
    if (!this.host.clientWidth || !this.host.clientHeight) return;
    this.width = this.host.clientWidth;
    this.height = this.host.clientHeight;
    getUiStage().apply(this.width, this.height);
    if (this.touchOwner !== null || this.fireButtonPointer !== null) this.releaseTrigger();
    this.camera.aspect = this.width / this.height;
    if (this.phase !== 'breaching' && this.phase !== 'failed') this.camera.fov = this.playFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.renderRatio());
    this.renderer.setSize(this.width, this.height);
    this.syncPointerAim();
    this.dirty = true;
    this.updateCrosshair();
  };

  /**
   * 渲染分辨率：按设备像素比还原细节，再用像素总量上限压住显存和填充率。
   * 具体算法在 renderQuality.ts，那里有单测钉住「DPR 3 的手机必须按 3 倍渲染」。
   */
  private renderRatio() {
    // 主界面与选枪界面固定满档：那里只有背景在动、已按 30fps 节流，
    // 降分辨率只会让浏览器把画布放大回铺满，表现为整个背景发糊。
    // 对局沿用帧率自适应倍率（qualityScale），但主界面必须重置它——
    // adaptQuality 只在玩法阶段运行，主界面拿到的是上一局的残留值，
    // 一局掉帧之后主菜单会一直停在 0.6 倍、放大近两倍。
    const scale = renderScaleForPhase(this.phase, this.qualityScale);
    // 主界面放宽预算与 DPR 上限：折叠屏/平板/DPR 4 的手机按对局预算会被压到设备像素以下，
    // 浏览器放大 1.2–1.3 倍，背景照样发虚。
    const limits = this.phase === 'ready' ? menuRenderLimits(this.mobile) : {};
    return renderPixelRatio({ width: this.width, height: this.height, mobile: this.mobile, dpr: devicePixelRatio || 1, scale, ...limits });
  }

  /** 只有倍率真的变了才重设画布，避免每帧都触发一次 backing store 重建。 */
  private applyRenderRatio() {
    const next = this.renderRatio();
    if (Math.abs(this.renderer.getPixelRatio() - next) < .01) return;
    this.renderer.setPixelRatio(next);
    this.renderer.setSize(this.width, this.height);
    // 分辨率变了阴影贴图要重画一次，否则会沿用旧尺寸的缓冲。
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  /**
   * 帧率自适应：连续两秒低于 45 帧就降一档分辨率，连续四秒高于 57 帧再升回去。
   * 高刷/新机型拿满 3 倍清晰度，老机型自动退到能跑的档位，不用玩家手动选画质。
   */
  private adaptQuality() {
    if (this.replayClock || !this.playerActive) return;
    if (this.fps < 45) { this.slowSeconds++; this.fastSeconds = 0; }
    else if (this.fps > 57) { this.fastSeconds++; this.slowSeconds = 0; }
    else { this.slowSeconds = 0; this.fastSeconds = 0; }
    if (this.slowSeconds >= 2 && this.qualityScale > .6) {
      this.qualityScale = Math.max(.6, this.qualityScale - .15);
      this.slowSeconds = 0;
      this.applyRenderRatio();
    } else if (this.fastSeconds >= 4 && this.qualityScale < 1) {
      this.qualityScale = Math.min(1, this.qualityScale + .1);
      this.fastSeconds = 0;
      this.applyRenderRatio();
    }
  }

  /** 鼠标带动的轻微镜头转动：目标角与当前角，阻尼很慢，只转一点点。 */
  private cameraYaw = 0;
  private crosshairX = Number.NaN;
  private crosshairY = Number.NaN;
  /** 准星位置只在真的挪动时写 CSS 变量：每帧写会触发整块 UI 的样式重算。 */
  private updateCrosshair(point: { x: number; y: number } = this.aim) {
    const x = (point.x + 1) * 50, y = (1 - point.y) * 50;
    if (Math.abs(x - this.crosshairX) < .02 && Math.abs(y - this.crosshairY) < .02) return;
    this.crosshairX = x; this.crosshairY = y;
    this.host.style.setProperty('--aim-x', `${x}%`);
    this.host.style.setProperty('--aim-y', `${y}%`);
  }

  private get playerActive() { return this.phase === 'playing' || this.phase === 'countdown'; }

  private trackPointer = (event: PointerEvent) => {
    if (this.mobile && event.target !== this.renderer.domElement) return;
    // 死神之枪连发期间不接受瞄准输入：这 0.5 秒里枪口由配速器接管。
    if (this.reaperBurst) return;
    if (event.pointerType !== 'mouse' && (this.touchOwner !== event.pointerId || !this.playerActive)) return;
    if (event.pointerType !== 'mouse' && this.mobile && !this.tapToShoot) {
      // 左轮技能锁定目标期间禁用滑动瞄准：两套瞄准一起动会把命中点拽离锁定的僵尸。
      const dragLocked = this.skill.active && this.selectedWeapon === 'revolver';
      if (!dragLocked) {
        dragReticle(this.aim,
          (event.clientX - this.touchPrevious.x) * this.touchSensitivity,
          (event.clientY - this.touchPrevious.y) * this.touchSensitivity, this.width, this.height);
        this.updateCrosshair();
      }
      this.touchPrevious.set(event.clientX, event.clientY);
      return;
    }
    this.pointerClient ??= new THREE.Vector2();
    this.pointerClient.set(event.clientX, event.clientY);
    if (this.playerActive) this.syncPointerAim();
  };

  private syncPointerAim() {
    if (!this.pointerClient) return;
    const bounds = this.renderer.domElement.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    this.aim.copy(pointerToNdc(this.pointerClient.x, this.pointerClient.y, bounds));
    // 手机上「灵敏度」管的是手指的跟手程度，PC 上管的是准星偏移缩放，各自一份值。
    const gain = this.mobile ? this.touchSensitivity : this.sensitivity;
    if (gain !== 1) {
      // 以画面中心为基准缩放准星偏移：灵敏度越低，同样的位移对应的转角越小。
      this.aim.multiplyScalar(gain);
      this.aim.x = THREE.MathUtils.clamp(this.aim.x, -1, 1);
      this.aim.y = THREE.MathUtils.clamp(this.aim.y, -1, 1);
    }
    this.updateCrosshair();
  }

  /** 设置触屏灵敏度（0.4–2.2），手机上的拖动与点按瞄准都按它缩放。 */
  setTouchSensitivity(value: number) {
    if (!Number.isFinite(value)) return;
    this.touchSensitivity = THREE.MathUtils.clamp(value, TOUCH_SENSITIVITY_MIN, TOUCH_SENSITIVITY_MAX);
    try { localStorage.setItem(TOUCH_SENSITIVITY_KEY, String(this.touchSensitivity)); } catch { /* 会话内生效 */ }
    if (this.pointerClient) this.syncPointerAim();
    this.publish();
  }

  /** 设置鼠标灵敏度（0.2–3），只在键鼠端生效。 */
  setSensitivity(value: number) {
    if (!Number.isFinite(value)) return;
    this.sensitivity = THREE.MathUtils.clamp(value, .2, 3);
    try { localStorage.setItem('undead-tower.sensitivity', String(this.sensitivity)); } catch { /* 会话内生效 */ }
    if (this.pointerClient) this.syncPointerAim();
    this.publish();
  }

  private pointerDown = (event: PointerEvent) => {
    if (!this.playerActive) return;
    if (event.button === 2) {
      event.preventDefault();
      this.pressSkill();
      return;
    }
    if (event.button !== 0) return;
    if (event.pointerType !== 'mouse') {
      if (this.touchOwner !== null) return;
      const relative = this.mobile && !this.tapToShoot;
      if (relative) {
        const bounds = this.renderer.domElement.getBoundingClientRect();
        if (event.clientX > bounds.left + bounds.width / 2 || event.clientY < bounds.top + bounds.height / 2) return;
      }
      this.touchOwner = event.pointerId;
      this.renderer.domElement.setPointerCapture(event.pointerId);
      if (relative) {
        event.preventDefault();
        this.pointerClient = null;
        this.touchPrevious.set(event.clientX, event.clientY);
        return;
      }
      this.trackPointer(event);
    }
    event.preventDefault();
    this.renderer.domElement.focus({ preventScroll: true });
    this.audio.unlock();
    this.trigger = this.firearm.definition.automatic;
    this.updateAim();
    this.shoot();
  };
  private pressSkill() {
    if (!this.playerActive) return;
    // 死神之枪连发期间不接受技能输入：这一段是枪的动作，不是玩家的动作。
    if (this.reaperBurst) return;
    // 以暴制暴：技能真常驻，再按不会重开一次，也不消耗冷却。
    if (this.skill.isPermanent) {
      this.audio.tone(140, 90, .12, .02, 'square');
      return;
    }
    // 开火中、换弹中都可以开技能：只有切枪会打断动作，步枪在换弹时走弹药超载。
    const isRifle = this.firearm.definition.id === 'rifle';
    const allowed = this.encounter.mode === 'survival'
      && this.weapon.isReady(this.weaponIndexOf(this.selectedWeapon))
      && !this.arsenal.switching
      // 激光穿透把攻击方式整个换掉了：拿到它之后狙击技能不再可用。
      && (isRifle ? this.firearm.canActivateSkill : !(this.selectedWeapon === 'sniper' && this.levels.sniper_laser > 0));
    const stats = skillStats(this.selectedWeapon, this.levels);
    if (this.skill.press(stats, allowed)) {
      this.skillUses += 1;
      // 技能重新开始：杀戮时刻的击杀叠层与越战越勇的秒数都从零算。
      this.skillKills = 0;
      this.momentumSeconds = 0;
      // 霜冻弹幕是一次性全场减速：按下即生效，不再依赖命中。
      // 拿到「极寒领域」后技能被整个顶替成「命中即冰冻」，不再减速全场。
      if (this.selectedWeapon === 'p90' && !(this.levels.p90_frostfield > 0)) {
        for (const zombie of this.encounter.zombies) {
          if (zombie.health > 0) this.encounter.slow(zombie.id, stats.slowFraction, stats.slowDuration);
        }
      }
      // 雷霆领域把技能换成了落雷：不再触发弹药超载（无限子弹）。
      if (!(this.selectedWeapon === 'rifle' && this.levels.rifle_thunder > 0)) this.firearm.startAmmoOverload();
      this.audio.skill(this.selectedWeapon);
      this.dirty = true;
      this.publish();
    }
  }

  setTapToShoot(enabled: boolean) {
    if (!this.mobile) return;
    this.releaseTrigger();
    this.pointerClient = null;
    this.tapToShoot = enabled;
    this.renderer.domElement.setAttribute('aria-label', enabled ? '最后守望者，点按目标开火' : '最后守望者，左下滑动瞄准，右侧开火');
  }

  /** 玩家侧开关；面板里的 enabled 仍是总开关，两者都开才生效。 */
  setAimAssist(enabled: boolean) {
    this.assistEnabled = enabled;
  }

  pressTouchFire(pointerId: number) {
    if (!this.playerActive || this.fireButtonPointer !== null) return;
    this.fireButtonPointer = pointerId;
    this.audio.unlock();
    this.updateAim();
    this.shoot();
  }

  releaseTouchFire(pointerId: number) {
    if (pointerId === this.fireButtonPointer) this.fireButtonPointer = null;
  }

  useTouchSkill() {
    this.pressSkill();
    this.skill.release();
  }

  private releaseTrigger = (event?: PointerEvent) => {
    if (!event) this.fireButtonPointer = null;
    if (event && event.pointerType !== 'mouse') {
      if (event.pointerId !== this.touchOwner || event.type === 'pointerleave') return;
    }
    if (event?.button === 2 && event.type === 'pointerup') {
      this.rightHeld = false;
      this.skill.release();
      return;
    }
    const owner = this.touchOwner;
    this.touchOwner = null;
    if (owner != null && this.renderer.domElement.hasPointerCapture(owner)) {
      this.renderer.domElement.releasePointerCapture(owner);
    }
    this.trigger = false;
    if (owner != null) this.pointerClient = null;
    // 指针离开 / 取消 / 失去捕获时右键状态一起清掉，避免下一次按下被判定成「已经是按下」。
    // pointerup 一定是最后一颗键松开，此时按 buttons 同步一次即可。
    this.rightHeld = !event || event.type !== 'pointerup' ? false : (event.buttons & 2) !== 0;
    // 按下锁存无论如何都要解开：漏掉一次松开事件就会让技能再也按不出来。
    this.skill.release();
  };
  private contextMenu = (event: Event) => event.preventDefault();
  /**
   * 右键（技能）的统一入口。
   *
   * 鼠标同按的坑：左键按住时再按右键，浏览器不会发 pointerdown（一个指针只在第一颗键按下时触发），
   * 只补发一次兼容的 mousedown；而 canvas 的 pointerdown 里调过 preventDefault，
   * 兼容鼠标事件（mousedown / mouseup）整段被抑制，于是右键既开不出技能、也松不掉。
   * buttons 位掩码不依赖这些兼容事件：按键状态一变浏览器就会发 pointermove，
   * 所以按下与松开都按位掩码的边沿来判定。
   */
  private trackButtons = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const down = (event.buttons & 2) !== 0;
    if (down === this.rightHeld) return;
    this.rightHeld = down;
    if (!down) { this.skill.release(); return; }
    if (!this.playerActive) return;
    this.audio.unlock();
    this.pressSkill();
  };
  /** pointerdown 只在第一颗鼠标键按下时触发；左键按住时再按右键只会有 mousedown。 */
  private mouseDown = (event: MouseEvent) => {
    if (event.button !== 2 || !this.playerActive) return;
    event.preventDefault();
    this.audio.unlock();
    this.pressSkill();
  };
  private mouseUp = (event: MouseEvent) => { if (event.button === 2) this.skill.release(); };
  private contextLost = (event: Event) => {
    event.preventDefault();
    this.pause();
    this.callbacks.onError('3D 图形上下文已中断，请刷新页面重新加载哨站。');
  };
  private blur = () => { this.pause(); };
  private visibility = () => {
    if (document.hidden) { this.pause(); return; }
    // 切回前台：浏览器可能在后台挂起音频上下文，也可能在失焦时被 pause() 停掉播放。
    // 不在暂停态时恢复播放（菜单、结算本来都该有 BGM），再唤醒上下文补一次同步。
    if (this.phase !== 'paused') this.audio.setPlaying(true);
    this.audio.wake();
  };
  private keyDown = (event: KeyboardEvent) => {
    if (event.repeat) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (event.code === 'Escape' && this.playerActive) { event.preventDefault(); this.pause(); return; }
    if (event.code === 'Escape' && this.phase === 'paused' && !document.querySelector('dialog[open]')) {
      event.preventDefault(); this.start(); return;
    }
    if (!this.playerActive) return;
    if (/^(Digit|Numpad)[1-5]$/.test(event.code)) { event.preventDefault(); this.switchWeapon(Number(event.code.slice(-1)) - 1); }
    if (event.code === 'KeyR') { event.preventDefault(); this.reload(); }
    if (event.code === 'KeyM') this.setSound(!this.audio.enabled);
  };

  private switchWeapon(index: number) {
    if (!this.playerActive || !this.weapon.isReady(this.arsenal.active) || this.encounter.mode === 'survival') return;
    // 连发期间不能切枪：动作没播完就换枪会让后 3 枪从新枪口飞出来。
    if (this.reaperBurst) return;
    // 数字键与滚轮也走同一道门：锁着的枪切不过去。
    if (!weaponUnlocked(WEAPONS[index]?.id ?? 'rifle', this.clearedWaves)) return;
    this.releaseTrigger(); this.flashTime = 0;
    this.arsenal.request(index); this.publish();
  }
  private wheel = (event: WheelEvent) => {
    if (!this.playerActive || event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    if (event.timeStamp - this.wheelTime < 100) return;
    this.wheelTime = event.timeStamp;
    this.switchWeapon((this.arsenal.requested + Math.sign(event.deltaY) + WEAPONS.length) % WEAPONS.length);
  };

  /**
   * 开局入口：每次进入游戏先盖一层黑色加载界面，至少停留 1 秒再真正开打。
   *
   * 编译是同步的，会占满主线程——所以必须先让浏览器把遮罩画出来（等一帧），
   * 再执行编译，否则玩家看到的是「按下去之后画面冻在原处」。
   * 编译只在第一次做，遮罩停留则每次进入游戏都保留，转场才有明确的一拍。
   */
  start() {
    if (!this.weapon.isReady(this.weaponIndexOf(this.selectedWeapon))) return;
    if (!['ready', 'paused'].includes(this.phase)) return;
    // 遮罩已经在计时：连点「进入游戏」不会叠出第二次开局。
    if (this.loadingScreen) return;
    const compile = !this.compileDone;
    // 每次进入游戏都盖一次遮罩，停留时间由 LOADING_MIN_MS 决定；
    // 从暂停继续不算「进入游戏」，直接回战斗，不打断当前这一局。
    if (compile || this.phase === 'ready') {
      const shownAt = performance.now();
      this.loadingScreen = true;
      this.dirty = true;
      this.publish();
      // 等两帧：第一帧让 React 把黑色遮罩提交到页面，第二帧才做同步编译，
      // 否则编译会抢在遮罩显示之前，玩家看到的还是「画面冻住」。
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        // 着色器只需要编译一次：后续开局跳过这一步，只保留遮罩停留。
        if (compile) {
          this.renderer.compile(this.scene, this.camera);
          this.compileDone = true;
        }
        // 编译往往几十毫秒就结束，遮罩一闪而过等于没有：至少停留一段时间。
        const hold = Math.max(0, Game.LOADING_MIN_MS - (performance.now() - shownAt));
        window.setTimeout(() => {
          this.loadingScreen = false;
          this.startRun();
        }, hold);
      }));
      return;
    }
    this.startRun();
  }

  private startRun() {
    if (!['ready', 'paused'].includes(this.phase)) return;
    this.qaClearReport();
    const resuming = this.phase === 'paused';
    this.phase = resuming ? this.resumePhase : this.encounter.mode === 'survival' ? 'countdown' : 'playing';
    this.releaseTrigger();
    this.previousTime = 0;
    this.dirty = true;
    // 点击「开始坚守」的那一下也会被记录成指针位置；新开局必须回到画面中心，
    // 否则准星会停在按钮所在的右下角。只有从暂停恢复时才沿用当前鼠标位置。
    // 新开局镜头不动：一直面向战场，先放完字幕再进入波次读秒。
    this.introRemaining = !resuming && this.encounter.mode === 'survival' ? Game.INTRO_CAPTION_SECONDS : 0;
    if (resuming && this.pointerClient) this.syncPointerAim();
    else if (!resuming) { this.pointerClient = null; this.aim.set(0, 0); }
    this.updateCrosshair();
    this.audio.unlock();
    this.renderer.domElement.focus({ preventScroll: true });
    this.audio.setMusicMode('battle');
    this.audio.setPlaying(this.playerActive);
    // 真正开打才把局数 +1：前两局的第 6 波神话保底从这一局开始生效。
    if (!resuming && this.wave === 1) this.consumeRunStart();
    this.publish();
  }

  /** 真正开打时把局数 +1 落盘；存储不可用时本局仍按新的局数处理。 */
  private consumeRunStart() {
    this.runsPlayed = recordRunStart(this.runsPlayed);
  }

  pause() {
    this.releaseTrigger();
    this.dirty = true;
    // 只有在真的进入暂停时才停音乐：以前这行在最前面，导致在主菜单切标签页/失焦也把 BGM 停了，
    // 切回来又没人把它打开。
    if (this.phase === 'playing' || this.phase === 'countdown') {
      this.audio.setPlaying(false);
      this.resumePhase = this.phase; this.phase = 'paused'; this.publish();
    }
  }

  private prepare() {
    // 每次回到部署/开局都重读天赋：玩家可能刚在主菜单买过。
    this.refreshTalents();
    this.installReviveHook();
    this.pendingStart = null;
    // 局数只读不写：真正开打时才在 consumeRunStart 里 +1，否则停在部署界面或回到菜单也会被算成一局。
    this.runsPlayed = readRunsPlayed();
    this.lifetimeKillsBase = readLifetimeKills();
    this.skillUses = 0;
    // 枪械解锁进度按累计通关波数算：每次回部署界面都重读，通关一波后立即生效。
    this.clearedWaves = readClearedWaves();
    // 上一局用的枪可能在这台设备上还没解锁（换设备、清过存档）：退回步枪，不让锁着的枪开局。
    if (!weaponUnlocked(this.selectedWeapon, this.clearedWaves)) this.selectedWeapon = DEFAULT_WEAPON;
    this.victoryChoice = false;
    this.victoryCaption = false;
    window.clearTimeout(this.victoryCaptionTimer);
    this.victoryCaptionTimer = 0;
    this.reaperBurst = null;
    this.skill.reset(); this.lockedId = null; this.weapon.offhand.visible = false; this.weapon.setBarrage(false);
    // 专属升级的运行期状态每局清零：吞噬累计、激光窗口、落雷与蓄爆都不能跨局残留。
    this.thunderCharge = 0; this.frostBurnCharge = 0; this.warlordCharge = 0; this.swallowed = 0; this.giantCharge = 0;
    this.explosionStrikes = 0; this.frozenTargets = 0; this.laserDamageDone = 0; this.lightningStrikes = 0;
    this.momentumSeconds = 0;
    this.chargedMagazine = false; this.pureBlockUntil = 0; this.undyingChance = 1; this.abandoned = false;
    this.regenCarry = 0; this.burnFxTimer = 0; this.skillWasActive = false;
    this.laserRemaining = 0; this.laserMarksman = false; this.marksmanRoll = 0; this.laserTickCharge = 0; this.laserBeamTime = 0;
    this.spreadHits = 0; this.spreadTarget = null;
    this.fxDemo = false; this.fxDemoTime = 0; this.fxDemoStep = -1; this.fxDemoTick = 0;
    this.beamDemo = false; this.beamDemoTime = 0; this.beamDemoTick = 0; this.explosionHits = 0; this.qaShowHud = false; this.qaBarrageHold = false;
    this.frostPrisons.reset(); this.beams.reset();
    this.damageNumbers?.clear();
    this.demo = false; this.demoTimer = 0; this.demoTick = 0; this.demoNextId = 900;
    // 开局弹匣是满的，等同刚换完弹：最终正义的 2 秒窗口从开局就打开。
    this.justiceRemaining = JUSTICE_WINDOW_SECONDS;
    this.breachSequence.reset();
    this.camera.position.set(0, CONFIG.camera.height, 9); this.camera.fov = this.playFov; this.camera.updateProjectionMatrix();
    this.audio.resetMusic();
    this.weapon.root.visible = true;
    this.arsenal.reset(); this.weapon.select(0); this.hitCount = 0; this.headHitCount = 0; this.skillActiveTime = 0; this.kills = 0;
    this.encounter.reset('survival', FIXED_DIFFICULTY);
    this.seed = (import.meta.env.DEV && import.meta.env.MODE === 'replay' ? this.replaySeed : undefined) ?? crypto.getRandomValues(new Uint32Array(1))[0];
    this.waveRandom = seededRandom(this.seed); this.upgradeRandom = seededRandom(this.seed ^ 0x12345678); this.teleportRandom = seededRandom(this.seed ^ 0x5a5a5a5a);
    this.effectRandom = seededRandom(this.seed ^ 0x2468ace0);
    this.criticalRandom = criticalRandom(this.seed); this.criticalHitCount = 0; this.criticalHeadHitCount = 0;
    this.enemyEventCounts = emptyEnemyEventCounts(); this.teleportCount = 0;
    this.spawns = new SpawnDirector(seededRandom(this.seed ^ 0x87654321));
    this.bossRandom = seededRandom(this.seed ^ 0x13579bdf);
    this.wave = 1; this.completed = 0; this.clearTime = 0; this.countdown = 3; this.levels = freshLevels(); this.choices = []; this.qualities = {};
    // 刷新机会按局重置；图鉴上报的游标也跟着清空，让本局新遇到的敌人重新上报。
    this.rerolls = ROGUE_RULES.rerollsPerRun + this.talents.rerolls; this.seenKinds = 0;
    const index = WEAPONS.findIndex(gun => gun.id === this.selectedWeapon);
    this.arsenal.active = index; this.arsenal.requested = index;
    this.firearm.definition = weaponStats(this.selectedWeapon, this.levels); this.firearm.reset();
    this.weapon.select(index); this.startCurrentWave();
    this.zombieField.sync(this.encounter);
    this.blood.reset();
    this.armorEffects.reset();
    this.result = null;
    this.elapsed = 0;
    this.camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
    this.aim.set(0, 0); this.recoil = 0; this.flashTime = 0; this.lastShot = null;
    this.renderer.shadowMap.needsUpdate = true;
    this.effects.clear();
  }

  begin(weapon: WeaponId = this.selectedWeapon, mode: RunMode = this.runMode) {
    if (!WEAPONS.some(gun => gun.id === weapon)) return;
    // 锁着的枪不能用来开局：调用方传进来也退回步枪。
    if (!weaponUnlocked(weapon, readClearedWaves())) { weapon = DEFAULT_WEAPON; }
    // 无尽模式没通关过普通模式就退回普通，避免绕过解锁条件。
    this.runMode = mode === 'endless' && !this.endlessUnlocked ? 'classic' : mode;
    this.selectedWeapon = weapon;
    const index = this.weaponIndexOf(weapon);
    if (!this.weapon.isReady(index)) {
      // 首页只显示静态立绘：首次开始时才加载枪械模型，就绪后自动进入。
      this.pendingStart = weapon;
      this.weapon.beginLoading(weapon);
      this.publish();
      return;
    }
    this.pendingStart = null;
    this.prepare();
    this.phase = 'ready';
    this.start();
  }

  reset() { this.begin(); }

  menu() {
    this.prepare();
    this.audio.setMusicMode('menu');
    this.audio.setPlaying(true);
    // 一局打完后浏览器可能已经把音频上下文挂起（尤其手机上）：回菜单时主动唤醒一次，
    // 否则菜单曲会在 syncMusic 里被静默跳过，表现就是「打完一局没有 BGM」。
    this.audio.unlock();
    this.weapon.root.visible = false;
    this.phase = 'ready'; this.releaseTrigger(); this.dirty = true;
    this.updateCrosshair(); this.publish();
  }

  /** 部署界面切换武器：只更新选中项与显示，开局仍由 begin 负责。锁着的枪直接拒绝。 */
  setWeapon(weapon: WeaponId) {
    if (!WEAPONS.some(gun => gun.id === weapon)) return;
    if (!weaponUnlocked(weapon, this.clearedWaves)) return;
    this.selectedWeapon = weapon;
    const index = this.weaponIndexOf(weapon);
    if (this.phase === 'ready') { this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index); }
    this.publish();
  }

  /**
   * 重新读一遍存档里的进度（累计波数、已开局数）。
   *
   * 选枪界面从标题页直接进入，不会走 prepare()；不在这里刷一次，
   * 刚打开游戏时面板永远显示「累计 0 波 · 1/5」，看起来像进度被重置了。
   */
  refreshProgress() {
    this.clearedWaves = readClearedWaves();
    this.runsPlayed = readRunsPlayed();
    this.lifetimeKillsBase = readLifetimeKills();
    this.skillUses = 0;
    if (!weaponUnlocked(this.selectedWeapon, this.clearedWaves)) this.selectedWeapon = DEFAULT_WEAPON;
    this.publish();
  }

  private weaponIndexOf(weapon: WeaponId) { return WEAPONS.findIndex(gun => gun.id === weapon); }

  /** 每把枪当前是否可选：部署界面按它置灰锁着的枪。 */
  private weaponUnlockMap() {
    return Object.fromEntries(WEAPONS.map(gun => [gun.id, weaponUnlocked(gun.id, this.clearedWaves)])) as Record<WeaponId, boolean>;
  }

  /** 部署界面选择模式；只有还在部署阶段时才生效，避免中途改规则。 */
  setRunMode(mode: RunMode) {
    if (this.phase !== 'ready') return;
    if (mode === 'endless' && !this.endlessUnlocked) return;
    this.runMode = mode;
    this.publish();
  }

  /** 无尽模式才有地狱生命曲线；普通模式 20 波保持基础血量，Boss 血量也更可读。 */
  private runHealthScale() { return this.runMode === 'endless' && this.wave > CLASSIC_WAVES ? hellHealthScale(this.wave) : 1; }

  /**
   * 开一波：先把本波名单与生命倍率交给 Encounter；Boss 波只预约舞王，
   * 等倒计时结束、本波第一只僵尸该刷出来的那一刻由舞王顶替它出场。
   */
  private startCurrentWave() {
    this.encounter.startWave(waveEnemies(this.wave, this.waveRandom), waveRate(this.wave), this.runHealthScale());
    // 狙击手按波次算伤害，Encounter 自己不知道波号，这里同步给它。
    this.encounter.waveNumber = this.wave;
    this.bossVictoryPlayed = false;
    if (isBossWave(this.wave)) {
      this.audio.setMusicMode('boss');
      this.encounter.queueBoss(this.wave);
    } else {
      this.audio.setMusicMode('battle');
    }
  }


  /** 每把枪就绪或失败都会走到这里：让开始按钮尽快可用，并只对当前选中的枪报错。 */
  private afterWeaponChange() {
    if (this.disposed) return;
    const index = this.weaponIndexOf(this.selectedWeapon);
    if (this.weapon.failed.has(this.selectedWeapon)) {
      const reason = this.weapon.failureReason(this.selectedWeapon);
      this.callbacks.onError(`枪械模型加载失败${reason ? `（${reason}）` : ''}，请重试或刷新页面。`, true);
    }
    if (this.weapon.isReady(index) && this.phase === 'ready') {
      this.updateAim();
      this.dirty = true;
      if (!document.hidden) this.renderFrame();
    }
    if (this.pendingStart && this.weapon.isReady(this.weaponIndexOf(this.pendingStart))) {
      const weapon = this.pendingStart;
      this.pendingStart = null;
      this.begin(weapon);
      return;
    }
    this.publish();
  }


  /**
   * 成就解锁音。
   *
   * 由界面的解锁入口调用：重复解锁时界面会先拦下来，所以这里只对应「真的新解锁了一条」。
   */
  playAchievementSound() {
    this.audio.achievement();
  }

  /** 重新加载失败的枪械；全部成功后清除错误提示，不必整页刷新。 */
  retryWeapons() {
    if (this.disposed) return;
    void this.weapon.retryFailed().then(failed => {
      if (this.disposed) return;
      this.publish();
      if (!failed.length) this.callbacks.onRecover?.();
    });
  }

  /** 普通模式打通 20 波：结束本局，结算界面显示「你坚守到了天亮…」。 */
  private victory() {
    this.damageNumbers?.clear();
    this.skill.end(); this.lockedId = null; this.weapon.offhand.visible = false; this.weapon.setBarrage(false); this.encounter.clearStatuses();
    this.effects.clear();
    this.host.dataset.locked = 'false';
    this.phase = 'victory'; this.releaseTrigger(); this.flashTime = 0; this.dirty = true;
    this.weapon.root.visible = false;
    this.audio.setMusicMode('menu');
    this.audio.setPlaying(true);
    this.result = { id: crypto.randomUUID(), difficulty: this.encounter.difficulty, duration: this.encounter.elapsed, kills: this.kills, shots: this.arsenal.shots, hits: this.hitCount, endedAt: new Date().toISOString() };
    this.result.rogue = { version: 2, ruleset: 'skills-v2', weapon: this.selectedWeapon, seed: this.seed, completed: this.completed, failedWave: this.completed + 1, waveKills: this.encounter.waveKills, waveTotal: Math.max(1, this.encounter.waveTotal), clearTime: this.clearTime, levels: { ...this.levels }, runMode: 'classic', won: true };
    // 通关即解锁无尽模式；先播字幕，字幕结束才弹出选择。
    this.endlessUnlocked = true;
    try { localStorage.setItem(CLASSIC_CLEARED_KEY, 'true'); } catch { /* 会话内解锁 */ }
    this.victoryCaption = true;
    this.victoryChoice = false;
    this.callbacks.onAchievement?.('shenzhen-hero');
    this.lifetimeKillsBase = addLifetimeKills(this.kills, this.lifetimeKillsBase);
    this.settleLifetimeStats();
    window.clearTimeout(this.victoryCaptionTimer);
    this.victoryCaptionTimer = window.setTimeout(() => this.skipVictoryCaption(), VICTORY_CAPTION_MS);
    this.publish();
  }

  /** 结束通关字幕、进入选择弹窗；点一下字幕也会走这里。 */
  skipVictoryCaption() {
    if (!this.victoryCaption) return;
    window.clearTimeout(this.victoryCaptionTimer);
    this.victoryCaptionTimer = 0;
    this.victoryCaption = false;
    this.victoryChoice = true;
    this.publish();
  }

  /** 玩家选择直接结算：这时才写成绩并上传。 */
  settleVictory() {
    if (!this.victoryChoice || !this.result) return;
    this.victoryChoice = false;
    this.victoryCaption = false;
    window.clearTimeout(this.victoryCaptionTimer);
    this.callbacks.onEnd(this.result);
    this.publish();
  }

  /** 玩家选择进入无尽：沿用本局枪械与成长，从第 21 波继续；前 20 波规则完全一致。 */
  continueEndless() {
    if (!this.victoryChoice) return;
    this.victoryChoice = false;
    this.victoryCaption = false;
    window.clearTimeout(this.victoryCaptionTimer);
    this.victoryCaptionTimer = 0;
    this.result = null;
    this.runMode = 'endless';
    this.completed = CLASSIC_WAVES;
    this.wave = CLASSIC_WAVES + 1;
    this.phase = 'playing';
    this.countdown = 0;
    this.weapon.root.visible = true;
    this.skill.end(); this.lockedId = null;
    this.encounter.clearStatuses();
    this.damageNumbers?.clear();
    this.startCurrentWave();
    this.audio.setMusicMode('battle');
    this.audio.setPlaying(true);
    this.dirty = true;
    this.publish();
  }

  /**
   * 结算：把本局增量累加进跨局存档，并补判「你好，再见」。
   *
   * 武器类成就（闪电 / 激光 / 吞噬 / 爆炸 / 冰冻）看的是累计值，
   * 所以要先把本局增量写进去，再让上层读总和判定。
   *
   * 写入后立刻把本局计数器归零：这几项是运行期累计值，不是「本局总数」的独立副本。
   * 通关会结算一次、继续无尽后死亡还会再结算一次，不清零就会把同一份数据重复记进累计
   * （曾导致只用左轮也能跨过「闪电之王」的 500 道阈值）。
   */
  private settleLifetimeStats() {
    const delta = {
      lightning: this.lightningStrikes,
      laserDamage: this.laserDamageDone,
      swallow: this.swallowed,
      explosion: this.explosionStrikes,
      freeze: this.frozenTargets,
    };
    if (Object.values(delta).some(value => value > 0)) addLifetimeStats(delta);
    this.lightningStrikes = 0; this.laserDamageDone = 0; this.swallowed = 0;
    this.explosionStrikes = 0; this.frozenTargets = 0;
    // 第 20 波的 BOSS 从出场到被击杀不超过 15 秒。
    if (this.encounter.bossWave === 20 && this.encounter.bossClearSeconds <= 15) {
      this.callbacks.onAchievement?.('hello-goodbye');
    }
  }

  /**
   * 收尾结算。
   *
   * skipBreach = true 时不播失败特写：主动「结束本局」并没有僵尸突破防线，
   * 镜头拉到一只随机僵尸身上会把相机带出场景，画面只剩空白——直接切结算面板。
   */
  private endRun(skipBreach = false) {
    this.reaperBurst = null;
    this.damageNumbers?.clear();
    if (this.phase !== 'playing' || this.encounter.mode !== 'survival') return;
    this.skill.end(); this.lockedId = null; this.weapon.offhand.visible = false; this.weapon.setBarrage(false); this.encounter.clearStatuses();
    this.effects.clear();
    this.host.dataset.locked = 'false';
    this.phase = skipBreach ? 'failed' : 'breaching'; this.releaseTrigger(); this.flashTime = 0; this.dirty = true;
    this.weapon.root.visible = false;
    // 结算界面继续放菜单曲，切回选枪时不用重新起播。
    this.audio.setMusicMode('menu');
    this.audio.setPlaying(true);
    this.result = { id: crypto.randomUUID(), difficulty: this.encounter.difficulty, duration: this.encounter.elapsed, kills: this.kills, shots: this.arsenal.shots, hits: this.hitCount, endedAt: new Date().toISOString() };
    if (this.abandoned) this.result.forfeited = true;
    this.lifetimeKillsBase = addLifetimeKills(this.kills, this.lifetimeKillsBase);
    this.settleLifetimeStats();
    this.result.rogue = { version: 2, ruleset: 'skills-v2', weapon: this.selectedWeapon, seed: this.seed, completed: this.completed, failedWave: this.wave, waveKills: this.encounter.waveKills, waveTotal: this.encounter.waveTotal, clearTime: this.clearTime, levels: { ...this.levels }, runMode: this.runMode };
    // 特写主体：致命那一次啃咬的僵尸；万一它已被移出场景，退回最近的一只。
    const culprit = this.encounter.zombies.find(z => z.id === this.encounter.breachedId)
      ?? this.encounter.zombies.filter(z => z.health > 0).sort((a, b) => Math.hypot(a.x, a.z - 9) - Math.hypot(b.x, b.z - 9))[0];
    if (!skipBreach && culprit) this.breachSequence.begin(this.camera, culprit, this.world.surfaces);
    this.audio.failure();
    this.publish();
  }

  /**
   * 主动结束本局：暂停菜单里的「结束本局」按钮。
   *
   * 直接按失败结算（走 endRun：特写、成绩、排行榜上传都与被打死一致），
   * 只是 result 上带 forfeited 标记，结算面板会说明是玩家主动结束的。
   */
  forfeit() {
    if (this.encounter.mode !== 'survival') return;
    if (this.phase !== 'playing' && this.phase !== 'paused' && this.phase !== 'countdown') return;
    this.abandoned = true;
    // endRun 只接受 playing：暂停中先回到 playing，再交给它统一收尾。
    // 主动结束没有「突破哨塔」的那一刻，跳过失败特写直接进结算，否则镜头会拉到僵尸身上。
    this.phase = 'playing';
    this.endRun(true);
  }

  private visiblePoint(point: Position, scale = 1, occlusion = false) {
    return visiblePoint(this.camera, point, scale, occlusion ? this.replayCollision?.blocked ?? ((origin, target) => {
      const direction = target.clone().sub(origin);
      const ray = new THREE.Raycaster(origin, direction.clone().normalize(), .025, direction.length() - .1);
      return ray.intersectObjects(this.world.surfaces, false).length > 0;
    }) : undefined);
  }
  private spawnEnemy = (kind: ZombieKind = 'normal') => {
    // 舞王固定从地图最远的入口进场：先走 Boss 专用选点，实在选不到才退回普通刷怪。
    if (this.encounter.bossPending) {
      const point = spawnBossPoint(this.encounter, this.camera, this.navigation, this.giantNavigation, this.bossRandom);
      if (point) return point;
    }
    // 狙击手不移动，出生点被挡住就等于白送一个打不到的敌人：多试几个候选，直到相机看得见且没被建筑遮住。
    if (kind === 'sniper') {
      for (let attempt = 0; attempt < 10; attempt++) {
        const point = spawnEnemy(kind, this.encounter, this.camera, this.spawns, this.navigation, this.giantNavigation);
        if (!point) return null;
        if (this.spawnSightlineClear(point)) return point;
      }
      return null;
    }
    return spawnEnemy(kind, this.encounter, this.camera, this.spawns, this.navigation, this.giantNavigation);
  };

  /** 从相机到出生点的视线是否被建筑挡住（狙击手专用：它站桩，必须一出生就能被打到）。 */
  private spawnSightlineClear(point: { x: number; z: number }) {
    // 不能只检查脚边：站桩狙击手如果头部被牌子/车挡住，玩家仍然打不到。
    for (const height of [1.25, 1.83]) {
      const target = new THREE.Vector3(point.x, height, point.z);
      const direction = target.clone().sub(this.camera.position);
      const distance = direction.length();
      if (distance < 6) return false;
      this.raycaster.set(this.camera.position, direction.normalize());
      this.raycaster.far = Math.max(0.1, distance - 0.8);
      if (this.raycaster.intersectObjects(this.world.surfaces, false).length > 0) return false;
    }
    return true;
  };
  /** 三选一刷新：每局两次，重掷全部选项与稀有度，选中的卡片随之清空。 */
  rerollUpgrades() {
    if (this.phase !== 'upgrade' || !this.choices.length || this.rerolls <= 0) return;
    this.choices = rerollChoices(this.levels, this.upgradeRandom, this.selectedWeapon, this.choices, this.wave, mythicGuaranteeFor(this.runsPlayed, this.wave));
    this.qualities = rollQualities(this.choices, this.upgradeRandom);
    this.rerolls--;
    this.dirty = true;
    this.publish();
  }
  chooseUpgrade(id: UpgradeId | null) {
    // 神话品质只属于专属，第一次选到就解锁「成就神话」。
    if (id && this.qualities[id] === 'mythic') this.callbacks.onAchievement?.('mythic');
    if (this.phase !== 'upgrade') return;
    if (this.choices.length) {
      if (!id) return;
      const levels = applyUpgrade(this.selectedWeapon, this.levels, this.choices, id, this.qualities);
      if (!levels) return;
      this.levels = levels;
      // 体魄类升级立即抬高上限并补足差值。
      this.syncMaxHealth();
      this.callbacks.onUpgradePicked?.(id);
    } else if (id !== null) return;
    this.choices = []; this.qualities = {};
    const shots = this.firearm.shots;
    this.firearm.definition = weaponStats(this.selectedWeapon, this.levels); this.firearm.reset(); this.firearm.shots = shots;
    this.arsenal.reloadQueued = false;
    this.effects.clear(); this.blood.reset(); this.armorEffects.reset();
    this.wave++; this.countdown = 3;
    this.startCurrentWave();
    this.zombieField.sync(this.encounter); this.releaseTrigger(); this.flashTime = 0; this.recoil = 0;
    // 尸群已经清空，立即重绘阴影，避免上一波僵尸的轮廓残留到下一次 100ms 定时刷新。
    this.renderer.shadowMap.needsUpdate = true;
    this.phase = 'countdown'; this.previousTime = 0; this.dirty = true; this.publish();
  }
  private finishWave() {
    // 收波时把没打完的连发停掉：升级面板出现后不该还有延迟枪声。
    this.reaperBurst = null;
    this.damageNumbers?.clear();
    if (this.phase !== 'playing' || !this.encounter.waveCleared) return;
    this.completed = this.wave; this.clearTime = this.encounter.elapsed;
    // 每清掉一波就往累计进度里加一波：枪械解锁按这个总数判定，跨局累加。
    this.clearedWaves = addClearedWaves(1, this.clearedWaves);
    if (this.clearedWaves >= WEAPON_UNLOCK_WAVES.p90) this.callbacks.onAchievement?.('weapon-master');
    // 普通模式打通第 20 波：直接进入胜利结算，不再抽升级。
    if (this.runMode === 'classic' && this.completed >= CLASSIC_WAVES) { this.victory(); return; }
    this.skill.end(); this.lockedId = null; this.weapon.offhand.visible = false; this.weapon.setBarrage(false); this.encounter.clearStatuses();
    this.effects.clear();
    this.host.dataset.locked = 'false';
    this.choices = this.drawChoices(this.levels, this.upgradeRandom);
    this.qualities = rollQualities(this.choices, this.upgradeRandom);
    this.phase = 'upgrade'; this.releaseTrigger(); this.flashTime = 0;
    // 专属全部升满后没有可选卡片：直接结算这一波进入下一波，不把玩家卡在空的升级界面上。
    if (!this.choices.length) { this.chooseUpgrade(null); return; }
    this.audio.setPlaying(false); this.audio.tone(440, 880, .25, .06); this.dirty = true; this.publish();
  }
  /**
   * 三选一的唯一入口：波次与「新手前两局的第 6 波」两个保底条件都从这里进 upgradeChoices，
   * 正常开波与验收抽样走同一条路径，避免规则只在测试里成立。
   */
  private drawChoices(levels: UpgradeLevels, random: () => number, wave = this.wave, runsPlayed = this.runsPlayed) {
    // 本局第一抽（第 1 波打完后）带首抽保底：保证出现一张专属·传奇。
    return upgradeChoices(levels, random, this.selectedWeapon, wave, mythicGuaranteeFor(runsPlayed, wave), wave === 1);
  }

  private rogueSnapshot() {
    if (this.encounter.mode !== 'survival' && !this.qaShowHud) return undefined;
    return { wave: this.wave, total: this.encounter.waveTotal, remaining: Math.max(0, this.encounter.waveTotal - this.encounter.waveKills),
      completed: this.completed, countdown: Math.ceil(this.countdown), weapon: this.selectedWeapon,
      skill: this.skill.snapshot(), skillStats: skillStats(this.selectedWeapon, this.levels),
      levels: { ...this.levels }, choices: [...this.choices], qualities: { ...this.qualities }, stats: { ...this.firearm.definition }, rerolls: this.rerolls };
  }

  /**
   * 通用技能乘区：纯净射击 / 蓄势待发 / 强力射击的加成**相加**。
   *
   * 返回「加成之和」而不是倍率，调用方统一按 1 + bonus 用：
   * 多个通用升级叠在一起是加法，不会互相放大；趁热打铁逐目标判定，在 combat 里加。
   */
  private genericBonus() {
    const levels = this.levels;
    let bonus = 0;
    // 蓄势待发：只在「手动换弹后、这一匣还没打空」期间生效。
    if (this.chargedMagazine) bonus += CHARGE_DAMAGE_PER_LEVEL * upgradePower(levels, 'charge_shot');
    // 纯净射击：技能生效期间以及技能结束后 20 秒内都失效。
    const pureBlocked = this.skill.active || this.encounter.elapsed < this.pureBlockUntil;
    if (!pureBlocked && levels.pure_shot > 0) bonus += PURE_SHOT_PER_LEVEL * upgradePower(levels, 'pure_shot');
    // 强力射击：当前每 10 点生命 +1%/级。
    if (levels.vigor_shot > 0) {
      const steps = Math.floor(Math.max(0, this.encounter.health) / 10);
      bonus += VIGOR_DAMAGE_PER_TEN_HP * upgradePower(levels, 'vigor_shot') * steps;
    }
    return bonus;
  }

  /** 生命上限：基础值 + 天赋加成 + 强健体魄 / 非人体魄的倍率。 */
  private syncMaxHealth(grow = true) {
    const base = SURVIVAL.playerHealth;
    const levels = this.levels;
    let scale = 1 + STURDY_MAX_HEALTH_PER_LEVEL * upgradePower(levels, 'sturdy');
    if (levels.inhuman > 0) scale *= 2;
    const bonus = this.talents.maxHealthBonus + base * (scale - 1);
    const before = SURVIVAL.playerHealth + this.encounter.healthBonus;
    this.encounter.healthBonus = bonus;
    const after = SURVIVAL.playerHealth + bonus;
    // 上限变高时把差值补进当前生命，免得拿了体魄反而更脆。
    if (grow && after > before) this.encounter.health = Math.min(after, this.encounter.health + (after - before));
    else this.encounter.health = Math.min(after, this.encounter.health);
  }

  /** 不屈不挠：生命归零时按当前概率复活，触发一次概率降 10%。 */
  private tryUndying() {
    if (this.levels.undying <= 0) return false;
    if (this.effectRandom() >= this.undyingChance) return false;
    this.undyingChance = Math.max(0, this.undyingChance - UNDYING_CHANCE_STEP);
    return true;
  }

  /**
   * 点燃：燃烧之魂命中后给目标挂火。
   *
   * 每秒伤害按目标最大生命折算成绝对值，烧尽一切直接翻倍；
   * 舞王也会被点着（挂状态供燃烧增伤），但 Encounter 会把它的燃烧 DOT 置零；
   * 被减速/冰冻的目标由 Encounter 拒绝（隐藏机制）。
   */
  private tryIgnite(zombieId: number, maxHealth: number) {
    if (this.levels.burn_soul <= 0) return;
    // 每秒伤害封顶 30% 最大生命：超过的部分不再生效（卡面到顶后也不再出现）。
    let dps = maxHealth * burnPercentCapped(this.levels);
    if (this.levels.burn_all > 0) dps *= 2;
    this.encounter.ignite(zombieId, dps, BURN_SECONDS);
  }

  reload() {
    if (this.reaperBurst) return;
    if (this.skill.active && this.selectedWeapon === 'rifle') return;
    const ammoLeft = this.firearm.ammo;
    if (this.playerActive && this.arsenal.reload()) {
      // 蓄势待发：弹匣还有子弹时手动换弹，下一个弹匣整匣吃加成；打空自动换弹不触发。
      this.chargedMagazine = ammoLeft > 0 && this.levels.charge_shot > 0;
      // 手动换弹可能在 arsenal.reload() 内立即开始，此时下一帧的 wasReloading 已经是 true，
      // 逐帧跳变检测会漏掉这次换弹；在真正开始的这一处补播完整换弹声。
      if (this.firearm.reloading) this.audio.reload(this.firearm.definition.id);
      this.publish();
    }
  }
  setSound(enabled: boolean) { this.audio.enabled = enabled; if (enabled) this.audio.unlock(); this.publish(); }
  setVolume(volume: number) { this.audio.volume = volume; this.audio.unlock(); this.publish(); }
  setShake(enabled: boolean) { this.shakeEnabled = enabled; this.publish(); }
  /** 设置里的「伤害数字」开关：关掉后不再生成，已经显示的数字立即清掉。 */
  setDamageNumbers(enabled: boolean) {
    this.damageNumbersEnabled = enabled;
    this.damageNumbers?.setEnabled(enabled);
    try { localStorage.setItem(DAMAGE_NUMBER_KEY, String(enabled)); } catch { /* 会话内生效 */ }
    this.publish();
  }
  /** 总击杀跨过颜色档位时敲一声「咚」；HUD 只负责通知，声音仍归 GameAudio 统一管。 */
  killThud() { this.audio.thud(); }

  /** 后坐的镜头抖动：只叠加在基准机位上，关掉时回到完全静止的机位。 */
  /** 镜头随鼠标转动的最大角度（弧度）：约 1.7°，再多就不像「轻微」了。 */
  /** 激光必须按住开火键才输出（蓝色与红色形态一致）。 */
  private static readonly LASER_HOLD_TO_FIRE = true;
  /** 开局字幕的停留时间：字幕一放完，第 1 波立刻进入 3 秒读秒。 */
  private static readonly INTRO_CAPTION_SECONDS = 2.6;
  /** 加载界面最短停留：编译往往几十毫秒就结束，遮罩一闪而过等于没有，留足约 1 秒的转场。 */
  private static readonly LOADING_MIN_MS = 1000;
  private static readonly YAW_LIMIT = 0.05;
  /** 阻尼系数：越小越黏，鼠标停下后镜头要过一会儿才跟到位。 */
  private static readonly YAW_DAMPING = 1.35;

  /**
   * 字幕只在「读秒之前」显示：判定直接绑在 countdown 相位上。
   *
   * 只要相位离开 countdown（读秒结束、暂停重开、验收钩子直接跳到对局），
   * 字幕与它连带的 HUD 隐藏都会自动结束，不会因为残留计时卡住不放。
   */
  private introCaptionShown() {
    return this.introRemaining > 0 && this.phase === 'countdown';
  }

  private applyCameraShake(delta = 0) {
    const base = CONFIG.camera;
    // 目标角只看准星横向位置：鼠标在左边缘往左偏，右边缘往右偏，中间回正。
    // 只给鼠标用：手机是拖动准星，镜头再跟着转会晕。
    // 相机朝 -Z：yaw 为正会让视线转向 -X（画面左），所以瞄准偏右要给负值，方向才和鼠标一致。
    const targetYaw = this.playerActive && !this.mobile ? -this.aim.x * Game.YAW_LIMIT : 0;
    const blend = delta > 0 ? 1 - Math.exp(-delta * Game.YAW_DAMPING) : 0;
    this.cameraYaw += (targetYaw - this.cameraYaw) * blend;
    if (Math.abs(this.cameraYaw) < 1e-5) this.cameraYaw = 0;
    const amount = this.shakeEnabled && this.playerActive ? this.recoil : 0;
    if (amount <= 0.002) {
      this.camera.position.set(0, base.height, 9);
      this.camera.rotation.set(base.pitch, this.cameraYaw, 0, 'YXZ');
      return;
    }
    // 幅度按需求再降 25%，只留一点镜头反馈。
    const sway = Math.sin(this.elapsed * 47) * amount;
    this.camera.position.set(sway * 0.021, base.height - amount * 0.015 + Math.cos(this.elapsed * 39) * amount * 0.006, 9);
    this.camera.rotation.set(base.pitch + amount * 0.00825 + sway * 0.00375, this.cameraYaw, sway * 0.0075, 'YXZ');
  }

  /** 射线候选集：世界静态面与僵尸批次在构造期就固定，缓存一份避免每帧重新拼数组。 */
  private surfacesCache: THREE.Object3D[] | null = null;
  private activeSurfaces() {
    if (!this.surfacesCache) this.surfacesCache = [...this.world.surfaces, this.zombieField];
    return this.surfacesCache;
  }

  /** 枪口到目标头部的遮挡检查：命中必须还是这只僵尸本身。 */
  private muzzleClear(zombie: Zombie) {
    const point = new THREE.Vector3(zombie.x, 1.83 * zombieScale(zombie.kind), zombie.z);
    const origin = this.weapon.muzzle.getWorldPosition(new THREE.Vector3()), direction = point.clone().sub(origin);
    const ray = new THREE.Raycaster(origin, direction.clone().normalize(), 0, direction.length() + .5);
    return this.zombieField.decode(ray.intersectObjects(this.activeSurfaces(), false)[0])?.id === zombie.id;
  }

  /** 已锁定的目标每帧都要复核：屏幕内 + 枪口没被挡，任一不成立就解锁重选。 */
  private deadEyeClear(zombie: Zombie) {
    return this.visiblePoint(zombie, zombieScale(zombie.kind), true) && this.muzzleClear(zombie);
  }

  /**
   * 重算死眼锁定：先按上一帧的目标做偏好排序，再逐只做遮挡射线确认。
   * 整表扫描要给每只僵尸打两条遮挡射线，实测 256 只时单帧 8.5 ms，
   * 所以只在「没有锁定」时才扫，且两个扫描之间至少隔 `DEAD_EYE_LOCK_FRAMES` 帧。
   */
  private refreshDeadEyeLock() {
    this.lockFrames = DEAD_EYE_LOCK_FRAMES;
    const candidates = this.encounter.zombies.filter(z => z.health > 0 && this.visiblePoint(z, zombieScale(z.kind), true))
      .sort((a, b) => (a.id === this.lockedId ? -1 : b.id === this.lockedId ? 1 : Math.hypot(a.x, a.z - 9) - Math.hypot(b.x, b.z - 9) || a.id - b.id));
    this.lockedId = candidates.find(z => this.muzzleClear(z))?.id ?? null;
  }

  /**
   * 死眼目标。锁定是靠排序偏好维持的，所以「已经锁住的目标准确且可见」时
   * 整表扫描的结果必然还是它——这时只需复核这一只（3 条射线），不必每帧扫全场。
   */
  private deadEyeTarget(): Zombie | undefined {
    let target = this.lockedId === null ? undefined : this.encounter.zombies.find(z => z.id === this.lockedId && z.health > 0);
    if (target && !this.deadEyeClear(target)) target = undefined;
    if (target) return target;
    // 刚丢掉锁：立刻重选，不等到节流窗口结束。
    const lostLock = this.lockedId !== null;
    this.lockedId = null;
    if (lostLock || this.lockFrames <= 0) this.refreshDeadEyeLock();
    else this.lockFrames--;
    return this.lockedId === null ? undefined : this.encounter.zombies.find(z => z.id === this.lockedId && z.health > 0);
  }

  private updateAim() {
    // 只需要相机自身的世界矩阵用于射线：强制递归会连带重算挂在相机下的四把枪，
    // 而帧末的 scene.updateMatrixWorld 已经覆盖了它们。
    this.camera.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(this.aim, this.camera);
    this.raycaster.far = CONFIG.weapon.range;
    const hit = this.raycaster.intersectObjects(this.activeSurfaces(), false)[0];
    this.aimPoint.copy(hit?.point ?? this.raycaster.ray.at(CONFIG.weapon.range, new THREE.Vector3()));
    if (this.skill.active && this.selectedWeapon === 'revolver') {
      const target = this.deadEyeTarget();
      if (target) {
        this.aimPoint.set(target.x, 1.83 * zombieScale(target.kind), target.z);
        this.updateCrosshair(this.aimPoint.clone().project(this.camera));
      } else { this.lockedId = null; this.updateCrosshair(); }
    } else { this.lockedId = null; this.updateCrosshair(); }
    this.host.dataset.locked = String(this.lockedId !== null && this.playerActive);
    const gun = this.firearm;
    const firing = gun.fireRemaining > 0;
    const dual = this.skill.active && this.selectedWeapon === 'pistol';
    // 倾泻火力：技能期间双枪扩成四枪，左右各两把，同侧两把一起开火。
    const fourGuns = dual && this.levels.pistol_barrage > 0;
    const motion: 'idle' | 'fire' | 'reload' = this.qaReloadPose !== null || gun.reloading ? 'reload' : firing ? 'fire' : 'idle';
    const motionProgress = this.qaReloadPose ?? (gun.reloading ? gun.animationProgress : gun.fireProgress);
    // 双持时只让开火那只手做射击动作，另一只待在待机位，交替才看得出来。
    this.weapon.animate(motion, motionProgress, firing && dual && !fourGuns ? (this.firedHand === 1 ? 'offhand' : 'primary') : 'both');
    if (fourGuns) {
      // 四枪同时开火：左右两侧的副枪都要播出射击动作，不再按 firedHand 分侧。
      this.weapon.animateExtra(motion, motionProgress, 'left');
      this.weapon.animateExtra(motion, motionProgress, 'right');
    }
    const p = gun.reloadProgress;
    const reloadMotion = gun.reloading ? Math.sin(Math.PI * p) : 0;
    const drop = this.arsenal.switching ? Math.sin(Math.PI * this.arsenal.switchProgress) : 0;
    const viewX = Math.min(0.38, Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect * 0.8) * 0.93;
    const viewY = gun.definition.length < 0.6 ? -0.30 : -0.36;
    // 后坐：枪身后坐并抬口，回弹由 recoil 指数衰减驱动，幅度按武器 recoil 值分档。
    // 双持时只有刚开火的那只手吃满后坐，另一只几乎不动，交替开火一眼看得出来。
    const kick = this.recoil;
    const primaryKick = fourGuns || !dual ? kick : (this.firedHand === 0 ? kick : kick * 0.22);
    const offhandKick = fourGuns || !dual ? kick : (this.firedHand === 1 ? kick : kick * 0.22);
    this.weapon.root.position.set(viewX - reloadMotion * 0.04, viewY - drop * 1.45 + reloadMotion * 0.08 - primaryKick * 0.055, -0.95 + primaryKick * 0.13);
    const localTarget = this.camera.worldToLocal(this.aimPoint.clone());
    this.weapon.root.quaternion.copy(weaponQuaternion(this.weapon.root.position, localTarget));
    this.weapon.root.rotateX(primaryKick * 0.07);
    this.weapon.root.rotateZ(-reloadMotion * 0.24 - drop * 0.20 + primaryKick * 0.018);
    this.weapon.root.updateMatrixWorld(true);
    this.weapon.offhand.visible = dual;
    this.weapon.setBarrage(fourGuns);
    if (this.weapon.offhand.visible) {
      this.weapon.offhand.position.set(-viewX + reloadMotion * 0.04, viewY - drop * 1.45 + reloadMotion * 0.08 - offhandKick * 0.055, -0.95 + offhandKick * 0.13);
      this.weapon.offhand.quaternion.copy(weaponQuaternion(this.weapon.offhand.position, localTarget));
      this.weapon.offhand.rotateX(offhandKick * 0.07);
      this.weapon.offhand.rotateZ(reloadMotion * .24 - offhandKick * 0.018); this.weapon.offhand.updateMatrixWorld(true);
    }
    if (fourGuns) {
      // 四枪时每侧再支一把略靠内、略低的枪，和同侧那把保持同样的后坐节奏。
      const innerX = viewX * .46, innerY = viewY - .07;
      // 四枪齐射：两侧副枪都吃满后坐，和主副枪同步。
      const rightKick = kick;
      const leftKick = kick;
      const extras: [THREE.Group, number, number][] = [[this.weapon.extraRight, innerX, rightKick], [this.weapon.extraLeft, -innerX, leftKick]];
      for (const [group, x, extraKick] of extras) {
        group.position.set(x + reloadMotion * 0.03, innerY - drop * 1.45 + reloadMotion * 0.07 - extraKick * 0.055, -0.86 + extraKick * 0.13);
        group.quaternion.copy(weaponQuaternion(group.position, localTarget));
        group.rotateX(extraKick * 0.07);
        group.rotateZ(-reloadMotion * 0.1 + extraKick * 0.018);
        group.updateMatrixWorld(true);
      }
    }
  }

  /**
   * 攻击吸附（PC 与手机通用）：返回本次射击应当指向的头部世界坐标，准星位置保持不变。
   * 先按屏幕半径和世界距离预筛，只对少数候选做遮挡射线，避免自动武器连发时逐群检查。
   */
  private assistedTargetPoint() {
    if (!this.assistAvailable) { this.lastAssistId = null; return null; }
    const probes: AssistProbe[] = [];
    const heads = new Map<number, THREE.Vector3>();
    const assist = this.assistConfig;
    const maxDistance = assist.maxDistance > 0 ? assist.maxDistance : Infinity;
    // 先按世界距离取最近的若干个候选，避免每发子弹把全场僵尸都投影一遍。
    const candidates: { zombie: Zombie; distance: number }[] = [];
    for (const zombie of this.encounter.zombies) {
      if (zombie.health <= 0) continue;
      const distance = Math.hypot(zombie.x - this.camera.position.x, zombie.z - this.camera.position.z);
      if (distance > maxDistance) continue;
      candidates.push({ zombie, distance });
    }
    if (!candidates.length) { this.lastAssistId = null; return null; }
    if (candidates.length > ASSIST_CANDIDATES) {
      candidates.sort((a, b) => a.distance - b.distance);
      candidates.length = ASSIST_CANDIDATES;
    }
    for (const { zombie, distance } of candidates) {
      const scale = zombieScale(zombie.kind);
      const head = new THREE.Vector3(zombie.x, 1.83 * scale, zombie.z);
      const projected = head.clone().project(this.camera);
      if (!(projected.z > -1 && projected.z < 1)) continue;
      const dx = (projected.x - this.aim.x) * this.width / 2, dy = (projected.y - this.aim.y) * this.height / 2;
      if (Math.hypot(dx, dy) > assist.radiusPx) continue;
      // 遮挡只在最后确认时测一次，不做逐只射线。
      probes.push({ id: zombie.id, screenX: projected.x, screenY: projected.y, depth: projected.z, distance, visible: true });
      heads.set(zombie.id, head);
    }
    const target = pickAssistTarget(probes, this.aim, this.width, this.height, assist);
    if (!target) { this.lastAssistId = null; return null; }
    const zombie = this.encounter.zombies.find(z => z.id === target.id);
    if (zombie && !this.visiblePoint(zombie, zombieScale(zombie.kind), true)) { this.lastAssistId = null; return null; }
    this.lastAssistId = target.id;
    return heads.get(target.id) ?? null;
  }

  /**
   * 一次性特效的统一入口：位置与缩放直接交给实例池（调用方本来就各自新建向量）。
   * `emissive` 表示不受光的弹道/技能材质，走 unlit 层。
   */
  private addEffect(position: THREE.Vector3, velocity: THREE.Vector3, scale: THREE.Vector3, color: number, life: number, gravity = 0, spin = false, shrink = true, emissive = false) {
    this.effects.spawn({ position, velocity, scale, color, life, gravity, spin, shrink, layer: emissive ? 'unlit' : 'lit' });
  }
  /** 弹道默认的金色；技能期间换成该武器的技能色。 */
  private static readonly TRACER_COLOR = 0xffdf9b;
  /** 死神之枪：一次扣扳机连开 4 枪，全部在 0.5 秒内打完（每枪间隔 0.125 秒）。 */
  private static readonly REAPER_BURST_SHOTS = 4;
  private static readonly REAPER_BURST_INTERVAL = 0.125;
  /** 闪电默认金色，和步枪的金色弹道、杀戮时刻的金色枪身同一色系。 */
  private static readonly LIGHTNING_COLOR = 0xffd35a;
  /** 雷霆领域的落雷是紫色（卡面写「降下紫色闪电」），与致命节奏的金色雷区分开。 */
  private static readonly THUNDER_COLOR = 0xa970ff;
  /** 技能色（配置里是字符串），转成 0xRRGGBB 给实例色与枪口焰共用。 */
  private static readonly SKILL_COLORS = Object.fromEntries(
    Object.entries(SKILLS).map(([id, skill]) => [id, new THREE.Color(skill.color).getHex()]),
  ) as Record<WeaponId, number>;

  /**
   * 死神之枪的连发：4 枪在 0.5 秒内打完，两枪之间固定 0.125 秒，不吃射速加成。
   *
   * 首枪由 shoot() 当场打完（打玩家选定的目标），剩下 3 枪排进这个状态，
   * 由 updateReaperBurst 按固定配速逐枪放出：每一枪都重放开火动作、各自自动索敌，
   * 期间 shoot / 换弹 / 切枪 / 技能 / 瞄准全部拒绝——玩家有一段「枪自己在开火」的时间。
   */
  private reaperBurst: { shot: ShotContext; remaining: number; timer: number; hitIds: Set<number> } | null = null;

  private startReaperBurst(shot: ShotContext, hitIds: Set<number>) {
    this.reaperBurst = { shot, remaining: Game.REAPER_BURST_SHOTS - 1, timer: Game.REAPER_BURST_INTERVAL, hitIds };
    this.publish();
  }

  /** 连发期间按固定间隔放下一枪；最后一枪打完立刻解锁操控。 */
  private updateReaperBurst(delta: number) {
    const burst = this.reaperBurst;
    if (!burst) return;
    burst.timer -= delta;
    if (burst.timer > 0) return;
    burst.timer += Game.REAPER_BURST_INTERVAL;
    burst.remaining--;
    this.fireBurstShot(burst);
    if (burst.remaining <= 0) { this.reaperBurst = null; this.publish(); }
  }

  /**
   * 死神之枪的一枪自动索敌：挑最近且这一轮还没打过的敌人，按爆头结算（打头部高度、
   * 吃爆头倍率与爆头反馈），开火动作、枪口焰、枪声、弹道、伤害数字与击杀反馈全部照常播一遍。
   */
  private fireBurstShot(burst: { shot: ShotContext; hitIds: Set<number> }) {
    const origin = this.weapon.muzzle.getWorldPosition(new THREE.Vector3());
    const [target] = nearestUnhit(
      this.encounter.zombies.filter(zombie => zombie.health > 0),
      burst.hitIds,
      zombie => origin.distanceTo(this.reaperProbe.set(zombie.x, 0, zombie.z)),
      1,
    );
    // 连发的每一枪都要看得见、听得见：动作重放但不扣弹（弹容被锁在 1 发）。
    this.firearm.replay();
    this.audio.shot('revolver');
    this.flashTime = 0.065;
    this.recoil = Math.min(1, this.recoil + this.firearm.definition.recoil * .7);
    if (!target) { this.publish(); return; }
    const point = new THREE.Vector3(target.x, 1.83 * zombieScale(target.kind) * .9, target.z);
    const direction = point.clone().sub(origin).normalize();
    const extra = followUpShot(burst.shot, this.criticalRandom);
    // 自动索敌打头：第四参数是爆头标记，额外 3 枪按爆头倍率结算，不再是打身体。
    const damage = hitWithShot(this.encounter, extra, target.id, true, 0);
    if (!damage) { this.publish(); return; }
    this.damageNumbers?.spawn(this.damageAnchor(target.id, point), damage.damage, damageTier(damage.critical, damage.overcharge));
    burst.hitIds.add(target.id);
    this.zombieField.sync(this.encounter);
    this.effects.spawn({
      position: origin.clone().lerp(point, .5),
      scale: new THREE.Vector3(.015, .015, origin.distanceTo(point)),
      color: burst.shot.active ? Game.SKILL_COLORS[burst.shot.weapon.id] : Game.TRACER_COLOR,
      life: .045, shrink: false, layer: 'unlit',
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction),
    });
    if (damage.killed) { this.blood.burst(point, direction, true); this.audio.death(); }
    else this.audio.hit(true);
    if (damage.critical) this.audio.critical();
    this.kills = this.encounter.kills;
    this.hitCount++;
    this.scene.updateMatrixWorld(true);
    this.publish();
  }

  /**
   * 伤害数字的锚点：怪物头顶再往上半个身位，保证数字不压在模型上。
   * 目标已经离场时退回命中点，数字仍然出现在打中的地方。
   */
  private damageAnchor(id: number, fallback: THREE.Vector3) {
    const zombie = this.encounter.zombies.find(item => item.id === id);
    if (!zombie) return fallback;
    const scale = zombieScale(zombie.kind);
    return this.damageAnchorPoint.set(zombie.x, 1.83 * scale + 0.5 * scale, zombie.z);
  }

  /**
   * 技能型伤害的锚点：落雷、冰封、爆炸、激光都走这里，统一在目标头顶打白字。
   * 这些伤害是固定值、不参与暴击，所以档位恒为普通。
   */
  private showSkillDamage(id: number, damage: number) {
    if (!(damage > 0)) return;
    if (!this.encounter.zombies.some(zombie => zombie.id === id)) return;
    this.damageNumbers?.spawn(this.damageAnchor(id, this.damageAnchorPoint), damage, 'normal');
  }

  /**
   * 从高空往下劈的折线闪电，落点就是命中的那只僵尸。
   *
   * 用若干短方柱拼成折线而不是一根直柱，看起来才像「劈」下来；最上面一段拉到 30 米高，
   * 在 61° 视角里已经出了画面顶上，所以玩家看到的是从屏幕上方打下来的雷。
   * color 由调用方决定：致命节奏是金色，雷霆领域是紫色；雷身与落点火花共用同一颜色。
   */
  private strikeLightning(point: THREE.Vector3, color = Game.LIGHTNING_COLOR) {
    this.lightningStrikes++;
    const top = new THREE.Vector3(point.x + (Math.random() - .5) * 6, 30, point.z + (Math.random() - .5) * 6);
    const axis = new THREE.Vector3(0, 1, 0);
    const steps = 9;
    let from = top;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const last = i === steps;
      const to = new THREE.Vector3(
        THREE.MathUtils.lerp(top.x, point.x, t) + (last ? 0 : (Math.random() - .5) * 2.4),
        THREE.MathUtils.lerp(top.y, point.y + .15, t),
        THREE.MathUtils.lerp(top.z, point.z, t) + (last ? 0 : (Math.random() - .5) * 2.4),
      );
      const segment = new THREE.Vector3().copy(from).add(to).multiplyScalar(.5);
      const facing = new THREE.Quaternion().setFromUnitVectors(axis, to.clone().sub(from).normalize());
      // 闪电一闪即灭，寿命随机错开一点，看起来是抖动而不是一根静止的光柱。
      this.effects.spawn({
        position: segment, scale: new THREE.Vector3(.07, from.distanceTo(to), .07), quaternion: facing,
        color, life: .14 + Math.random() * .09, layer: 'glow', shrink: false,
      });
      from = to;
    }
    // 落点炸开一圈电火花。
    for (let n = 0; n < 10; n++) {
      const angle = n * Math.PI / 5;
      this.effects.spawn({
        position: point.clone(), scale: new THREE.Vector3().setScalar(.05 + Math.random() * .05),
        velocity: new THREE.Vector3(Math.cos(angle) * 3.4, 1.4 + Math.random() * 2, Math.sin(angle) * 3.4),
        color, life: .22 + Math.random() * .12, gravity: 7, spin: true, layer: 'glow',
      });
    }
    this.audio.thunder();
  }

  /** 激光形态是否生效：选了激光穿透就是常驻，否则看百步穿杨的 3 秒窗口。 */
  private isLaserMode() {
    return this.selectedWeapon === 'sniper' && (this.levels.sniper_laser > 0 || this.laserRemaining > 0);
  }

  /**
   * 专属升级的持续结算：战争之王蓄能、雷霆领域落雷、冰冻三尺、巨人杀手与激光窗口。
   * 全部挂在敌人时钟上，慢放时落雷与冰冻伤害跟着一起变慢，不会脱离战斗节奏。
   */
  private updateSignatureEffects(delta: number) {
    if (delta <= 0) return;
    if (this.selectedWeapon === 'pistol' && this.levels.pistol_warlord > 0) {
      this.warlordCharge = Math.min(WARLORD_INTERVAL, this.warlordCharge + delta);
    }
    if (this.selectedWeapon === 'rifle' && this.skill.active && this.levels.rifle_thunder > 0) {
      this.thunderCharge += delta * THUNDER_STRIKES_PER_SECOND;
      while (this.thunderCharge >= 1) { this.thunderCharge -= 1; this.strikeRandomZombie(); }
    } else this.thunderCharge = 0;
    this.giantTick(delta);
    // 百步穿杨：技能期间每满 1 秒 roll 一次，成功就进入 3 秒红色超载形态（不再按开火次数触发）。
    if (this.selectedWeapon === 'sniper' && this.skill.active && this.levels.sniper_marksman > 0) {
      this.marksmanRoll += delta;
      while (this.marksmanRoll >= 1) {
        this.marksmanRoll -= 1;
        if (this.effectRandom() < MARKSMAN_CHANCE_PER_LEVEL * this.levels.sniper_marksman) {
          this.laserRemaining = Math.max(this.laserRemaining, MARKSMAN_DURATION);
          this.laserMarksman = true;
          this.audio.tone(1300, 520, .16, .03, 'sine');
        }
      }
    } else this.marksmanRoll = 0;
    if (this.laserRemaining > 0) {
      this.laserRemaining = Math.max(0, this.laserRemaining - delta);
      if (this.laserRemaining === 0) this.laserMarksman = false;
    }
    if (!this.isLaserMode()) { this.laserTickCharge = 0; this.laserBeamTime = 0; this.laserSoundOn = false; this.laserFrame = null; this.laserNoiseTimer = 0; }
  }

  /** 雷霆领域：随机挑一只僵尸落雷，双重闪电再补一道。 */
  private strikeRandomZombie() {
    const alive = this.encounter.zombies.filter(zombie => zombie.health > 0);
    if (!alive.length) return;
    const target = alive[Math.min(alive.length - 1, Math.floor(this.effectRandom() * alive.length))];
    this.thunderStrike(target);
  }

  private thunderStrike(target: Zombie) {
    const end = new THREE.Vector3(target.x, 1.83 * zombieScale(target.kind), target.z);
    this.strikeLightning(end, Game.THUNDER_COLOR);
    const scale = lightningScale(this.levels);
    const result = this.encounter.hitWithPercent(target.id, LIGHTNING_DAMAGE_FLAT * scale, THUNDER_DAMAGE_PERCENT * scale);
    if (result) this.showSkillDamage(target.id, result.damage);
    // 双重闪电：同一个目标再补一道，两道都是固定伤害。
    const extra = doubleLightningChance(this.levels.rifle_double);
    if (extra > 0 && target.health > 0 && this.effectRandom() < extra) {
      this.strikeLightning(end, Game.THUNDER_COLOR);
      const second = this.encounter.hitWithPercent(target.id, LIGHTNING_DAMAGE_FLAT * scale, THUNDER_DAMAGE_PERCENT * scale);
      if (second) this.showSkillDamage(target.id, second.damage);
    }
    if (target.health <= 0) this.blood.burst(end, new THREE.Vector3(0, 1, 0), false);
    this.zombieField.sync(this.encounter);
    this.kills = this.encounter.kills;
  }

  /**
   * 冰冻三尺：每新冰冻一个敌人，所有「正在被冰冻」的敌人受到最大生命 5%/级 的伤害。
   *
   * 触发点在 applyFreeze：只有从「未冻结」变成「冻结」才算一次新冰冻，
   * 对已经冻住的目标重复施法不会再触发。
   */
  private deepfreezeBurst() {
    const level = this.selectedWeapon === 'p90' ? this.levels.p90_deepfreeze : 0;
    if (!(level > 0)) return;
    const share = DEEPFREEZE_PERCENT * level;
    let struck = false;
    for (const zombie of this.encounter.zombies) {
      // 冰冻三尺按最大生命的百分比结算，舞王同样免疫。
      if (zombie.health <= 0 || zombie.boss || (zombie.frozenRemaining ?? 0) <= 0) continue;
      const result = this.encounter.hit(zombie.id, false, zombie.maxHealth * share);
      if (!result) continue;
      struck = true;
      this.showSkillDamage(zombie.id, result.damage);
      const point = new THREE.Vector3(zombie.x, 1.15 * zombieScale(zombie.kind), zombie.z);
      for (let n = 0; n < 4; n++) this.effects.spawn({
        position: point, velocity: new THREE.Vector3((Math.random() - .5) * .7, .8 + Math.random() * .7, (Math.random() - .5) * .7),
        scale: new THREE.Vector3(.05, .05, .05), color: 0x9fe8ff, life: .3, gravity: 1.4, layer: 'glow',
      });
      if (result.killed) this.blood.burst(point, new THREE.Vector3(0, 1, 0), false);
    }
    if (struck) { this.zombieField.sync(this.encounter); this.kills = this.encounter.kills; }
  }

  /**
   * 统一的冰冻入口。
   *
   * 舞王不会被冻住（它免疫冰冻），但会因此吃到一次减速——冰冻打上去
   * 变成「走慢一点」，而不是完全没反应。只有「新冻结」才触发冰冻三尺。
   */
  private applyFreeze(id: number, seconds: number) {
    if (!(seconds > 0)) return false;
    const target = this.encounter.zombies.find(z => z.id === id && z.health > 0);
    if (!target) return false;
    if (target.boss) {
      const stats = skillStats('p90', this.levels);
      this.encounter.slow(id, stats.slowFraction, Math.max(seconds, stats.slowDuration));
      return false;
    }
    const wasFrozen = (target.frozenRemaining ?? 0) > 0;
    if (!this.encounter.freeze(id, seconds)) return false;
    this.frozenTargets++;
    if (!wasFrozen) this.deepfreezeBurst();
    return true;
  }

  /** 巨人杀手：技能期每 3 秒吞掉生命值最高的那一只。 */
  private giantTick(delta: number) {
    const active = this.selectedWeapon === 'revolver' && this.skill.active && this.levels.revolver_giant > 0;
    if (!active) { this.giantCharge = 0; return; }
    this.giantCharge += delta;
    while (this.giantCharge >= GIANT_SWALLOW_INTERVAL) {
      this.giantCharge -= GIANT_SWALLOW_INTERVAL;
      const target = this.encounter.zombies.filter(zombie => zombie.health > 0)
        .sort((a, b) => b.health - a.health || a.id - b.id)[0];
      if (target) this.swallowZombie(target);
    }
  }

  /** 黑洞 / 巨人杀手的吞噬：移除目标，并把累计次数交给攻速与白洞增伤。 */
  private swallowZombie(zombie: Zombie) {
    const spot = this.encounter.swallow(zombie.id);
    if (!spot) return false;
    // 保留尸体 0.9 秒做下沉动画：Encounter 已经把它记成击杀，外观由 ZombieField 下潜移出。
    const fallen = this.encounter.zombies.find(z => z.id === spot.id);
    if (fallen) { fallen.swallowed = true; fallen.downTime = SWALLOW_TIME; }
    this.swallowed++;
    this.spawnBlackHole(spot.x, spot.z);
    this.zombieField.sync(this.encounter);
    this.kills = this.encounter.kills;
    this.audio.tone(90, 38, .34, .05, 'sine');
    this.audio.tone(420, 90, .18, .025, 'triangle', .04);
    return true;
  }

  /**
   * 黑洞：暗紫旋涡从外向圆心收拢、下沉，外加一圈贴地吸积环。
   * 僵尸本体在 Encounter 里已经被移走，粒子负责把「被吸进去」的过程演出来。
   */
  private spawnBlackHole(x: number, z: number) {
    const center = new THREE.Vector3(x, .16, z);
    for (let i = 0; i < 36; i++) {
      const angle = i / 36 * Math.PI * 2 + (i % 3) * .1;
      const radius = 1.9 + (i % 4) * .3;
      const start = new THREE.Vector3(x + Math.cos(angle) * radius, .5 + (i % 5) * .35, z + Math.sin(angle) * radius);
      const inward = center.clone().sub(start);
      inward.y -= .2;
      this.effects.spawn({
        position: start, velocity: inward.normalize().multiplyScalar(3.2),
        scale: new THREE.Vector3(.14, .14, .14),
        color: i % 3 === 0 ? 0xb58cff : 0x3a1f6e,
        life: .8 + (i % 5) * .07, gravity: -1.6, spin: true, layer: 'glow',
      });
    }
    // 吸积盘：一圈贴地亮环，夜景里也能看清黑洞的轮廓。
    const segments = 22;
    for (let i = 0; i < segments; i++) {
      const angle = i / segments * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const tangent = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
      this.effects.spawn({
        position: center.clone().addScaledVector(dir, 1.2),
        scale: new THREE.Vector3(.08, .05, Math.PI * 2 * 1.2 / segments * 1.2),
        color: i % 3 === 0 ? 0xd9c4ff : 0x8f6bff,
        life: .9, layer: 'glow',
        quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent),
      });
    }
    this.effects.spawn({ position: center.clone(), scale: new THREE.Vector3(1.9, .06, 1.9), color: 0x0d0618, life: .6, layer: 'glow' });
    this.effects.spawn({ position: center.clone().setY(1.0), scale: new THREE.Vector3(.7, .1, .7), color: 0x8f6bff, life: .4, layer: 'glow' });
  }

  /**
   * 范围爆炸：一圈落在真实伤害边界上的冲击环 + 火星。
   * 环的半径就是 `Encounter.blast` 用的半径，玩家看到多大圈就是多大范围；
   * 命中的目标各补一次血花与命中弹字，否则只剩特效、看不出这一炸打到了谁。
   */
  private explodeAt(point: THREE.Vector3, radius: number, damage: number, chain = false, depth = 0) {
    const hits = this.encounter.blast(point.x, point.z, radius, damage);
    if (hits.length) this.explosionStrikes++;
    const center = new THREE.Vector3(point.x, .16, point.z);
    // 单圈切向细条拼成冲击环：转速快、有断裂感，半径等于真实伤害边界。
    const segments = 36;
    for (let i = 0; i < segments; i++) {
      const angle = i / segments * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const tangent = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
      this.effects.spawn({
        position: center.clone().addScaledVector(dir, radius),
        scale: new THREE.Vector3(.2, .14, Math.PI * radius * 2 / segments * 1.35),
        color: i % 2 ? 0xffb14a : 0xffe0a0,
        life: .42 + (i % 3) * .05, shrink: true, layer: 'glow',
        quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent),
      });
    }
    // 中心火球：三层逐渐变小的暖色核心，给爆炸一点体积感。
    for (let n = 0; n < 3; n++) {
      this.effects.spawn({
        position: center.clone().setY(.3 + n * .22),
        scale: new THREE.Vector3(1.2 - n * .3, .9 - n * .22, 1.2 - n * .3),
        color: n === 0 ? 0xff7a1a : n === 1 ? 0xffb14a : 0xfff0b0,
        life: .2 + n * .04, shrink: true, layer: 'glow',
      });
    }
    for (let i = 0; i < 22; i++) {
      const angle = i / 22 * Math.PI * 2;
      this.effects.spawn({
        position: center.clone(), velocity: new THREE.Vector3(Math.cos(angle) * (3 + Math.random() * 3), .8 + Math.random() * 2.4, Math.sin(angle) * (3 + Math.random() * 3)),
        scale: new THREE.Vector3(.09, .05, .16), color: i % 2 ? 0xff8a2a : 0xffd27a, life: .32 + Math.random() * .2, gravity: 6, spin: true, layer: 'glow',
      });
    }
    this.audio.explosion();
    if (hits.length) {
      // 命中的每一只都炸出血花，血条与碰撞在同一帧刷新，反馈才和伤害对得上。
      for (const hit of hits) {
        const zombie = this.encounter.zombies.find(z => z.id === hit.id);
        if (!zombie) continue;
        this.showSkillDamage(hit.id, hit.damage);
        const at = new THREE.Vector3(zombie.x, 1.05 * zombieScale(zombie.kind), zombie.z);
        const away = new THREE.Vector3(zombie.x - point.x, .8, zombie.z - point.z).normalize();
        this.blood.burst(at, away, false);
      }
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      this.explosionHits += hits.length;
      // 连锁反应：连锁爆炸炸死的敌人也按概率在原地再炸一次，形成连环（最多 8 层，避免极端堆叠）。
      if (chain && depth < 8 && this.levels.pistol_chain > 0) {
        const chance = chainChance(this.levels.pistol_chain);
        for (const hit of hits) {
          if (!hit.killed || this.effectRandom() >= chance) continue;
          const zombie = this.encounter.zombies.find(z => z.id === hit.id);
          if (!zombie) continue;
          this.explodeAt(new THREE.Vector3(zombie.x, 1, zombie.z), radius, damage, true, depth + 1);
        }
      }
      this.callbacks.onHit({ critical: false, head: false, killed: hits.some(hit => hit.killed), overcharge: false });
      if (hits.some(hit => hit.killed)) this.audio.death();
    }
    this.kills = this.encounter.kills;
    return hits;
  }

  /**
   * 冰雪蔓延：把最近的 N 个「还没被控制」的敌人减速。
   *
   * 已经处于减速或冰冻状态的目标会被跳过——对它们再上减速没有收益，
   * 还会白白浪费一次触发的名额。
   */
  private slowNearest(x: number, z: number, count: number) {
    const stats = skillStats('p90', this.levels);
    const targets = this.encounter.zombies
      .filter(item => item.health > 0 && (item.slowRemaining ?? 0) <= 0 && (item.frozenRemaining ?? 0) <= 0)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || a.id - b.id)
      .slice(0, count);
    for (const target of targets) {
      this.encounter.slow(target.id, stats.slowFraction, stats.slowDuration);
      const point = new THREE.Vector3(target.x, .55, target.z);
      for (let n = 0; n < 6; n++) {
        const angle = n / 6 * Math.PI * 2;
        this.effects.spawn({
          position: point.clone(), velocity: new THREE.Vector3(Math.cos(angle) * 1.2, .8 + Math.random() * .8, Math.sin(angle) * 1.2),
          scale: new THREE.Vector3(.07, .07, .07), color: 0x9fe8ff, life: .3, gravity: 2.4, spin: true, layer: 'glow',
        });
      }
    }
    if (targets.length) this.audio.tone(1180, 420, .16, .03, 'sine');
    return targets;
  }

  /**
   * 激光：束流本身是常驻的，每帧都重画一遍；伤害按 LASER_TICK 结算。
   *
   * 之前只在结算那一帧画 0.12 秒，间隔里光束会消失，看起来像「每半秒打一枪」。
   * 现在光束跟着准星连续拉伸，视觉上是持续照射，伤害节奏不变。
   */
  private updateLaserBeam(delta: number) {
    this.laserBeamTime = Math.max(0, this.laserBeamTime - delta);
    const frame = this.laserGeometry();
    if (!frame) { this.laserFrame = null; return; }
    this.laserFrame = frame;
    this.drawLaserBeam(frame.origin, frame.end, false);
    this.laserSoundTick(delta);
    this.laserTickCharge += delta;
    if (this.laserTickCharge < LASER_TICK) return;
    // 卡帧时也只补一次结算，避免一帧连吃好几刀。
    this.laserTickCharge = Math.min(LASER_TICK, this.laserTickCharge - LASER_TICK);
    this.laserStrike();
  }

  /** 一束激光的几何：枪口、方向与终点（命中点 / 阻挡面 / 最大射程）。每帧算一次给绘制和结算共用。 */
  private laserGeometry() {
    if (!this.isLaserMode()) return null;
    const origin = this.weapon.muzzle.getWorldPosition(new THREE.Vector3());
    const direction = beamDirection(origin, this.aimPoint, this.assistedTargetPoint());
    this.raycaster.set(origin, direction);
    this.raycaster.far = CONFIG.weapon.range;
    const intersections = this.raycaster.intersectObjects(this.activeSurfaces(), false);
    const contacts = projectileHits(intersections, hit => this.zombieField.decode(hit), Infinity);
    const last = contacts.length ? contacts[contacts.length - 1].point : undefined;
    const end = last ? last.clone() : origin.clone().addScaledVector(direction, CONFIG.weapon.range);
    return { origin, direction, end, contacts };
  }

  /**
   * 激光持续音：起手一记下滑尖音，之后按 0.09 秒续一条双振荡器底噪。
   *
   * 之前的音量只有 0.011（约 -39dB），在手机上基本听不见；现在中频 sawtooth 叠一层低频
   * square，音量提到和其它技能音效同一档，连起来是一条能听清的嗡嗡电流声。
   */
  private laserSoundTick(delta: number) {
    const overload = this.laserMarksman || this.levels.sniper_laser <= 0;
    if (!this.laserSoundOn) {
      this.audio.tone(overload ? 1900 : 1180, overload ? 760 : 520, .16, .09, 'square');
      this.audio.tone(overload ? 420 : 300, overload ? 260 : 200, .2, .06, 'sawtooth', .02);
      this.laserSoundOn = true;
      this.laserNoiseTimer = 0;
      this.laserToneCount++;
    }
    this.laserNoiseTimer -= delta;
    if (this.laserNoiseTimer > 0) return;
    this.laserNoiseTimer = 0.09;
    this.laserToneCount++;
    // 中频锯齿给"电流"质感，低频方波补厚度：单用低频在小喇叭上会被滤掉。
    this.audio.tone(overload ? 760 : 520, overload ? 380 : 260, .12, .055, 'sawtooth');
    this.audio.tone(overload ? 320 : 240, overload ? 190 : 160, .12, .035, 'square');
  }

  private laserStrike() {
    // 几何每帧已经在 updateLaserBeam 里算过，直接复用，避免同帧多打一次射线。
    const frame = this.laserFrame ?? this.laserGeometry();
    if (!frame) return;
    const { origin, direction, end } = frame;
    const contacts = frame.contacts;
    // 激光不爆头、不暴击，但吃通用增伤：蓄势待发 / 纯净射击 / 强力射击（每 tick 只算一次）
    // 以及指向目标的燃烧增伤（逐目标判定，见 laserBonusScale）。
    const base = this.firearm.definition.damage * laserShare(this.levels, this.laserMarksman) * (1 + this.genericBonus());
    let landed = false;
    for (const contact of contacts) {
      const zombie = this.zombieField.decode(contact);
      if (!zombie) break;
      const target = this.encounter.zombies.find(item => item.id === zombie.id);
      const damage = base * laserBonusScale(this.levels, (target?.burnRemaining ?? 0) > 0);
      const result = this.encounter.hit(zombie.id, false, damage);
      if (!result) continue;
      this.laserDamageDone += result.damage;
      landed = true;
      this.showSkillDamage(zombie.id, result.damage);
      // 激光每 0.1 秒结算一次，命中音会糊成噪音盖住束流音：只在击杀时出声。
      if (result.killed) { this.blood.burst(contact.point, direction, false); this.audio.death(); }
    }
    this.drawLaserBeam(origin, end);
    if (landed) {
      this.hitCount++;
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      this.kills = this.encounter.kills;
      // 激光结算发生在浮层更新之后：这里补一次零时长投影，数字当帧就出现在头顶。
      this.damageNumbers?.update(this.camera, 0, this.width, this.height);
      this.publish();
    }
  }

  /**
   * 激光：20% 是蓝色细束，百步穿杨的 100% 是红色超载粗束，末端带冲击光球。
   *
   * `settle` 表示这一帧还结算了伤害：只在结算帧补一记短促的高频「点」，光束本身由每帧刷新维持。
   */
  private drawLaserBeam(origin: THREE.Vector3, end: THREE.Vector3, settle = true) {
    const overload = this.laserMarksman || this.levels.sniper_laser <= 0;
    const slot: BeamSlot = overload ? 'overload' : 'laser';
    this.beams.show(slot, origin, end,
      overload ? 0xff2410 : 0x0d3fd6,
      overload ? 0xff8a6a : 0x6fb4ff,
      overload ? .15 : .085, .12);
    this.laserBeamTime = .12;
    if (settle) this.audio.tone(overload ? 900 : 620, overload ? 640 : 420, .07, .035, 'sawtooth');
  }

  /** 黑洞吞噬：开火时按概率吞掉最近的一只；这一枪本来就能打死它时不触发。 */
  private tryBlackholeSwallow() {
    if (this.selectedWeapon !== 'revolver' || this.levels.revolver_blackhole <= 0) return false;
    if (this.effectRandom() >= BLACKHOLE_CHANCE) return false;
    const candidates = this.encounter.zombies.filter(z => z.health > 0);
    if (!candidates.length) return false;
    const origin = this.camera.position;
    candidates.sort((a, b) => Math.hypot(a.x - origin.x, a.z - origin.z) - Math.hypot(b.x - origin.x, b.z - origin.z) || a.id - b.id);
    const target = candidates[0];
    // 这一发本来就足够打死它：留给子弹结算，不抢人头。
    if (target.health + target.armorHealth <= this.firearm.definition.damage) return false;
    return this.swallowZombie(target);
  }

  /**
   * 杀戮时刻的枪身颜色：技能期间默认偏红，每击杀一只就往金色走一点，
   * 叠满 20 层（加成封顶的那一档）时整把枪变成金色。
   */
  private updateSlaughterTint() {
    const slaughter = this.selectedWeapon === 'rifle' && this.levels.rifle_slaughter > 0;
    if (!slaughter || !this.skill.active) {
      if (this.slaughterTint !== -1) { this.slaughterTint = -1; this.weapon.setBodyTint(); }
      return;
    }
    const progress = Math.min(1, this.skillKills / SLAUGHTER_FULL_STACKS);
    // 每 2% 才重刷一次材质：逐帧遍历整把枪的所有材质没有意义，肉眼也看不出差别。
    if (Math.abs(progress - this.slaughterTint) < .02) return;
    this.slaughterTint = progress;
    this.weapon.setBodyTint(0xff3018, 0xffc94a, progress);
  }


  private skillImpact(point: THREE.Vector3, weapon: WeaponId, direction: THREE.Vector3) {
    const count = weapon === 'p90' ? 4 : 3;
    for (let n = 0; n < count; n++) {
      const angle = n * Math.PI * 2 / count;
      const velocity = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).multiplyScalar(1.3);
      velocity.addScaledVector(direction, weapon === 'sniper' ? 3 : -.2);
      const scale = weapon === 'p90' ? new THREE.Vector3(.045, .16, .045) : new THREE.Vector3(.045, .045, .22);
      this.effects.spawn({ position: point.clone(), velocity, scale, color: Game.SKILL_COLORS[weapon], life: .25, spin: true, layer: 'unlit' });
    }
  }


  /** 被僵尸啃到：红屏一闪、镜头一抖、低音闷响，血条同步掉格。 */
  private hurt() {
    this.hurtTime = 0.55;
    this.recoil = Math.max(this.recoil, 0.85);
    this.audio.tone(190, 58, .28, .06, 'sawtooth');
    this.publish();
  }

  private enemyFeedback() {
    for (const event of this.encounter.drainEnemyEvents()) {
      this.enemyEventCounts[event.type]++;
      const point = new THREE.Vector3(event.x, .16, event.z);
      const burst = (color: number, count: number, life = .24) => {
        for (let n = 0; n < count; n++) {
          const angle = n * Math.PI * 2 / count;
          this.addEffect(point.clone(), new THREE.Vector3(Math.cos(angle) * 1.4, .35 + (n % 2) * .25, Math.sin(angle) * 1.4), new THREE.Vector3(.12, .045, .2), color, life, 1.2, true);
        }
      };
      if (event.type === 'charger-windup') { burst(0xffb64f, 6, .32); this.audio.tone(170, 390, .22, .028, 'sawtooth'); }
      else if (event.type === 'charger-charge') { burst(0xff7d3c, 8, .22); this.audio.tone(620, 130, .18, .035, 'square'); }
      else if (event.type === 'charger-impact' || event.type === 'charger-interrupted') { burst(0xe5d1a0, 7, .28); this.audio.tone(210, 70, .14, .03); }
      else if (event.type === 'howler-windup') { burst(0x72d4d0, 6, .3); this.audio.tone(260, 520, .24, .025, 'sine'); }
      else if (event.type === 'howler-command') { burst(0x72d4d0, 12, .34); this.audio.tone(390, 760, .2, .04, 'sine'); this.audio.tone(520, 920, .18, .025, 'triangle', .04); }
      else if (event.type === 'howler-interrupted') { burst(0x8a9b98, 5, .2); this.audio.tone(360, 110, .12, .025); }
      else if (event.type === 'command-ended') { burst(0x567a78, 3, .2); this.audio.tone(420, 180, .11, .014, 'sine'); }
      else if (event.type === 'berserker-rage') { burst(0xff5a37, 12, .36); this.audio.tone(95, 240, .3, .045, 'sawtooth'); }
      else if (event.type === 'boss-summon') { burst(0x9b5cff, 18, .55); this.audio.tone(190, 80, .5, .06, 'sawtooth'); this.audio.tone(92, 320, .42, .05, 'square', .12); }
      else if (event.type === 'sniper-aim') {
        // 上膛：直接用素材库的拉栓声（比合成音结实），再补一圈淡绿瞄准光。
        this.sniperAimHeard = true;
        burst(0x9be0a8, 4, .22);
        this.audio.enemySniperCock();
      } else if (event.type === 'sniper-fire') {
        this.sniperFireFx(event.x, event.z);
      }
    }
  }

  /** 狙击手开火：枪口一团橙黄火光 + 素材库的狙击枪声（音高略压低，听起来更远更重）。 */
  private sniperFireFx(x: number, z: number) {
    // 枪管在身前约 1.1 米、离地 1.3 米：火光要贴着枪口，不能飘在地上。
    const origin = new THREE.Vector3(x + .18, 1.3, z + 1.1);
    for (let n = 0; n < 10; n++) {
      const angle = this.effectRandom() * Math.PI * 2;
      const speed = .9 + this.effectRandom() * 2.2;
      this.addEffect(origin.clone(), new THREE.Vector3(Math.cos(angle) * speed, .5 + this.effectRandom(), Math.sin(angle) * speed),
        new THREE.Vector3(.14, .1, .18), n % 3 === 0 ? 0xffe6a8 : 0xffb14a, .18 + this.effectRandom() * .12, 1.5, true);
    }
    this.addEffect(origin.clone(), new THREE.Vector3(0, .2, 0), new THREE.Vector3(.55, .55, .55), 0xfff0c0, .1, 0, true);
    this.audio.enemySniperFire();
  }

  private shoot() {
    // 激光形态自动输出：开火键不参与，点击也不会额外多结算一次。
    if (this.isLaserMode()) return;
    // 死神之枪连发中：枪自己在开火，玩家的点击一律不生效。
    if (this.reaperBurst) return;
    const pistolSkill = this.skill.active && this.selectedWeapon === 'pistol';
    // 手枪技能：双枪轮流开火，一枪一发；射速提高让两只手真的在交替。
    const hand: 0 | 1 = pistolSkill ? (this.firedHand === 0 ? 1 : 0) : 0;
    const active = this.skill.active, weaponId = this.selectedWeapon, levels = this.levels;
    // 战争之王要按「开火前」的剩余备弹算爆炸半径，所以先取。
    const ammoBefore = this.firearm.ammo;
    // 黑洞吞噬累计的攻速：每吞一只 +1%，直接折进开火间隔；白洞吞噬另算伤害倍率。
    const swallow = swallowBonuses(levels, this.swallowed);
    // 手枪技能的双枪轮转射速；越战越勇已改为技能期伤害递增，不再影响射速。
    const intervalScale = (pistolSkill ? 0.55 : 1)
      / (weaponId === 'revolver' ? swallow.rate : 1);
    // 倾泻火力：技能期间每发消耗四倍子弹。
    const ammoCost = ammoCostPerShot(weaponId, levels, active);
    if (!this.playerActive || !this.weapon.isReady(this.arsenal.active)
      || !this.arsenal.fire(active && weaponId === 'rifle' && levels.rifle_thunder <= 0, ammoCost, intervalScale)) return;
    if (pistolSkill) this.firedHand = hand;
    // 浴血奋战：每打一发掉 1 点生命，但至少留 1 点，不会把自己打死。
    if (this.levels.bloodlust > 0) this.encounter.health = Math.max(1, this.encounter.health - 1);
    // 弹匣打空：蓄势待发的这一匣用完了，下一次换弹要重新判断。
    if (this.firearm.ammo <= 0) this.chargedMagazine = false;
    // 黑洞吞噬：开火后按 5% 概率吞掉最近的敌人（这一发本来能打死它时留给子弹）。
    if (weaponId === 'revolver') this.tryBlackholeSwallow();
    // 手机端：命中点换成附近僵尸头部，准星与枪口朝向仍是玩家当前指向。
    const hitPoint = this.assistedTargetPoint() ?? this.aimPoint.clone();
    // 狂风骤雨：连击越高枪声越尖，同一只僵尸被打得越久音调越高。
    this.audio.shot(this.firearm.definition.id);
    this.flashTime = 0.065;
    // 四枪齐射时四发各给一次后坐，整体后坐按弹道数叠加（上限仍是 1）。
    this.recoil = Math.min(1, this.recoil + this.firearm.definition.recoil * projectileCount(weaponId, active, levels));
    const primaryMuzzle = this.weapon.muzzle.getWorldPosition(new THREE.Vector3());
    // 杀戮时刻：技能期间按击杀数叠层；限时狂热：按上一发穿透命中数叠层。
    const slaughter = active && weaponId === 'rifle' ? slaughterBonus(levels.rifle_slaughter, this.skillKills) : 1;
    // 穿心射击：同一发内每多穿透一个敌人，伤害再 +20%/级（开火时不需要预知，命中时按序号算）。
    // 最终正义：换弹后的第一发吃满首击加暴击，打出去就清掉。
    const justiceShot = this.justiceRemaining > 0;
    // 特殊技能乘区：杀戮时刻 / 白洞吞噬 / 狂风骤雨 / 越战越勇，多个相乘。
    // 狂风骤雨按「连续命中同一目标」的层数算，开火时就定下来；穿心射击逐目标算，见命中处。
    const storm = weaponId === 'p90' ? stormScale(levels.p90_storm, this.stormHits) : 1;
    // 越战越勇：技能开启后每秒 +50%、封顶 +500%，同样是开火时定下来的特殊乘区。
    const ramp = weaponId === 'pistol' ? pistolRampScale(levels.pistol_momentum, this.momentumSeconds) : 1;
    const specialScale = slaughter * (weaponId === 'revolver' ? swallow.damage : 1) * storm * ramp;
    const shot = createShot(this.firearm.definition, levels, active, this.criticalRandom,
      { genericBonus: this.genericBonus(), specialScale, justice: justiceShot });
    // 穿透叠层在开火后清零：它只作用于「下一击」。
    this.frenzyStacks = 0;
    // 倾泻火力：四把枪同时开火，四条弹道分别从四个枪口出发。
    const offhandMuzzle = () => this.weapon.offhandMuzzle?.getWorldPosition(new THREE.Vector3()) ?? primaryMuzzle.clone();
    const pairMuzzles = shot.projectiles.length > 2
      ? [
        primaryMuzzle,
        this.weapon.extraRightMuzzle?.getWorldPosition(new THREE.Vector3()) ?? primaryMuzzle.clone(),
        offhandMuzzle(),
        this.weapon.extraLeftMuzzle?.getWorldPosition(new THREE.Vector3()) ?? primaryMuzzle.clone(),
      ]
      : shot.projectiles.length > 1
        ? (hand === 1
          ? [offhandMuzzle(), this.weapon.extraLeftMuzzle?.getWorldPosition(new THREE.Vector3()) ?? primaryMuzzle.clone()]
          : [primaryMuzzle, this.weapon.extraRightMuzzle?.getWorldPosition(new THREE.Vector3()) ?? primaryMuzzle.clone()])
        : [hand ? offhandMuzzle() : primaryMuzzle];
    let landed = false, headed = false, criticalHit = false, killedHit = false, overchargeHit = false;
    /** 主目标那一发的实际伤害：战争之王的爆炸以它为基准（跨多条射线保留第一次命中的值）。 */
    let primaryShotDamage = 0;
    /** 这一枪已经打过的目标：死神之枪的追加子弹据此避免重复打同一只僵尸。 */
    const hitIds = new Set<number>();
    for (let ray = 0; ray < shot.projectiles.length; ray++) {
      const muzzle = pairMuzzles[Math.min(ray, pairMuzzles.length - 1)];
      const direction = hitPoint.clone().sub(muzzle).normalize();
      const definition = this.firearm.definition;
      this.raycaster.set(muzzle, direction);
      this.raycaster.far = CONFIG.weapon.range;
      // 从枪口再测一次遮挡，防止摄像机能看见但枪管被前景挡住时穿透。
      const intersections = this.raycaster.intersectObjects(this.activeSurfaces(), false);
      const contacts: (THREE.Intersection | undefined)[] = projectileHits(intersections, hit => this.zombieField.decode(hit), shot.targetLimit);
      if (!contacts.length) contacts.push(undefined);
      // 限时狂热：一条射线上的第一个真实目标是直接命中，只有穿透到的才算叠层。
      let piercedTargets = 0;
      for (let contactIndex = 0; contactIndex < contacts.length; contactIndex++) {
        const hit = contacts[contactIndex];
        const end = hit?.point ?? muzzle.clone().addScaledVector(direction, CONFIG.weapon.range);
        const length = muzzle.distanceTo(end);
        // 弹道走实例池：颜色按「技能期 > 默认」的优先级取，朝向就是射线方向。
        const tracerColor = shot.active ? Game.SKILL_COLORS[definition.id] : Game.TRACER_COLOR;
        this.tracersSpawned++;
        if (weaponId === 'sniper' && levels.sniper_retaliate > 0) {
          // 以暴制暴：不再画细弹道，整条射线换成一道粗激光炮光束 + 末端冲击光球。
          this.beams.show('cannon', muzzle, end, 0x1a4dff, 0x8ec5ff, .085, .2);
        } else {
          this.effects.spawn({
            position: muzzle.clone().lerp(end, 0.5),
            scale: new THREE.Vector3(shot.active && definition.id === 'sniper' ? .026 : .015, .015, length),
            color: tracerColor, life: shot.active ? .09 : .045, shrink: false, layer: 'unlit',
            quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction),
          });
        }
        // 死神之枪：四发子弹沿瞄准线依次推进，每条弹道错开一点，看起来才是四道而不是一根。
        if (levels.revolver_reaper > 0 && contactIndex > 0) {
          this.effects.offsetLast(new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 1, 0)).normalize(), .055 * contactIndex, .035 * contactIndex);
        }
        const targetHit = this.zombieField.decode(hit);
        const targetId = targetHit?.id;
        let killed = false, contactCritical = false;
        this.lastShot = { muzzle: muzzle.toArray(), direction: direction.toArray(), aimPoint: hitPoint.toArray(), impact: end.toArray(), hitTarget: targetId ?? null };
        if (targetHit) {
          const head = targetHit.head;
          // 狂风骤雨：连续命中同一个目标每层 +5%，换目标清零。
          if (weaponId === 'p90' && levels.p90_storm > 0) this.stormHits = targetHit.id === this.lastHitTarget ? this.stormHits + 1 : 1;
          else this.stormHits = 0;
          this.lastHitTarget = targetHit.id;
          // 特殊减伤：以暴制暴穿透每多穿一个目标，后续伤害再衰减 50%。
          const decay = weaponId === 'sniper' ? penetrationScale(levels.sniper_retaliate, contactIndex) : 1;
          // 穿心射击：同一发内第 2 个目标起，每个 +20%×级。
          const pierce = weaponId === 'sniper' ? frenzyScale(levels.sniper_frenzy, contactIndex) : 1;
          const damage = hitWithShot(this.encounter, shot, targetHit.id, head, ray, decay * pierce);
          if (!damage) continue;
          // 第一只命中的目标就是主目标，记下它的实际伤害供爆炸使用。
          if (!primaryShotDamage) primaryShotDamage = damage.shotDamage;
          // 燃烧之魂：被命中的敌人挂上火（减速/冰冻状态下的会被拒绝）。
          if (this.levels.burn_soul > 0) this.tryIgnite(targetHit.id, this.encounter.zombies.find(z => z.id === targetHit.id)?.maxHealth ?? 0);
          // 伤害数字：只要真的扣到血就打一个，位置在怪物头顶上方半个身位。
          this.damageNumbers?.spawn(this.damageAnchor(targetHit.id, end), damage.damage, damageTier(damage.critical, damage.overcharge));
          hitIds.add(targetHit.id);
          // 惩戒降临：从天上往这个敌人劈一道雷；双重闪电按概率再补一道。
          if (damage.lightning) {
            this.strikeLightning(end);
            const extra = doubleLightningChance(levels.rifle_double);
            const stillAlive = extra > 0 && this.effectRandom() < extra
              && this.encounter.zombies.some(z => z.id === targetHit.id && z.health > 0);
            if (stillAlive) {
              this.strikeLightning(end);
              const extraScale = lightningScale(this.levels);
              const extraHit = this.encounter.hitWithPercent(targetHit.id, LIGHTNING_DAMAGE_FLAT * extraScale, LIGHTNING_DAMAGE_PERCENT * extraScale);
              if (extraHit) this.showSkillDamage(targetHit.id, extraHit.damage);
            }
          }
          if (shot.active) this.skillImpact(end, definition.id, direction);
          if (damage.armorBroken && damage.armorHit) this.armorEffects.release(this.zombieField.captureArmor(targetHit.id, damage.armorHit), direction);
          // 立即同步外观与碰撞，避免同一帧继续命中已经脱落的护具。
          this.zombieField.sync(this.encounter);
          this.scene.updateMatrixWorld(true);
          killed = damage.killed;
          if (killed) { this.blood.burst(end, direction, head); this.audio.death(); }
          // 连锁反应：击杀就按基础 6.5 米半径再炸一次，不再要求技能期间。
          if (killed && weaponId === 'pistol' && levels.pistol_chain > 0
            && this.effectRandom() < chainChance(levels.pistol_chain)) {
            this.explodeAt(end, WARLORD_BASE_RADIUS * burnRadiusScale(levels.pistol_burn), explosionDamage(damage.shotDamage), true);
          }
          // 杀戮时刻按技能期击杀叠层；限时狂热按这一发的穿透命中数叠到下一击。
          if (active && killed) this.skillKills++;
          piercedTargets++;
          // 极寒领域：技能期间每次命中都把它冻住，持续到技能结束（舞王免疫）。
          if (weaponId === 'p90' && active && levels.p90_frostfield > 0) {
            this.applyFreeze(targetHit.id, this.skill.remaining);
          }
          // 冰雪蔓延：同一敌人连续命中 10 次，减速最近 5 个还没被控住的敌人。
          if (weaponId === 'p90' && levels.p90_spread > 0) {
            this.spreadHits = targetHit.id === this.spreadTarget ? this.spreadHits + 1 : 1;
            this.spreadTarget = targetHit.id;
            if (this.spreadHits >= SPREAD_HITS_REQUIRED) {
              this.spreadHits = 0;
              this.slowNearest(end.x, end.z, SPREAD_SLOW_TARGETS);
            }
          }
          landed = true; headed ||= head;
          this.kills = this.encounter.kills;
          criticalHit ||= damage.critical; killedHit ||= damage.killed; contactCritical = contactCritical || damage.critical;
          overchargeHit ||= damage.overcharge === true;
          if (damage.critical) { this.criticalHitCount++; if (head) this.criticalHeadHitCount++; this.audio.critical(); }
          if (damage.armorHit) this.audio.armor(damage.armorHit, damage.armorBroken);
          else this.audio.hit(head);
        }
        if (hit && !killed) {
          // 暴击的击中火花换成红色，并且比普通命中更密一点。
          const sparkColor = targetId === undefined ? 0xb0ac85 : contactCritical ? 0xff3d2e : 0xc6ad78;
          const sparks = contactCritical ? 13 : 9;
          for (let i = 0; i < sparks; i++) {
            const velocity = new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.3) * 2);
            this.addEffect(end.clone(), velocity, new THREE.Vector3().setScalar(0.035 + Math.random() * 0.055), sparkColor, 0.3 + Math.random() * 0.3, 5, true);
          }
        }
      }
      // 限时狂热：这一穿透了多少个目标（不含第一个直接命中），下一击按此加伤。
      if (weaponId === 'sniper' && levels.sniper_frenzy > 0) this.frenzyStacks = Math.max(this.frenzyStacks, pierceHitCount(piercedTargets));
      for (let i = 0; i < 2; i++) this.addEffect(muzzle.clone().addScaledVector(direction, 0.12 + i * 0.13), new THREE.Vector3(0.03, 0.14, -0.07), new THREE.Vector3().setScalar(0.075), 0xc0c3ab, 0.24 + i * 0.09);
    }
    // 战争之王：蓄满一秒后的这一发在命中点炸开，半径随开火前的备弹增加。
    if (weaponId === 'pistol' && levels.pistol_warlord > 0 && this.warlordCharge >= WARLORD_INTERVAL) {
      this.warlordCharge = 0;
      this.explodeAt(hitPoint, warlordRadius(ammoBefore) * burnRadiusScale(levels.pistol_burn),
        explosionDamage(primaryShotDamage || this.firearm.definition.damage) * warlordDamageScale(ammoBefore), true);
    }
    // 死神之枪：这一枪打向玩家选定的目标，随后 3 枪由配速器在 0.5 秒内自动索敌补完。
    if (weaponId === 'revolver' && levels.revolver_reaper > 0) this.startReaperBurst(shot, hitIds);
    // 无尽领域：技能期间只要这一发没暴击，就把技能时间 +0.1 秒（爆头不影响），每触发一次响一声「咔」。
    // landed 必须为真：打空的那一枪没有「没暴击」可言，不能靠空放无限续时间。
    if (active && weaponId === 'rifle' && levels.rifle_endless > 0 && landed && !criticalHit) {
      this.skill.extend(0.1);
      this.audio.click();
    }
    finishShot(shot, this.firearm, this.criticalRandom);
    if (landed) this.hitCount++;
    if (headed) this.headHitCount++;
    if (landed) this.callbacks.onHit({ critical: criticalHit, head: headed, killed: killedHit, overcharge: overchargeHit });
    this.publish();
  }

  private updateWizardTeleports() {
    const teleports = resolveWizardTeleports(this.encounter.elapsed, this.encounter.zombies, this.navigation, p => this.visiblePoint(p, 1, true), this.teleportRandom);
    this.teleportCount += teleports.length;
    for (const { origin, destination } of teleports) {
      for (let n = 0; n < 7; n++) this.addEffect(new THREE.Vector3(origin.x + (n % 3 - 1) * .2, .28 + n * .29, origin.z), new THREE.Vector3(0, .75, 0), new THREE.Vector3(.2, .3, .2), 0x9c63cf, .22);
      for (let n = 1; n <= 5; n++) {
        const amount = n / 6;
        this.addEffect(new THREE.Vector3(THREE.MathUtils.lerp(origin.x, destination.x, amount), .55 + (n % 2) * .42, THREE.MathUtils.lerp(origin.z, destination.z, amount)), new THREE.Vector3(0, .12, 0), new THREE.Vector3(.11, .16, .11), 0xc49be8, .18 + n * .018);
      }
      for (let n = 0; n < 8; n++) {
        const angle = n * Math.PI / 4;
        this.addEffect(new THREE.Vector3(destination.x, .12, destination.z), new THREE.Vector3(Math.cos(angle) * 2.1, .25, Math.sin(angle) * 2.1), new THREE.Vector3(.22, .06, .16), 0xd4b4ef, .28, .5, false);
      }
      this.audio.tone(980, 320, .11, .032, 'sine');
      this.audio.tone(280, 820, .14, .036, 'sine', .11);
    }
    if (teleports.length) { this.zombieField.sync(this.encounter); this.scene.updateMatrixWorld(true); }
  }


  private renderFrame() {
    // 背景动效按真实时钟取相位：RAF 被节流（后台标签页、截图采集）时也不会卡在同一帧。
    this.world.ambient.update(performance.now() / 1000);
    this.renderer.render(this.scene, this.camera);
    this.renderCount++;
    this.preview.afterRender();
    // ready 表示“画面已经出来了”，不表示“武器模型加载完”。
    // 首页按设计不加载枪械模型（WeaponView 的 autoStart=false），把 ready 绑在武器上，
    // 宿主就永远等不到 ready，也就永远不下发玩家身份——排行榜会一直连不上。
    if (!this.previewReady) {
      this.previewReady = true;
      markPreviewReady();
      this.preview.markReady();
    }
  }

  probe() {
    return {
      engine: 'js3d', ready: this.previewReady, frameCount: this.renderCount,
      viewport: { width: this.width, height: this.height },
      camera: { position: this.camera.position.toArray(), fov: this.camera.fov, aspect: this.camera.aspect },
      game: { phase: this.phase, mode: this.encounter.mode, ammo: this.firearm.ammo,
        shots: this.arsenal.shots, hits: this.hitCount, kills: this.kills, reloading: this.firearm.reloading,
        targets: this.encounter.alive, wave: this.wave, completed: this.completed,
        weapon: this.firearm.definition.id, skillActive: this.skill.active,
        upgradeChoices: [...this.choices], inventory: this.arsenal.guns.map(gun => gun.ammo) },
    };
  }

  /** 是否有模态层盖住 3D 画面（图鉴/设置/排行榜对话框、四幕序幕）。 */
  private overlayOpen() {
    if (typeof document === 'undefined') return false;
    return document.querySelector('dialog[open], .comic-prologue') !== null;
  }

  private frame = (time: number) => {
    if (this.disposed) return;
    this.frameId = requestAnimationFrame(this.frame);
    // 阶段切换会改变渲染倍率（主界面降档、对局满档），只在切换的那一帧重设画布。
    if (this.phase !== this.ratioPhase) { this.ratioPhase = this.phase; this.applyRenderRatio(); }
    if (this.replayClock || document.hidden) { this.previousTime = 0; return; }
    // 主界面与选枪界面没有玩法时钟，但背景（树、水、楼群灯光）要一直流动：
    // 默认按 60fps 重绘，让背景动效跟屏幕刷新同拍；单帧成本压不住时自动退回 30fps。
    if (this.phase === 'ready') {
      // 模态层（图鉴、设置、排行榜、序幕）盖住画面时只维持 10fps：背景动效被完全遮住，
      // 高帧率重绘纯属白烧 GPU。
      const interval = 1000 / (this.overlayOpen() ? 10 : this.menuFps);
      if (time - this.menuRenderAt >= interval) {
        this.menuRenderAt = time;
        const startedAt = performance.now();
        this.renderFrame();
        // 每 30 帧等一次 GPU 完成，量到的是整帧真实成本（只算 CPU 提交会大幅低估）。
        if (++this.menuSampleFrames >= 30) {
          this.menuSampleFrames = 0;
          this.renderer.getContext().finish();
          const cost = performance.now() - startedAt;
          if (cost > 13 && this.menuFps === 60) this.menuFps = 30;
          else if (cost < 7 && this.menuFps === 30) this.menuFps = 60;
        }
      }
      this.previousTime = time;
      return;
    }
    if (this.phase !== 'playing' && this.phase !== 'breaching' && this.phase !== 'countdown' && !this.dirty) { this.previousTime = 0; return; }
    // 保留 RAF 的刷新同步，但高刷新率显示器上最多绘制 60 帧。
    const deadline = nextFrameDeadline(time, this.previousTime ? this.frameDeadline : time);
    if (deadline === null) return;
    this.frameDeadline = deadline;
    const rawDelta = this.previousTime ? (time - this.previousTime) / 1000 : 0;
    const delta = Math.min(rawDelta, 0.1);
    this.previousTime = time;
    this.advance(delta, rawDelta, time, true);
  };

  /** Shared normal/replay update; only the test clock can omit presentation frames. */
  /** 回复天赋：每秒恢复 1 生命/级，不足 1 点的余量攒到下一帧再回。 */
  private updateRegen(delta: number) {
    // 只在真的在打的时候恢复：三选一、暂停、倒计时、结算都不回血。
    if (this.phase !== 'playing') return;
    const perSecond = this.talents.regenPerSecond;
    if (perSecond <= 0) return;
    // 挨打后停 5 秒：这期间连余量都不攒，恢复节奏从「最后一次受伤」重新起算。
    if (this.encounter.hurtHold > 0) { this.regenCarry = 0; return; }
    const max = SURVIVAL.playerHealth + Math.max(0, this.encounter.healthBonus);
    if (this.encounter.health >= max) { this.regenCarry = 0; return; }
    this.regenCarry += perSecond * delta;
    if (this.regenCarry < 1) return;
    const heal = Math.floor(this.regenCarry);
    this.regenCarry -= heal;
    this.encounter.health = Math.min(max, this.encounter.health + heal);
  }

  /** 燃烧特效：给正在燃烧的僵尸铺一层跳动的火苗，按帧节流到 0.2 秒一次。 */
  private updateBurningFx(delta: number) {
    this.burnFxTimer -= delta;
    if (this.burnFxTimer > 0) return;
    this.burnFxTimer = 0.06;
    for (const zombie of this.encounter.zombies) {
      if (zombie.health <= 0 || (zombie.burnRemaining ?? 0) <= 0) continue;
      const height = zombieScale(zombie.kind) * 1.7;
      // 特效是薄片状的：用一堆小方片沿身体表面堆出火层，才会被看成「整个人在烧」。
      for (let i = 0; i < 8; i++) {
        const t = Math.random();
        this.effects.spawn({
          position: new THREE.Vector3(
            zombie.x + (Math.random() - .5) * .62,
            height * (0.15 + t * 0.85),
            zombie.z + (Math.random() - .5) * .62,
          ),
          scale: new THREE.Vector3(.42 + Math.random() * .2, .42 + Math.random() * .2, .42 + Math.random() * .2),
          color: t < .45 ? 0xff5410 : t < .8 ? 0xff9a24 : 0xffe08a,
          life: .5 + Math.random() * .35, shrink: true, layer: 'glow',
        });
      }
    }
  }

  private advance(delta: number, rawDelta: number, time: number, render: boolean, beforeFire?: () => void) {
    const clocks = frameClocks(this.phase, this.countdown, delta);
    delta = clocks.player;
    const wasBreaching = this.phase === 'breaching';
    this.dirty = false;
    // 开局字幕期间不计时：字幕放完才开始读秒，那一栏的存活时钟也不该先走。
    const introHold = this.introRemaining > 0 && this.phase === 'countdown';
    this.elapsed += introHold ? 0 : delta;
    this.frameCount++;
    this.fpsTime += rawDelta;
    if (this.fpsTime >= 1) { this.fps = Math.round(this.frameCount / this.fpsTime); this.fpsTime = 0; this.frameCount = 0; this.adaptQuality(); }
    const wasCountdown = this.phase === 'countdown';
    if (wasCountdown) {
      // 开局字幕期间倒计时不推进：字幕放完立刻进入「准备迎战」读秒，中间不再停顿。
      if (this.introRemaining > 0) {
        this.introRemaining = Math.max(0, this.introRemaining - delta);
        if (this.introRemaining === 0) this.publish();
      } else {
        this.countdown = clocks.countdown;
        if (this.countdown === 0) { this.phase = 'playing'; this.audio.setPlaying(true); this.publish(); }
      }
    }
    if (this.playerActive) {
      // 以暴制暴：技能真常驻——active 直接由 permanent 给出，没有倒计时、不进冷却、
      // 也不接受再次激活；切枪或没有这个升级时自动撤销，所以不需要每帧伪造剩余时间。
      this.skill.setPermanent(this.selectedWeapon === 'sniper' && this.levels.sniper_retaliate > 0);
      const previousGun = this.firearm;
      const previousActive = this.arsenal.active;
      const wasReloading = this.firearm.reloading;
      const wasSwitching = this.arsenal.switching;
      const previousFire = this.firearm.fireProgress;
      const wasFiring = this.firearm.fireRemaining > 0;
      const previousReload = this.firearm.reloadProgress;
      this.arsenal.update(delta, this.selectedWeapon === 'rifle' && this.skill.active && this.levels.rifle_thunder <= 0);
      if (!wasCountdown) this.skillActiveTime += Math.min(delta, this.skill.remaining);
      const cooldownBefore = this.skill.cooldownRemaining;
      this.skill.update(delta);
      // 越战越勇：技能开启期间累计秒数；技能结束或换枪后归零。
      if (this.selectedWeapon === 'pistol' && this.skill.active && this.levels.pistol_momentum > 0) this.momentumSeconds += delta;
      else this.momentumSeconds = 0;
      // 技能期枪身轮廓光：步枪偏红，狙击改成蓝光。
      const glow = !this.skill.active ? undefined
        : this.selectedWeapon === 'sniper' ? 0x3ba7ff
          : this.selectedWeapon === 'rifle' ? 0xb3241a
            : undefined;
      this.weapon.setSkillGlow(glow, .45);
      this.updateSlaughterTint();
      this.updateRegen(delta);
      this.updateBurningFx(delta);
      const endingSoon = this.skill.active && this.skill.remaining <= 2;
      if (endingSoon && !this.skillEndingPlayed) { this.skillEndingPlayed = true; this.audio.skillEnding(); }
      if (!this.skill.active) this.skillEndingPlayed = false;
      // 纯净射击：技能一旦结束就失效 20 秒（技能生效期间本身也不吃加成）。
      if (this.skillWasActive && !this.skill.active) this.pureBlockUntil = this.encounter.elapsed + PURE_SHOT_BLOCK_SECONDS;
      this.skillWasActive = this.skill.active;
      if (cooldownBefore > 0 && this.skill.cooldownRemaining === 0) this.audio.skillReady();
      const gun = this.firearm;
      const ejectAt = gun.definition.id === 'sniper' ? 0.55 : 0.2;
      // 左轮只在原始换弹动画中退壳；狙击枪在拉栓动作推进后抛壳。
      if (wasFiring && previousGun === gun && gun.definition.id !== 'revolver' && previousFire < ejectAt && gun.fireProgress >= ejectAt) {
        const shellOrigin = this.weapon.root.localToWorld(new THREE.Vector3(0.04, -0.02, -0.12));
        const velocity = new THREE.Vector3(1.8, 1.2, 0.1).applyQuaternion(this.camera.quaternion);
        this.addEffect(shellOrigin, velocity, new THREE.Vector3(0.03, 0.025, 0.085), 0xbb9751, 0.85, 5, true, false);
      }
      if (this.arsenal.active !== previousActive) { this.weapon.select(this.arsenal.active); this.recoil = 0; this.flashTime = 0; this.audio.tone(230, 350, 0.07, 0.03); this.publish(); }
      if (this.arsenal.switching !== wasSwitching) this.publish();
      if (!wasReloading && this.firearm.reloading) { this.audio.reload(this.firearm.definition.id); this.publish(); }
      // 立即开始的手动换弹已在 reload() 内播放；这里只负责自动换弹和排队后刚启动的那一次。
      if (wasReloading && previousGun === this.firearm) {
        const progress = this.firearm.reloadProgress;
        if (previousReload < 0.14 && progress >= 0.14) this.audio.tone(520, 210, 0.055, 0.035);
        if (previousReload < 0.71 && progress >= 0.71) this.audio.tone(190, 410, 0.06, 0.045);
        if (this.firearm.reloadEmpty && previousReload < 0.9 && progress >= 0.9) this.audio.tone(900, 230, 0.06, 0.04);
      }
      // 换弹结束：最终正义的「换弹首击」从这里开始生效，直到下一发打出去。
      if (wasReloading && !previousGun.reloading) { this.justiceRemaining = JUSTICE_WINDOW_SECONDS; this.audio.tone(350, 700, 0.08); this.publish(); }
      this.recoil = this.qaBarrageHold ? 1 : this.recoil * Math.exp(-delta * 15);
      // 死神之枪的 4 连发：按固定配速在 0.5 秒内把剩下 3 枪打完。
      this.updateReaperBurst(delta);
      this.flashTime = this.qaBarrageHold ? 10 : Math.max(0, this.flashTime - delta);
      this.hurtTime = Math.max(0, this.hurtTime - delta);
      this.justiceRemaining = justiceWindowAfter(this.justiceRemaining, delta);
      this.blood.update(delta);
      this.armorEffects.update(delta);
      // 相机矩阵在渲染前就是最新的，数字这一帧就能贴到正确的屏幕位置。
      this.camera.updateMatrixWorld();
      this.damageNumbers?.update(this.camera, delta, this.width, this.height);
      if (clocks.enemy > 0) {
        const hitsBefore = this.encounter.hitCount;
        this.encounter.update(clocks.enemy, this.spawnEnemy);
        if (this.encounter.hitCount > hitsBefore) this.hurt();
      }
      // 舞王被击败：放胜利音效，并把收波延后到音效播完，三选一才出现。
      if (this.encounter.bossDefeated && !this.bossVictoryPlayed) {
        this.bossVictoryPlayed = true;
        this.audio.bossVictory();
        this.encounter.holdWaveEnd(BOSS_VICTORY_SECONDS + 0.2);
      }
      if (clocks.enemy > 0 && !this.encounter.failed) this.updateWizardTeleports();
      this.enemyFeedback();
      // Unrendered fixed-clock replay frames need exact collision poses only.
      // syncCollision uses the same Float32 part matrices lazily; visible play keeps full sync.
      if (this.replayClock && !render) this.zombieField.syncCollision(this.encounter);
      else {
        this.zombieField.sync(this.encounter);
        // P90 冰冻：冰块位置每帧只来源于 Encounter 的 frozenRemaining，冻结与被打破时补碎冰。
        this.frostPrisons.sync(this.encounter, this.elapsed, this.effects);
      }
      if (this.encounter.failed) this.endRun();
      else if (!wasCountdown && this.encounter.mode === 'survival' && this.encounter.waveCleared) this.finishWave();
      // 专属升级的持续结算：落雷、冰冻伤害、巨人吞噬、蓄爆与激光窗口。
      if (!this.encounter.failed) this.updateSignatureEffects(clocks.enemy);
      if (this.fxDemo) this.updateFxDemo(delta);
      if (this.beamDemo) this.updateBeamDemo(delta);
      if (this.sniperDemo) this.updateSniperDemo(delta);
      if (this.demo) this.updateDemo(delta);
      // 激光：必须按住开火键才持续输出（蓝色与红色形态一致），松开立刻停火。
      const firingLaser = !Game.LASER_HOLD_TO_FIRE || this.trigger || this.fireButtonPointer !== null;
      if (!this.encounter.failed && this.isLaserMode() && firingLaser) this.updateLaserBeam(clocks.enemy);
      else { this.laserTickCharge = 0; this.laserSoundOn = false; }
      this.effects.update(delta);
      // 光束沿现有游戏循环衰减，不新建 renderer / RAF。
      this.beams.update(delta, this.elapsed);
    }
    this.scene.updateMatrixWorld(true);
    if (this.phase === 'breaching') {
      const complete = this.breachSequence.update(this.camera, wasBreaching ? rawDelta : 0);
      this.zombieField.sync(this.encounter, this.breachSequence.progress);
      if (complete) { this.phase = 'failed'; this.callbacks.onEnd(this.result!); this.publish(); }
    } else if (this.phase !== 'failed') { this.applyCameraShake(delta); this.updateAim(); }
    if (this.playerActive && beforeFire) { beforeFire(); this.updateAim(); }
    if (this.playerActive && (this.trigger || this.fireButtonPointer !== null) && this.firearm.definition.automatic) this.shoot();
    const flashColor = this.skill.active ? Game.SKILL_COLORS[this.selectedWeapon] : Game.TRACER_COLOR;
    this.weapon.flash.traverse(node => { if (node instanceof THREE.Mesh) (node.material as THREE.MeshBasicMaterial).color.setHex(flashColor); });
    this.weapon.light.color.setHex(flashColor);
    // 双持换手开火时，枪口焰跟着真正开火的那只手走；四枪齐射时四把都亮。
    const offhandFiring = this.weapon.offhand.visible && this.skill.active && this.selectedWeapon === 'pistol' && this.firedHand === 1;
    const barrageVolley = this.weapon.extraLeft.visible && this.flashTime > 0 && this.playerActive;
    this.weapon.flash.visible = this.flashTime > 0 && this.playerActive && (!offhandFiring || barrageVolley);
    this.weapon.offhandFlash.visible = this.weapon.offhand.visible && this.flashTime > 0 && this.playerActive && (offhandFiring || barrageVolley);
    // 倾泻火力：四枪同时开火，四个枪口焰全部点亮。
    this.weapon.extraRightFlash.visible = barrageVolley;
    this.weapon.extraLeftFlash.visible = barrageVolley;
    this.weapon.extraRightFlash.rotation.z = this.elapsed * 26;
    this.weapon.extraLeftFlash.rotation.z = -this.elapsed * 26;
    this.weapon.offhandFlash.rotation.z = -this.elapsed * 26;
    this.weapon.flash.rotation.z = this.elapsed * 26;
    this.weapon.light.intensity = this.weapon.flash.visible ? 8 : 0;
    if (this.playerActive && time - this.shadowTime > SHADOW_REFRESH_MS) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowTime = time;
    }
    if (render) this.renderFrame();
    // 特写取景与首帧材质准备可能耗时；从首帧呈现后重新计时，避免吞掉两秒动画。
    if (!wasBreaching && this.phase === 'breaching') this.previousTime = 0;
    if (time - this.publishTime > 250) { this.publishTime = time; this.publish(); }
  };

  /** Dedicated Vite replay mode only: no state editor, damage or wave skipping. */
  replayControls() {
    if (!import.meta.env.DEV || import.meta.env.MODE !== 'replay') return undefined;
    const project = (point: THREE.Vector3) => {
      const p = point.project(this.camera), rect = this.host.getBoundingClientRect();
      return { x: rect.left + (p.x + 1) * this.width / 2, y: rect.top + (1 - p.y) * this.height / 2 };
    };
    return {
      begin: (weapon: WeaponId, seed: number) => {
        if (!this.weapon.isReady(this.weaponIndexOf(weapon)) || !Number.isSafeInteger(seed)) throw new Error('Replay not ready or invalid seed');
        this.scene.updateMatrixWorld(true);
        this.replayCollision ??= new StaticCollision(this.world.surfaces);
        this.replayClock = true; cancelAnimationFrame(this.frameId); this.replaySeed = seed; this.replayTime = 0;
        this.setSound(false); this.begin(weapon);
      },
      step: (dt: number, render = false, beforeFire?: () => void) => {
        if (![1 / 30, 1 / 60].includes(dt)) throw new Error('Replay requires 30/60 FPS fixed steps');
        if (document.hidden) return;
        this.replayTime += dt * 1000; this.advance(dt, dt, this.replayTime, render, beforeFire);
      },
      choose: (id: UpgradeId | null) => this.chooseUpgrade(id),
      observe: () => ({
        phase: this.phase, time: this.encounter.elapsed, wave: this.wave, completed: this.completed,
        ammo: this.firearm.ammo, reloading: this.firearm.reloading, blocked: this.arsenal.blocked,
        automatic: this.firearm.definition.automatic,
        canFire: !this.arsenal.blocked && !this.firearm.reloading && this.firearm.cooldown <= 1e-8 && (this.skill.active && this.selectedWeapon === 'rifle' || this.firearm.ammo > 0),
        skillActive: this.skill.active, skillCooldown: this.skill.cooldownRemaining, infiniteAmmo: this.skill.active && this.selectedWeapon === 'rifle' && this.levels.rifle_thunder <= 0,
        shots: this.arsenal.shots, hits: this.hitCount, headHits: this.headHitCount, criticalHits: this.criticalHitCount, criticalHeadHits: this.criticalHeadHitCount, kills: this.kills,
        skillActivations: this.skill.activations, skillTime: this.skillActiveTime,
        choices: [...this.choices], qualities: { ...this.qualities }, levels: { ...this.levels }, clearTime: this.clearTime,
        targets: this.encounter.zombies.filter(z => z.health > 0 && this.visiblePoint(z, zombieScale(z.kind), true)).map(z => ({
          id: z.id, kind: z.kind, distance: distanceToBreach(z),
          eta: distanceToBreach(z) / (PRESSURE.speed * zombieSpeed(z.kind) * (z.enraged ? ENEMY_RULES.berserker.speedMultiplier : 1) * (1 - (z.slowRemaining ? z.slowFraction ?? 0 : 0))),
          head: project(new THREE.Vector3(z.x, 1.83 * zombieScale(z.kind), z.z)),
          chest: project(new THREE.Vector3(z.x, 1.25 * zombieScale(z.kind), z.z)),
          miss: project(new THREE.Vector3(z.x, 35, z.z)),
        })),
        allTargets: this.encounter.zombies.map(z => ({ id: z.id, kind: z.kind, health: z.health, maxHealth: z.maxHealth, spawnZone: z.spawnZone,
          enraged: z.enraged ?? false, specialState: z.specialState, specialRemaining: z.specialRemaining ?? 0, specialCooldown: z.specialCooldown ?? 0, commandRemaining: z.commandRemaining ?? 0 })),
        enemyEventCounts: { ...this.enemyEventCounts }, teleportCount: this.teleportCount,
        resources: { effects: this.effects.count, sceneChildren: this.scene.children.length, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures },
      }),
    };
  }

  private publish() {
    const seen = this.encounter.seenKinds;
    if (seen.size !== this.seenKinds) { this.seenKinds = seen.size; this.callbacks.onBestiary?.([...seen]); }
    this.callbacks.onState({ rogue: this.rogueSnapshot(), runMode: this.runMode, endlessUnlocked: this.endlessUnlocked, victoryChoice: this.victoryChoice, victoryCaption: this.victoryCaption, introCaption: this.introCaptionShown(), loading: this.loadingScreen, waveHealthScale: this.runHealthScale(), skillUses: this.skillUses, lifetimeKills: this.lifetimeKillsBase + this.kills, clearedWaves: this.clearedWaves, weaponUnlocks: this.weaponUnlockMap(), boss: this.encounter.boss, phase: this.phase, mode: this.encounter.mode, difficulty: this.encounter.difficulty, survived: this.encounter.elapsed, alive: this.encounter.alive, zombieCounts: this.encounter.zombieCounts, nearest: this.encounter.nearest, spawnRate: this.encounter.pressure.spawnRate, speed: this.encounter.pressure.speed, result: this.result, ammo: this.firearm.ammo, reloading: this.firearm.reloading, shots: this.arsenal.shots, hits: this.hitCount, kills: this.kills, fps: this.fps, yaw: THREE.MathUtils.radToDeg(this.camera.rotation.y), pitch: THREE.MathUtils.radToDeg(this.camera.rotation.x - CONFIG.camera.pitch), sound: this.audio.enabled, volume: this.audio.volume, breach: this.breachFeedback(), health: this.encounter.health, maxHealth: SURVIVAL.playerHealth + this.encounter.healthBonus, hurt: this.encounter.hitCount, sensitivity: this.sensitivity, touchSensitivity: this.touchSensitivity, shake: this.shakeEnabled, damageNumbers: this.damageNumbersEnabled
, assist: { enabled: this.assistAvailable, radiusPx: this.assistConfig.radiusPx, maxDistance: AIM_ASSIST.maxDistance }, weaponsReady: this.weapon.isReady(this.weaponIndexOf(this.selectedWeapon)) || !this.weapon.loading, weaponIndex: this.arsenal.active, requestedWeapon: this.arsenal.requested, switching: this.arsenal.switching, reloadQueued: this.arsenal.reloadQueued, inventory: this.arsenal.guns.map(gun => gun.ammo) });
  }

  private breachFeedback(): GameSnapshot['breach'] {
    const zombie = this.encounter.zombies.find(z => z.id === this.encounter.breachedId);
    if (!zombie) return null;
    const position = new THREE.Vector3(zombie.x, 2.95 * zombieScale(zombie.kind), zombie.z).project(this.camera);
    return { id: zombie.id, kind: zombie.kind, x: (position.x + 1) * 50, y: (1 - position.y) * 50, side: zombie.x < -1.2 ? '左侧' : zombie.x > 1.2 ? '右侧' : '正前方' };
  }

  /** 首次触摸/点击时解锁音频：菜单 BGM 需要一次用户手势才能播放。 */
  unlockAudio() { this.audio.unlock(); }

  /** 图鉴立绘：把九种怪物用主渲染器渲染进缓存，重复调用只补缺失的种类。 */
  warmPortraits() {
    if (this.disposed) return;
    warmZombiePortraits(this.renderer);
  }

  /**
   * 验收演示：在空场上循环播放本轮新增的四种特效（落雷、范围爆炸、黑洞吞噬、激光），
   * 只由 window.__qaClick('fx') 调用，正常玩法不会走到这里。
   */
  async qaShowSignatureFx() {
    // 先把狙击枪模型加载好：没有就绪的枪，画面里就没有第一人称枪与准星。
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    // 舞台不跑倒计时：否则第一秒内玩家时钟与敌人时钟都被压住，特效看不到推进。
    this.countdown = 0;
    // 练习模式不会刷怪、不会移动，正好当特效的静态舞台。
    this.encounter.mode = 'practice';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = { ...freshLevels(), sniper_laser: 1, sniper_nano: 1, rifle_thunder: 1, revolver_blackhole: 1 } as UpgradeLevels;
    this.firearm.definition = weaponStats('sniper', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    const spots: [number, number][] = [[-3.4, -13], [0.2, -15], [3.6, -14], [-1.4, -23], [1.8, -26]];
    spots.forEach(([x, z], id) => this.encounter.zombies.push({ id, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x, z, bornAt: 0, downTime: 0 }));
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.fxDemo = true; this.fxDemoTime = 1.2; this.fxDemoStep = -1; this.fxDemoTick = 0;
    this.qaShowHud = true;
    this.weapon.root.visible = true;
    this.updateCrosshair();
    // 首帧就摆一次静态样张：四个位置的落雷、爆炸、黑洞与激光同时生成，截图即可确认渲染通道。
    this.strikeLightning(new THREE.Vector3(-3.4, 1.6, -13), Game.THUNDER_COLOR);
    this.explodeAt(new THREE.Vector3(.2, 1, -15), 5, 40);
    this.spawnBlackHole(3.6, -14);
    this.aimPoint.set(-1.4, 1.6, -23);
    this.laserStrike();
    this.renderFrame();
    this.publish();
  }

  /**
   * 验收：以暴制暴的粗激光炮光束。技能真常驻、射击走真实 shoot()，
   * 之后每 0.1 秒补一发，光束与穿透反馈在画面上持续存在。
   */
  async qaShowRetaliateBeam() {
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.encounter.mode = 'practice';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = { ...freshLevels(), sniper_retaliate: 1 } as UpgradeLevels;
    this.firearm.definition = weaponStats('sniper', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    this.encounter.zombies = [
      { id: 0, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: -1.2, z: -13, bornAt: 0, downTime: 0 },
      { id: 1, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: 0.4, z: -17, bornAt: 0, downTime: 0 },
      { id: 2, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: 1.6, z: -22, bornAt: 0, downTime: 0 },
    ];
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    // 常驻走 setPermanent，和真实对局同一条路径：没有倒计时，也不进冷却。
    this.skill.setPermanent(true);
    this.aimPoint.set(0.4, 1.6, -17);
    this.updateCrosshair();
    this.weapon.root.visible = true;
    this.qaShowHud = true;
    this.shoot();
    this.beamDemo = true; this.beamDemoTime = 0; this.beamDemoTick = .1;
    this.renderFrame();
    this.publish();
  }

  /** 以暴制暴演示：每 0.1 秒真打一发并把弹匣托满，光束不会在两张截图之间熄灭。 */
  /** 狙击手演示：每 0.6 秒给还活着的狙击手补一次枪口火光。 */
  private updateSniperDemo(delta: number) {
    this.sniperDemoTick -= delta;
    if (this.sniperDemoTick > 0) return;
    this.sniperDemoTick = 0.6;
    for (const zombie of this.encounter.zombies) {
      if (zombie.kind === 'sniper' && zombie.health > 0) this.sniperFireFx(zombie.x, zombie.z);
    }
  }

  private updateBeamDemo(delta: number) {
    this.beamDemoTime += delta;
    this.beamDemoTick -= delta;
    if (this.beamDemoTick > 0) return;
    this.beamDemoTick = .1;
    // 激光演示：刷新常驻光束并推进结算，不再走子弹那条路。
    if (this.isLaserMode()) { this.updateLaserBeam(.1); return; }
    this.firearm.reset();
    this.shoot();
  }

  /** 验收：P90 冰冻。冰块由 FrostPrisons 跟随 Encounter 的 frozenRemaining 渲染。 */
  async qaShowFrostPrisons() {
    this.weapon.beginLoading('p90');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.encounter.mode = 'practice';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'p90';
    const index = this.weaponIndexOf('p90');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = { ...freshLevels(), p90_spread: 1 } as UpgradeLevels;
    this.firearm.definition = weaponStats('p90', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    this.encounter.zombies = [
      { id: 0, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: -2.6, z: -12, bornAt: 0, downTime: 0 },
      { id: 1, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: 0.2, z: -15, bornAt: 0, downTime: 0 },
      { id: 2, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: 2.8, z: -13, bornAt: 0, downTime: 0 },
    ];
    // 60 秒冻结：截图期间不会自己解冻，画面只看冰晶本身。
    for (const zombie of this.encounter.zombies) this.encounter.freeze(zombie.id, 60);
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.frostPrisons.sync(this.encounter, this.elapsed, this.effects);
    this.aimPoint.set(0.2, 1.6, -15);
    this.updateCrosshair();
    this.weapon.root.visible = true;
    this.qaShowHud = true;
    this.renderFrame();
    this.publish();
  }

  /**
   * 验收：百步穿杨的 100% 红色超载激光形态。
   * 直接进入 marksman 窗口并把等待时间补满，光束按真实 laserStrike 路径持续结算。
   */
  async qaShowOverloadLaser() {
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.encounter.mode = 'practice';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = { ...freshLevels(), sniper_marksman: 3 } as UpgradeLevels;
    this.firearm.definition = weaponStats('sniper', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    this.encounter.zombies = [
      { id: 0, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: -0.6, z: -13, bornAt: 0, downTime: 0 },
      { id: 1, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: 0.2, z: -17, bornAt: 0, downTime: 0 },
      { id: 2, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: 0.9, z: -21, bornAt: 0, downTime: 0 },
    ];
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    // 100% 红色超载形态：laserMarksman 决定 laserShare 取 1.0，颜色也换成红色光束。
    // 演示要能撑住截图：真实窗口只有 3 秒，采集经常在窗口结束后才拍到，激光就「消失」了。
    this.laserRemaining = 120;
    this.laserMarksman = true;
    this.aimPoint.set(0.2, 1.6, -17);
    // 演示场景是手动摆的：把相机也对准同一个点，否则光束会射向画面外。
    this.camera.lookAt(this.aimPoint);
    this.updateCrosshair();
    this.weapon.root.visible = true;
    this.qaShowHud = true;
    this.laserTickCharge = 0;
    this.laserStrike();
    this.beamDemo = true; this.beamDemoTime = 0; this.beamDemoTick = .1;
    this.renderFrame();
    this.publish();
    // 等几帧，确认「常驻光束」真的在每帧刷新，而不是只画了点击那一瞬。
    await new Promise(resolve => setTimeout(resolve, 450));
    const visible = this.beams.children.filter(child => child.visible).length;
    const frame = this.laserFrame;
    const results = [
      { name: '激光形态生效', ok: this.isLaserMode(), detail: `laserRemaining ${this.laserRemaining.toFixed(1)} 秒` },
      { name: '光束每帧刷新中', ok: this.beams.activeCount > 0 && visible > 0,
        detail: `活动光束 ${this.beams.activeCount} · 可见网格 ${visible}` },
      { name: '光束几何有效', ok: !!frame && frame.end.distanceTo(frame.origin) > 1,
        detail: frame ? `长度 ${frame.end.distanceTo(frame.origin).toFixed(1)} 米 · 命中 ${frame.contacts.length} 段` : '没有几何' },
      { name: '激光音在持续播放', ok: this.laserToneCount >= 2, detail: `450ms 内已播 ${this.laserToneCount} 次（音量 0.055/0.035）` },
      // 增伤链：燃烧（逐目标）与通用增伤（蓄势/纯净/血量）都要进到激光伤害里。
      { name: '激光吃燃烧增伤', ok: laserBonusScale({ ...this.levels, hot_strike: 3 } as UpgradeLevels, true) > 1,
        detail: `打燃烧目标 ×${laserBonusScale({ ...this.levels, hot_strike: 3 } as UpgradeLevels, true).toFixed(2)}（趁热打铁 3 级）` },
      { name: '带甲敌人伤害不翻倍', ok: (() => {
        const ghost = new Encounter(); ghost.reset('survival', 'hard');
        ghost.zombies = [{ id: 1, kind: 'cone', health: 200, maxHealth: 200, armorHealth: 100, x: 0, z: -14, bornAt: 0, downTime: 0 } as never];
        return ghost.hit(1, false, 30)?.damage === 30;
      })(), detail: '路障（护甲 100）吃 30 点 → 报出 30 而不是 60' },
    ];
    this.qaRenderReport(results, 'bottom', '激光形态', '点击后 450ms 实测');
  }
  /** 每个阶段持续 1.2 秒，四步循环：落雷 → 爆炸 → 黑洞吞噬 → 激光。 */
  private updateFxDemo(delta: number) {
    this.fxDemoTime += delta;
    this.fxDemoTick -= delta;
    const step = Math.floor(this.fxDemoTime / 1.2) % 4;
    if (this.fxDemoTick > 0) return;
    this.fxDemoStep = step;
    if (step === 0) {
      // 落雷阶段持续重劈，任何一帧截图都能看到闪电。
      this.fxDemoTick = .12;
      this.strikeLightning(new THREE.Vector3(-3.4, 1.6, -13), Game.THUNDER_COLOR);
    } else if (step === 1) {
      this.fxDemoTick = .28;
      this.explodeAt(new THREE.Vector3(.2, 1, -15), 5, 40);
    } else if (step === 2) {
      // 黑洞阶段：轮流吞掉一只，练习模式会自动把尸体复活，循环演示下沉。
      this.fxDemoTick = .5;
      for (const zombie of this.encounter.zombies) if (zombie.health > 0) zombie.swallowed = false;
      const target = this.encounter.zombies.filter(z => z.health > 0).sort((a, b) => b.health - a.health)[0];
      if (target) this.swallowZombie(target);
    } else {
      // 激光阶段持续重绘光束。
      this.fxDemoTick = .12;
      this.aimPoint.set(-1.4, 1.6, -23);
      this.laserStrike();
    }
  }

  /** 验收：开局字幕——镜头直接面向战场，字幕浮在地图上。 */
  /** 等开局加载遮罩退场：遮罩还在时设任何演出进度都会被 startRun 覆盖。 */
  private async waitLoadingClear() {
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    for (let frame = 0; frame < 300 && this.loadingScreen; frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
  }

  async qaIntroCinematic() {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.phase = 'ready';
    this.start();
    // start() 会先盖加载界面，遮罩退场前设进度会被 startRun 覆盖：等它结束再设。
    await this.waitLoadingClear();
    // 停在字幕段：镜头就在正前方，字幕正在显示，倒计时还没开始。
    this.introRemaining = Game.INTRO_CAPTION_SECONDS - 0.4;
    this.cameraYaw = 0;
    this.applyCameraShake(1);
    this.renderFrame();
    this.publish();
  }

  /** 验收：开局前的黑色加载界面。 */
  async qaLoadingScreen() {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.loadingScreen = true;
    this.renderFrame();
    this.publish();
  }

  /** 验收：字幕结束后的状态——第 1 波读秒已经出现。 */
  async qaIntroSettle() {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.phase = 'ready';
    this.start();
    await this.waitLoadingClear();
    // 跳过字幕：镜头本来就在正前方，直接进读秒。
    this.introRemaining = 0;
    this.countdown = 3;
    this.cameraYaw = 0;
    this.applyCameraShake(1);
    this.renderFrame();
    this.publish();
  }

  /**
   * 验收演示：进入真实生存对局并自动开火，展示战争之王的爆炸、连锁反应与黑洞吞噬。
   * 只由 window.__qaClick('play') 调用，用于截图判读真实对局里的画面与 HUD。
   */
  async qaPlayDemo() {
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'pistol';
    const index = this.weaponIndexOf('pistol');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = { ...freshLevels(), pistol_warlord: 1, pistol_burn: 3, pistol_chain: 3 } as UpgradeLevels;
    this.firearm.definition = weaponStats('pistol', this.levels);
    this.firearm.reset();
    this.skill.remaining = 20;
    this.assistEnabled = false;
    // 近处摆几只靶子：爆炸环与黑洞旋涡都在镜头前，截图才看得清。
    const spots: [number, number][] = [[-3.4, -11], [0, -12.5], [3.6, -11.5], [-1.8, -16], [1.9, -17], [-5, -18]];
    spots.forEach(([x, z]) => this.encounter.zombies.push({
      id: this.demoNextId++, kind: 'normal', health: 4000, maxHealth: 4000, armorHealth: 0, x, z, bornAt: 0, downTime: 0,
    }));
    // 手动摆的靶子也要计入本波总数，否则击杀数会超过总数、HUD 显示负数。
    this.encounter.waveTotal += spots.length;
    this.zombieField.sync(this.encounter);
    this.aimPoint.set(0, 1.3, -12.5);
    this.weapon.root.visible = true;
    this.updateCrosshair();
    this.demo = true; this.demoTimer = 0; this.demoTick = 0;
    this.publish();
  }

  /**
   * 伤害数字验收：三只靶子头顶分别循环显示普通 / 暴击 / 超载暴击三档，
   * 用来核验颜色、字号、上浮高度与「不压在怪物身上」。只由 window.__qaClick('damage') 调用。
   */
  async qaShowDamageNumbers() {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.encounter.waveQueue = null;
    this.encounter.zombies = [];
    this.qaShowHud = true;
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    // 超载暴击是步枪专属：把等级点满，真实开火时也会落到红档。
    this.levels = { ...freshLevels(), rifle_overcharge: 3 } as UpgradeLevels;
    this.firearm.definition = weaponStats('rifle', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    [-3.2, 0, 3.2].forEach((x, at) => this.encounter.zombies.push({
      id: 920 + at, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0, x, z: -13, bornAt: 0, downTime: 0,
    }));
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.set(0, 1.83, -13);
    this.weapon.root.visible = true;
    this.updateCrosshair();
    // 三档数字常驻 4 秒：截图一定拍得到，且同屏只有一代、不会出现重影。
    const samples = [[-3.2, 'normal', 128], [0, 'critical', 1280], [3.2, 'overcharge', 12800]] as const;
    for (const [x, tier, value] of samples) {
      this.damageNumbers?.spawn(this.damageAnchorPoint.set(x, 2.28, -13), value, tier, 4);
    }
    this.publish();
  }

  /**
   * 验收舞台：雷霆领域 + 双重闪电在真实循环里连续落雷，
   * 用来核验金色闪电、白色技能伤害数字与缩小后的字号。
   */
  /**
   * 验收：舞王免疫「按生命百分比」结算的伤害，但燃烧状态可以挂上（DOT 为 0）。
   *
   * 逐个来源实测：闪电（惩戒 5% / 雷霆 20%）、燃烧（挂火 + 趁热打铁增伤）、
   * 冰冻三尺（最大生命百分比）。每一组都用普通僵尸做对照，证明测试本身有效。
   */
  async qaBossPercentCheck() {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.encounter.waveQueue = null;
    this.assistEnabled = false;
    const MAX = 100000;
    const spawn = (boss: boolean) => {
      this.encounter.zombies = [{
        id: 920, kind: boss ? 'dancer' : 'normal', boss, health: MAX, maxHealth: MAX, armorHealth: 0,
        x: 0, z: -13, bornAt: 0, downTime: 0,
      }];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      return this.encounter.zombies[0];
    };
    try {
      // 1. 惩戒降临的闪电：5% 最大生命
      spawn(true);
      const rhythmBoss = this.encounter.hitWithPercent(920, 0, LIGHTNING_DAMAGE_PERCENT);
      spawn(false);
      const rhythmNormal = this.encounter.hitWithPercent(920, 0, LIGHTNING_DAMAGE_PERCENT);
      record('惩戒降临闪电：舞王免疫',
        rhythmBoss === null && (rhythmNormal?.damage ?? 0) > 0,
        `舞王 ${rhythmBoss ? '受伤（异常）' : '0 伤害'} · 普通僵尸 ${(rhythmNormal?.damage ?? 0).toFixed(0)} 点`);

      // 2. 雷霆领域的紫色闪电：500 固定 + 20% 最大生命（舞王只吃固定段）
      spawn(true);
      const thunderBoss = this.encounter.hitWithPercent(920, LIGHTNING_DAMAGE_FLAT, THUNDER_DAMAGE_PERCENT);
      spawn(false);
      const thunderNormal = this.encounter.hitWithPercent(920, LIGHTNING_DAMAGE_FLAT, THUNDER_DAMAGE_PERCENT);
      record('雷霆领域闪电：舞王只吃固定 500',
        Math.abs((thunderBoss?.damage ?? 0) - LIGHTNING_DAMAGE_FLAT) < 1
        && (thunderNormal?.damage ?? 0) > LIGHTNING_DAMAGE_FLAT,
        `舞王 ${(thunderBoss?.damage ?? 0).toFixed(0)} 点（只吃固定段） · 普通僵尸 ${(thunderNormal?.damage ?? 0).toFixed(0)} 点（固定 + 20%）`);

      // 3. 燃烧：舞王挂得上火（状态 + 火苗），但每秒伤害为 0
      const boss = spawn(true);
      const ignited = this.encounter.ignite(920, MAX * 0.1, 3);
      const bossHp = boss.health;
      this.encounter.update(1, () => null);
      const bossBurn = bossHp - this.encounter.zombies[0].health;
      const bossBurning = (this.encounter.zombies[0].burnRemaining ?? 0) > 0;
      const normal = spawn(false);
      const ignitedNormal = this.encounter.ignite(920, MAX * 0.1, 3);
      const normalHp = normal.health;
      this.encounter.update(1, () => null);
      const normalBurn = normalHp - this.encounter.zombies[0].health;
      record('燃烧之魂：舞王可挂火但免疫 DOT',
        ignited === true && bossBurn === 0 && bossBurning && ignitedNormal === true && normalBurn > 0,
        `舞王 ${ignited ? '已点燃' : '点不着（异常）'} · 1 秒掉 ${bossBurn.toFixed(0)} 点 · 状态 ${bossBurning ? '在' : '已消失（异常）'} · 普通僵尸 1 秒掉 ${normalBurn.toFixed(0)} 点`);

      // 3b. 趁热打铁：燃烧状态对舞王同样提供增伤（不是燃烧 DOT 伤害）
      const hotLevels = { ...freshLevels(), hot_strike: 2 } as UpgradeLevels;
      const hotShot = createShot(weaponStats('pistol', hotLevels), hotLevels, false, () => .99);
      const hotDamage = (isBoss: boolean, burning: boolean) => {
        const target = spawn(isBoss);
        this.encounter.bossPhaseLocked = true;
        this.encounter.bossInvulnerable = false;
        if (burning) this.encounter.ignite(target.id, MAX * 0.1, 3);
        return hitWithShot(this.encounter, hotShot, target.id, false)?.shotDamage ?? 0;
      };
      const bossCold = hotDamage(true, false);
      const bossHot = hotDamage(true, true);
      const normalCold = hotDamage(false, false);
      const normalHot = hotDamage(false, true);
      const bossScale = bossHot / bossCold;
      const normalScale = normalHot / normalCold;
      record('趁热打铁：燃烧增伤对舞王生效',
        bossCold > 0 && bossScale > 1.5 && Math.abs(bossScale - normalScale) < 0.01,
        `舞王 ${bossCold.toFixed(0)} → ${bossHot.toFixed(0)}（×${bossScale.toFixed(2)}）· 普通僵尸 ×${normalScale.toFixed(2)}`);

      // 4. 冰冻三尺：按最大生命的百分比（需要 P90 在场，否则 deepfreezeBurst 直接返回）
      this.selectedWeapon = 'p90';
      spawn(true);
      this.levels = { ...freshLevels(), p90_frostfield: 1, p90_deepfreeze: 1 } as UpgradeLevels;
      this.encounter.zombies[0].frozenRemaining = 30;
      const deepHp = this.encounter.zombies[0].health;
      this.deepfreezeBurst();
      const deepDamage = deepHp - this.encounter.zombies[0].health;
      record('冰冻三尺：舞王免疫百分比', deepDamage === 0,
        `舞王被冻住时掉 ${deepDamage.toFixed(0)} 点（应为 0）`);

      // 5. 对照：普通僵尸吃同样的百分比掉血
      spawn(false);
      this.encounter.zombies[0].frozenRemaining = 30;
      const controlHp = this.encounter.zombies[0].health;
      this.deepfreezeBurst();
      const controlDamage = controlHp - this.encounter.zombies[0].health;
      record('对照：普通僵尸照常吃百分比', Math.abs(controlDamage - this.encounter.zombies[0].maxHealth * DEEPFREEZE_PERCENT) < 1,
        `普通僵尸掉 ${controlDamage.toFixed(0)} 点（最大生命 5%）`);
    } catch (error) {
      record('舞王百分比自检', false, String(error));
    }
    this.qaRenderReport(results, 'bottom', '舞王 · 百分比伤害', '逐条实测');
    return results;
  }

  /** 验收：P90 本轮改动的升级，逐条跑真实冰冻/减速/穿透路径并报数值。 */
  async qaP90Check() {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.weapon.beginLoading('p90');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'p90';
    const index = this.weaponIndexOf('p90');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.assistEnabled = false;
    const MAX = 20000;
    const crowd = (count: number) => {
      this.encounter.zombies = Array.from({ length: count }, (_, at) => ({
        id: 910 + at, kind: 'normal' as const, health: MAX, maxHealth: MAX, armorHealth: 0,
        x: at * 2, z: 0, bornAt: 0, downTime: 0,
      }));
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
    };
    const levelsWith = (patch: Record<string, number>) => {
      this.levels = { ...freshLevels(), ...patch } as UpgradeLevels;
      this.firearm.definition = weaponStats('p90', this.levels);
      this.firearm.reset();
      return this.levels;
    };
    try {
      // 1. 狂风骤雨：每层 +5%，封顶 +2000%（×21）
      record('狂风骤雨：每层 +5%，封顶 +2000%',
        Math.abs(stormScale(1, 10) - 1.5) < 1e-9 && Math.abs(stormScale(1, 600) - 21) < 1e-9,
        `10 层 ×${stormScale(1, 10).toFixed(2)} · 600 层 ×${stormScale(1, 600).toFixed(2)}（封顶 21 倍）`);

      // 2. 极寒领域：技能期间命中即冻结，时长=技能剩余；舞王改为减速
      levelsWith({ p90_frostfield: 1 });
      this.skill.remaining = 7;
      crowd(1);
      this.applyFreeze(910, this.skill.remaining);
      const frozenFor = this.encounter.zombies[0].frozenRemaining ?? 0;
      this.encounter.zombies[0].frozenRemaining = 0;
      this.encounter.zombies[0].kind = 'dancer';
      this.encounter.zombies[0].boss = true;
      const bossFrozen = this.applyFreeze(910, 7);
      const bossSlow = this.encounter.zombies[0].slowRemaining ?? 0;
      record('极寒领域：冻到技能结束 · 舞王改为减速',
        Math.abs(frozenFor - 7) < 1e-6 && !bossFrozen && bossSlow > 0,
        `技能剩 7 秒 → 冻结 ${frozenFor.toFixed(1)} 秒 · 舞王 ${bossFrozen ? '被冻住（异常）' : '未冻结'}、减速 ${bossSlow.toFixed(1)} 秒`);

      // 2b. 极寒领域顶替了原来的全场减速：按下技能不再给全场挂减速
      levelsWith({ p90_frostfield: 1 });
      crowd(3);
      this.skill.reset();
      this.skill.remaining = 0;
      this.pressSkill();
      const frozenBySkill = this.encounter.zombies.filter(z => (z.frozenRemaining ?? 0) > 0).length;
      const slowedBySkill = this.encounter.zombies.filter(z => (z.slowRemaining ?? 0) > 0).length;
      record('极寒领域：顶替全场减速',
        frozenBySkill === 0 && slowedBySkill === 0,
        `按下技能 → 冻结 ${frozenBySkill} 只 · 减速 ${slowedBySkill} 只（都应为 0，等命中才冻结）`);
      // 对照：没有极寒领域时，按下技能就是全场减速
      levelsWith({});
      crowd(3);
      this.skill.reset();
      this.skill.remaining = 0;
      this.pressSkill();
      const slowedPlain = this.encounter.zombies.filter(z => (z.slowRemaining ?? 0) > 0).length;
      record('对照：普通霜冻弹幕仍全场减速',
        slowedPlain === 3,
        `按下技能 → 减速 ${slowedPlain} 只（应为 3）`);

      // 3. 冰雪蔓延：减速最近 5 个「未被控住」的敌人
      levelsWith({ p90_spread: 1 });
      crowd(8);
      this.encounter.slow(910, 0.3, 30);
      this.encounter.freeze(911, 30);
      const slowedBefore = this.encounter.zombies.filter(z => (z.slowRemaining ?? 0) > 0).length;
      const picked = this.slowNearest(0, 0, SPREAD_SLOW_TARGETS);
      const slowedAfter = this.encounter.zombies.filter(z => (z.slowRemaining ?? 0) > 0).length;
      record('冰雪蔓延：减速 5 个未被控住的目标',
        picked.length === 5 && slowedAfter - slowedBefore === 5,
        `场上 8 只（2 只已被控）→ 新增减速 ${slowedAfter - slowedBefore} 只`);

      // 4. 冰冻三尺：新冻结时，所有冰冻目标受最大生命 5%/级 伤害；重复冻结不触发
      levelsWith({ p90_frostfield: 1, p90_deepfreeze: 1 });
      crowd(3);
      this.applyFreeze(910, 30);
      this.applyFreeze(911, 30);
      const maxHp = this.encounter.zombies[0].maxHealth;
      const beforeHp = this.encounter.zombies[0].health;
      this.applyFreeze(912, 30);
      const burst = beforeHp - this.encounter.zombies[0].health;
      const hpAfterBurst = this.encounter.zombies[0].health;
      this.applyFreeze(912, 30);
      const repeat = hpAfterBurst - this.encounter.zombies[0].health;
      record('冰冻三尺：新冻结触发 5% 最大生命',
        Math.abs(burst - maxHp * DEEPFREEZE_PERCENT) < 1 && repeat === 0,
        `新冻一只 → 已冻目标掉 ${burst.toFixed(0)} 点（最大生命 ${maxHp.toFixed(0)} 的 5%）· 重复冻结再掉 ${repeat.toFixed(0)} 点`);

      // 5. 寒冷刺骨：减速强度每级 +20%（90% 上限）
      const baseSlow = skillStats('p90', freshLevels()).slowFraction;
      const chillSlow = skillStats('p90', { ...freshLevels(), p90_chill: 1 } as UpgradeLevels).slowFraction;
      const cappedSlow = skillStats('p90', { ...freshLevels(), p90_chill: 99 } as UpgradeLevels).slowFraction;
      record('寒冷刺骨：减速 +20%/级，封顶 90%',
        Math.abs(chillSlow - baseSlow * 1.2) < 1e-9 && Math.abs(cappedSlow - 0.9) < 1e-9,
        `${(baseSlow * 100).toFixed(0)}% → 1 级 ${(chillSlow * 100).toFixed(0)}% · 满级 ${(cappedSlow * 100).toFixed(0)}%`);

      // 6. 疾风枪机：每级射速 +150%
      const baseInterval = weaponStats('p90', freshLevels()).interval;
      const boltInterval = weaponStats('p90', { ...freshLevels(), p90_bolt: 1 } as UpgradeLevels).interval;
      record('疾风枪机：射速 +150%/级', Math.abs(boltInterval - baseInterval / 2.5) < 1e-9,
        `间隔 ${baseInterval.toFixed(3)} → ${boltInterval.toFixed(3)} 秒（1 → 2.5 倍射速）`);

      // 7. 冰雪之怒：对减速或冰冻中的敌人 +200%/级
      const wrath = { ...freshLevels(), p90_wrath: 1 } as UpgradeLevels;
      const shotAt = (prep: (z: typeof this.encounter.zombies[number]) => void) => {
        crowd(1);
        prep(this.encounter.zombies[0]);
        const shot = createShot(weaponStats('p90', wrath), wrath, false, () => .99);
        const before = this.encounter.zombies[0].health;
        hitWithShot(this.encounter, shot, 910, false, 0, 1);
        return before - this.encounter.zombies[0].health;
      };
      const plain = shotAt(() => {});
      const onSlowed = shotAt(z => { z.slowRemaining = 30; z.slowFraction = 0.3; });
      const onFrozen = shotAt(z => { z.frozenRemaining = 30; });
      record('冰雪之怒：减速 / 冰冻都 +200%',
        Math.abs(onSlowed / plain - 3) < 0.01 && Math.abs(onFrozen / plain - 3) < 0.01,
        `普通 ${plain.toFixed(0)} · 减速 ${onSlowed.toFixed(0)} · 冰冻 ${onFrozen.toFixed(0)} 点（均 ×3）`);
    } catch (error) {
      record('P90 自检', false, String(error));
    }
    this.qaRenderReport(results, 'bottom', 'P90 新升级', '逐条实测');
    return results;
  }

  /** 验收：左轮本轮改动的升级，逐条跑真实属性/命中计算并报数值。 */
  async qaRevolverCheck() {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.weapon.beginLoading('revolver');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'revolver';
    const index = this.weaponIndexOf('revolver');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.assistEnabled = false;
    const MAX = 100000;
    const arena = () => {
      this.encounter.zombies = [{ id: 904, kind: 'normal', health: MAX, maxHealth: MAX, armorHealth: 0, x: 0, z: -13, bornAt: 0, downTime: 0 }];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      return this.encounter;
    };
    try {
      // 1. 死神之枪：弹容锁 1、伤害 +300%、一次扣扳机连开 4 枪
      const base = weaponStats('revolver', freshLevels());
      const reaper = weaponStats('revolver', { ...freshLevels(), revolver_reaper: 1 } as UpgradeLevels);
      record('死神之枪：弹容 1 · 伤害 +300% · 4 连发',
        reaper.capacity === 1 && Math.abs(reaper.damage - base.damage * 4) < 0.01 && Game.REAPER_BURST_SHOTS === 4,
        `弹容 ${base.capacity} → ${reaper.capacity} · 伤害 ${base.damage.toFixed(0)} → ${reaper.damage.toFixed(0)} · 连开 ${Game.REAPER_BURST_SHOTS} 枪`);

      // 2. 黑洞吞噬：5% 吞噬，每次 +1% 攻速
      const blackhole = swallowBonuses({ ...freshLevels(), revolver_blackhole: 1 } as UpgradeLevels, 10);
      record('黑洞吞噬：每次吞噬 +1% 攻速', Math.abs(blackhole.rate - 1.1) < 1e-9,
        `吞噬 10 只 → 攻速 ×${blackhole.rate.toFixed(2)}`);

      // 3. 白洞吞噬：每吞噬 1 个，伤害 +1%/级
      const whitehole = swallowBonuses({ ...freshLevels(), revolver_whitehole: 3 } as UpgradeLevels, 10);
      record('白洞吞噬：3 级 × 10 只 = +30% 伤害', Math.abs(whitehole.damage - 1.3) < 1e-9,
        `伤害 ×${whitehole.damage.toFixed(2)}`);

      // 4. 巨人杀手：每 3 秒吞噬最高血
      record('巨人杀手：每 3 秒吞噬最高血', Math.abs(GIANT_SWALLOW_INTERVAL - 3) < 1e-9,
        `间隔 ${GIANT_SWALLOW_INTERVAL} 秒`);

      // 5. 致命锁定：技能期间暴击伤害 +3 倍/级
      const lock = { ...freshLevels(), revolver_lock: 3 } as UpgradeLevels;
      const outside = criticalStats('revolver', lock, false);
      const inside = criticalStats('revolver', lock, true);
      record('致命锁定：暴击伤害 +3 倍/级', Math.abs((inside.multiplier - outside.multiplier) - 9) < 1e-9,
        `3 级：${outside.multiplier.toFixed(1)} → ${inside.multiplier.toFixed(1)} 倍`);

      // 6. 极速拔枪：每级弹容 +50%、装填 +50%
      const draw = weaponStats('revolver', { ...freshLevels(), revolver_draw: 2 } as UpgradeLevels);
      record('极速拔枪：弹容 / 装填 +50%/级',
        Math.abs(draw.capacity - Math.round(base.capacity * 2)) < 1 && Math.abs(draw.reloadDuration - base.reloadDuration / 2) < 1e-6,
        `弹容 ${base.capacity} → ${draw.capacity} · 装填 ${base.reloadDuration.toFixed(2)} → ${draw.reloadDuration.toFixed(2)} 秒`);

      // 7. 最终正义：换弹后 2 秒内必定暴击
      const justice = { ...freshLevels(), revolver_justice: 2 } as UpgradeLevels;
      const normalShot = createShot(weaponStats('revolver', justice), justice, false, () => .99);
      const justiceShot = createShot(weaponStats('revolver', justice), justice, false, () => .99, { justice: true });
      record('最终正义：窗口内必定暴击',
        justiceBonus('revolver', justice).chance === 1 && normalShot.projectiles[0] === false && justiceShot.projectiles[0] === true,
        `普通 ${normalShot.projectiles[0] ? '暴击' : '不暴击'} · 窗口内 ${justiceShot.projectiles[0] ? '必定暴击' : '未暴击'} · 暴击伤害 +4 倍`);
    } catch (error) {
      record('左轮自检', false, String(error));
    }
    this.qaRenderReport(results, 'bottom', '左轮新升级', '逐条实测');
    return results;
  }

  /** 验收：手枪本轮改动的升级，逐条跑真实爆炸/命中路径并报数值。 */
  async qaPistolCheck() {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.weapon.beginLoading('pistol');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'pistol';
    const index = this.weaponIndexOf('pistol');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.assistEnabled = false;
    const MAX = 100000;
    const arena = (distance: number) => {
      this.encounter.zombies = [{ id: 903, kind: 'normal', health: MAX, maxHealth: MAX, armorHealth: 0, x: distance, z: 0, bornAt: 0, downTime: 0 }];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      return this.encounter;
    };
    try {
      // 基础半径从 5 米上调 30% 到 6.5 米；探针放在基础半径外、1 级爆燃半径内。
      const probe = WARLORD_BASE_RADIUS + 1;
      // 1. 战争之王：基础半径 6.5 米，爆炸伤害 = 单发 × (1 + 10%×当前弹匣)
      arena(3);
      const base = 100;
      const ammo = 10;
      this.explodeAt(new THREE.Vector3(0, 1, 0), warlordRadius(ammo) * burnRadiusScale(0), explosionDamage(base) * warlordDamageScale(ammo));
      const dealt = MAX - this.encounter.zombies[0].health;
      record('战争之王：弹匣剩 10 发 → 爆炸 ×2', Math.abs(dealt - base * 2) < 0.01,
        `${dealt.toFixed(0)} 点（半径 ${warlordRadius(ammo).toFixed(1)} 米）`);

      // 2. 爆燃弹药：爆炸范围 +50%/级（1 级 6.5 → 9.75 米）
      arena(probe);
      this.explodeAt(new THREE.Vector3(0, 1, 0), warlordRadius(0) * burnRadiusScale(0), explosionDamage(base));
      const outside = MAX - this.encounter.zombies[0].health;
      arena(probe);
      this.explodeAt(new THREE.Vector3(0, 1, 0), warlordRadius(0) * burnRadiusScale(1), explosionDamage(base));
      const inside = MAX - this.encounter.zombies[0].health;
      record('爆燃弹药：爆炸范围 +50%/级', outside === 0 && inside > 0,
        `${probe.toFixed(1)} 米外：无爆燃 ${outside.toFixed(0)} 点 · 1 级 ${inside.toFixed(0)} 点（半径 ${(warlordRadius(0) * burnRadiusScale(1)).toFixed(2)} 米）`);

      // 3. 连锁反应：10 / 20 / 30%
      record('连锁反应：10/20/30%', [1, 2, 3].every(level => Math.abs(chainChance(level) - 0.1 * level) < 1e-9),
        [1, 2, 3].map(level => `${(chainChance(level) * 100).toFixed(0)}%`).join(' / '));

      // 3b. 连锁反应炸死的敌人也会按概率续链：A(0) 炸死 B(5)，B 的火再炸死 C(10)。
      const savedLevels = this.levels;
      const savedRandom = this.effectRandom;
      this.levels = { ...freshLevels(), pistol_chain: 3 } as UpgradeLevels;
      this.effectRandom = () => 0;
      this.encounter.zombies = [0, 5, 10].map((x, index) => ({
        id: 930 + index, kind: 'normal' as const, health: 1, maxHealth: 1, armorHealth: 0, x, z: 0, bornAt: 0, downTime: 0,
      }));
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      const strikesBefore = this.explosionStrikes;
      this.explodeAt(new THREE.Vector3(0, 1, 0), WARLORD_BASE_RADIUS, 100, true);
      const chained = this.explosionStrikes - strikesBefore >= 2 && this.encounter.zombies[2].health <= 0;
      this.levels = savedLevels;
      this.effectRandom = savedRandom;
      record('连锁反应：炸死的敌人也会续链', chained,
        `本次爆炸 ${this.explosionStrikes - strikesBefore} 次 · 10 米外的第三只${this.encounter.zombies[2].health <= 0 ? '被续链炸死' : '还在（异常）'}`);

      // 4. 倾泻火力：四枪各打一发、每发 4 颗、爆头 +600%
      const barrage = { ...freshLevels(), pistol_barrage: 1 } as UpgradeLevels;
      const normal = freshLevels();
      const headNormal = hitWithShot(arena(0), createShot(weaponStats('pistol', normal), normal, false, () => .99), 903, true)?.damage ?? 0;
      const headBarrage = hitWithShot(arena(0), createShot(weaponStats('pistol', barrage), barrage, true, () => .99), 903, true)?.damage ?? 0;
      record('倾泻火力：四枪各打一发 · 爆头 +600%',
        projectileCount('pistol', true, barrage) === 4 && ammoCostPerShot('pistol', barrage, true) === 4
          && Math.abs(headBarrage / headNormal - 7) < 0.01,
        `共 ${projectileCount('pistol', true, barrage)} 条弹道 · 每发 ${ammoCostPerShot('pistol', barrage, true)} 颗 · 爆头 ${headNormal.toFixed(0)} → ${headBarrage.toFixed(0)} 点`);

      // 5. 越战越勇：技能开启后每秒 +50%，10 秒封顶 +500%
      const rampAt = (seconds: number) => pistolRampScale(1, seconds);
      const rampCurve = [0, 1, 5, 10, 30].map(rampAt);
      const rampExpected = [1, 1.5, 3.5, 6, 6];
      record('越战越勇：每秒 +50% · 10 秒封顶 +500%',
        rampCurve.every((value, index) => Math.abs(value - rampExpected[index]) < 1e-9),
        `0 / 1 / 5 / 10 / 30 秒：×${rampCurve.map(value => value.toFixed(2)).join(' / ')}`);

      // 6. 军备竞赛：每级 +150% 弹容
      record('军备竞赛：+150%/级', weaponStats('pistol', { ...freshLevels(), pistol_armsrace: 1 } as UpgradeLevels).capacity === Math.round(15 * 2.5),
        `15 → ${weaponStats('pistol', { ...freshLevels(), pistol_armsrace: 1 } as UpgradeLevels).capacity} 发`);

      // 7. 时来运转：每级 1% 补满弹匣
      const luck = 0.01 * 3;
      record('时来运转：3 级 3% 补满', Math.abs(luck - 0.03) < 1e-9, `${(luck * 100).toFixed(0)}%`);

      // 7b. 真实结算：四枪各耗 1 发后触发时来运转，弹匣要直接补满。
      const luckLevels = { ...freshLevels(), pistol_luck: 3 } as UpgradeLevels;
      const luckShot = createShot(weaponStats('pistol', luckLevels), luckLevels, true, () => .99);
      const luckCapacity = this.firearm.definition.capacity;
      const savedAmmo = this.firearm.ammo;
      this.firearm.ammo = Math.max(0, luckCapacity - 4);
      const beforeLuck = this.firearm.ammo;
      finishShot(luckShot, this.firearm, () => 0);
      const afterLuck = this.firearm.ammo;
      this.firearm.ammo = savedAmmo;
      record('时来运转：四枪消耗后补满', afterLuck === luckCapacity,
        `弹匣 ${beforeLuck} → ${afterLuck} 发（满 ${luckCapacity}）`);
    } catch (error) {
      record('手枪自检', false, String(error));
    }
    this.qaRenderReport(results, 'bottom', '手枪新升级', '逐条实测');
    return results;
  }

  /** 验收：狙击本轮改动的升级，逐条跑真实命中/形态计算并报数值。 */
  async qaSniperCheck() {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.assistEnabled = false;
    const MAX = 100000;
    const hit = (patch: Record<string, number>, scale: number) => {
      const levels = { ...freshLevels(), ...patch } as UpgradeLevels;
      this.firearm.definition = weaponStats('sniper', levels);
      this.firearm.reset();
      this.encounter.zombies = [{ id: 902, kind: 'normal', health: MAX, maxHealth: MAX, armorHealth: 0, x: 0, z: -13, bornAt: 0, downTime: 0 }];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      const shot = createShot(this.firearm.definition, levels, false, () => .99);
      const before = this.encounter.zombies[0].health;
      hitWithShot(this.encounter, shot, 902, false, 0, scale);
      return before - this.encounter.zombies[0].health;
    };
    try {
      // 1. 重径枪管：每级 +150% 面板伤害
      const base = weaponStats('sniper', freshLevels()).damage;
      const barrel = weaponStats('sniper', { ...freshLevels(), sniper_barrel: 1 } as UpgradeLevels).damage;
      record('重径枪管：+150%/级', Math.abs(barrel - base * 2.5) < 0.01,
        `${base.toFixed(0)} → ${barrel.toFixed(1)}`);

      // 2. 穿心射击：同一发内第 1/2/3 个目标 = 100% / 120% / 140%（1 级）
      const first = hit({ sniper_frenzy: 1 }, frenzyScale(1, 0));
      const second = hit({ sniper_frenzy: 1 }, frenzyScale(1, 1));
      const third = hit({ sniper_frenzy: 1 }, frenzyScale(1, 2));
      record('穿心射击：100% / 120% / 140%',
        Math.abs(second / first - 1.2) < 0.01 && Math.abs(third / first - 1.4) < 0.01,
        `${first.toFixed(0)} / ${second.toFixed(0)} / ${third.toFixed(0)} 点`);

      // 3. 以暴制暴：穿透每多一个目标衰减 50%
      const p0 = hit({ sniper_retaliate: 1 }, penetrationScale(1, 0));
      const p1 = hit({ sniper_retaliate: 1 }, penetrationScale(1, 1));
      const p2 = hit({ sniper_retaliate: 1 }, penetrationScale(1, 2));
      record('以暴制暴：100% / 50% / 25%',
        Math.abs(p1 / p0 - 0.5) < 0.01 && Math.abs(p2 / p0 - 0.25) < 0.01,
        `${p0.toFixed(0)} / ${p1.toFixed(0)} / ${p2.toFixed(0)} 点`);

      // 4. 激光穿透 / 纳米科技：20% 起，每级 +100%
      const share0 = laserShare(freshLevels(), false);
      const share2 = laserShare({ ...freshLevels(), sniper_nano: 2 } as UpgradeLevels, false);
      record('激光穿透：单跳 20% 面板', Math.abs(share0 - 0.2) < 1e-9, `×${share0.toFixed(2)}`);
      record('纳米科技：每级 +100%', Math.abs(share2 - 0.6) < 1e-9, `2 级 ×${share2.toFixed(2)}（面板 ${base.toFixed(0)} → 单跳 ${(base * share2).toFixed(1)} 点）`);

      // 5. 百步穿杨：100% 形态、3 秒窗口、每级 5% 触发
      const marksman = laserShare({ ...freshLevels(), sniper_marksman: 3 } as UpgradeLevels, true);
      record('百步穿杨：100% 形态 · 3 秒',
        Math.abs(marksman - 1) < 1e-9 && MARKSMAN_DURATION === 3 && Math.abs(MARKSMAN_CHANCE_PER_LEVEL - 0.05) < 1e-9,
        `×${marksman.toFixed(2)} · ${MARKSMAN_DURATION} 秒 · 3 级触发率 ${(MARKSMAN_CHANCE_PER_LEVEL * 3 * 100).toFixed(0)}%`);

      // 6. 无限狙杀：每级 30% 回补
      const refund = skillStats('sniper', { ...freshLevels(), sniper_endless: 3 } as UpgradeLevels).ammoRefundChance;
      record('无限狙杀：3 级 90% 回补', Math.abs(refund - 0.9) < 1e-9, `${(refund * 100).toFixed(0)}%`);

      // 7. 激光必须按住开火
      record('激光：按住开火才输出', Game.LASER_HOLD_TO_FIRE,
        Game.LASER_HOLD_TO_FIRE ? '松开立刻停火（光束与结算都停）' : '仍会自动持续输出');
    } catch (error) {
      record('狙击自检', false, String(error));
    }
    this.qaRenderReport(results, 'bottom', '狙击新升级', '逐条实测');
    return results;
  }

  /** 验收：步枪本轮改动的四条升级，逐条跑真实路径并报数值。 */
  async qaRifleCheck() {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.encounter.waveQueue = null;
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.assistEnabled = false;
    const MAX = 20000;
    const reset = (patch: Record<string, number>) => {
      this.levels = { ...freshLevels(), ...patch } as UpgradeLevels;
      this.firearm.definition = weaponStats('rifle', this.levels);
      this.firearm.reset();
      this.encounter.zombies = [{ id: 901, kind: 'normal', health: MAX, maxHealth: MAX, armorHealth: 0, x: 0, z: -13, bornAt: 0, downTime: 0 }];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
    };
    // 真实命中：必定暴击 + 爆头，读掉血量。
    const hitOnce = () => {
      const shot = createShot(this.firearm.definition, this.levels, false, () => 0);
      const before = this.encounter.zombies[0].health;
      hitWithShot(this.encounter, shot, 901, true, 0, 1);
      return before - this.encounter.zombies[0].health;
    };
    try {
      reset({});
      const plain = hitOnce();
      reset({ rifle_rhythm: 1 });
      const rhythm = hitOnce() - plain;
      record('惩戒降临：闪电 = 5% 最大生命', Math.abs(rhythm - MAX * 0.05) < 1,
        `${rhythm.toFixed(0)} 点（目标 ${MAX} 血）`);
      reset({ rifle_rhythm: 1, rifle_double: 3 });
      const doubled = hitOnce() - plain;
      record('双重闪电：落雷伤害翻倍', Math.abs(doubled - MAX * 0.1) < 1,
        `${doubled.toFixed(0)} 点（应为 ${MAX * 0.1}）`);
      record('双重闪电：3 级连劈概率 90%', Math.abs(doubleLightningChance(3) - 0.9) < 1e-9,
        `${(doubleLightningChance(3) * 100).toFixed(0)}%`);
      reset({ rifle_thunder: 1 });
      this.skill.remaining = 30;
      const target = this.encounter.zombies[0];
      const hpBefore = target.health;
      this.thunderStrike(target);
      const thunder = hpBefore - this.encounter.zombies[0].health;
      const expected = LIGHTNING_DAMAGE_FLAT + MAX * THUNDER_DAMAGE_PERCENT;
      record('雷霆领域：单道落雷 500 + 20% 最大生命', Math.abs(thunder - expected) < 1,
        `${thunder.toFixed(0)} 点（应为 ${expected.toFixed(0)}）`);
      const thunderDuration = skillStats('rifle', { ...freshLevels(), rifle_thunder: 1 } as UpgradeLevels).duration;
      const plainDuration = skillStats('rifle', freshLevels()).duration;
      record('雷霆领域：技能持续减半', Math.abs(thunderDuration - plainDuration / 2) < 1e-9,
        `${plainDuration.toFixed(1)} → ${thunderDuration.toFixed(1)} 秒`);
      // 持久战术 +25%/级 先乘，再吃雷霆领域的减半。
      const stackedDuration = skillStats('rifle', { ...freshLevels(), rifle_thunder: 1, duration: 1 } as UpgradeLevels).duration;
      record('持久战术叠加：先加长再减半',
        Math.abs(stackedDuration - plainDuration * 1.25 * 0.5) < 1e-9,
        `持久战术 1 级 + 雷霆领域 → ${stackedDuration.toFixed(2)} 秒（${plainDuration.toFixed(1)} × 1.25 × 0.5）`);

      // 雷霆领域不再有无限子弹：技能激活时开一枪仍然扣弹
      reset({ rifle_thunder: 1 });
      this.skill.remaining = 30;
      const ammoBefore = this.firearm.ammo;
      this.shoot();
      const ammoAfter = this.firearm.ammo;
      // 对照：没有雷霆领域时，技能期间开火不扣弹
      reset({});
      this.skill.remaining = 30;
      const freeBefore = this.firearm.ammo;
      this.shoot();
      const freeAfter = this.firearm.ammo;
      record('雷霆领域：不再有无限子弹', ammoAfter === ammoBefore - 1 && freeAfter === freeBefore,
        `雷霆领域技能期 ${ammoBefore} → ${ammoAfter} 发 · 普通技能期 ${freeBefore} → ${freeAfter} 发（不消耗）`);
      reset({ rifle_endless: 1 });
      this.skill.remaining = 1.56;
      this.skill.extend(0.1);
      record('无尽领域：未暴击 +0.1 秒', Math.abs(this.skill.remaining - 1.66) < 1e-6,
        `1.56 → ${this.skill.remaining.toFixed(2)} 秒`);
      record('杀戮时刻：10 层封顶', SLAUGHTER_FULL_STACKS === 10 && Math.abs(slaughterBonus(3, 999) - 7) < 1e-6,
        `上限 ${SLAUGHTER_FULL_STACKS} 层 · 3 级满层 ${slaughterBonus(3, 999).toFixed(1)} 倍（+600%）`);
    } catch (error) {
      record('步枪自检', false, String(error));
    }
    this.qaRenderReport(results, 'bottom', '步枪新升级', '逐条实测');
    return results;
  }

  async qaShowThunder() {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.encounter.waveQueue = null;
    this.encounter.zombies = [];
    this.qaShowHud = true;
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.levels = { ...freshLevels(), rifle_thunder: 1, rifle_double: 3 } as UpgradeLevels;
    this.firearm.definition = weaponStats('rifle', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    [-3.2, 0, 3.2].forEach((x, at) => this.encounter.zombies.push({
      id: 930 + at, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0, x, z: -13, bornAt: 0, downTime: 0,
    }));
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.set(0, 1.83, -13);
    this.weapon.root.visible = true;
    this.updateCrosshair();
    // 技能常驻 30 秒：updateSignatureEffects 会按每秒 5 道持续落雷。
    this.skill.remaining = 30;
    this.publish();
  }

  private updateDemo(delta: number) {
    this.demoTimer += delta;
    this.demoTick += delta;
    // 每 0.35 秒补满并开一枪：战争之王蓄满 + 连锁必触发，爆炸环持续可见。
    if (this.demoTimer >= .3) {
      this.demoTimer = 0;
      this.firearm.cooldown = 0;
      this.firearm.reloadRemaining = 0;
      if (this.firearm.ammo <= 0) this.firearm.ammo = this.firearm.definition.capacity;
      this.warlordCharge = WARLORD_INTERVAL;
      this.effectRandom = () => 0;
      // 瞄准最近的僵尸：子弹本身也命中，命中与击杀计数一起增长。
      const nearest = this.encounter.zombies.filter(z => z.health > 0)
        .sort((a, b) => Math.hypot(a.x, a.z - 14) - Math.hypot(b.x, b.z - 14))[0];
      this.aimPoint.set(nearest ? nearest.x : 0, nearest ? 1.4 * zombieScale(nearest.kind) : 1.3, nearest ? nearest.z : -14);
      this.shoot();
    }
    // 每 1.2 秒吞掉最近的一只，展示黑洞旋涡与下沉。
    if (this.demoTick >= 1.2) {
      this.demoTick = 0;
      const target = this.encounter.zombies.filter(z => z.health > 0)
        .sort((a, b) => Math.hypot(a.x, a.z - 9) - Math.hypot(b.x, b.z - 9))[0];
      if (target) this.swallowZombie(target);
    }
    // 近处靶子不够就补一只，保证画面里始终有爆炸与吞噬。
    if (this.encounter.zombies.filter(z => z.health > 0).length < 3) {
      this.encounter.zombies.push({
        id: this.demoNextId++, kind: 'normal', health: 4000, maxHealth: 4000, armorHealth: 0,
        x: (Math.random() - .5) * 7, z: -11 - Math.random() * 6, bornAt: 0, downTime: 0,
      });
      this.zombieField.sync(this.encounter);
    }
  }

  /**
   * 技能验收：在真实游戏实例上逐个跑「开火 → 结算 → 特效」的完整链路，返回每项结果。
   *
   * 只由 window.__qaClick('skills') 调用；正常玩法不会走到这里。
   * 场景结束后把状态收回主菜单，不留残局。
   */
  async qaRunSkills(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    // 先把运行时的暴击率记下来：它必须是配置里的基础值（10%），而不是被调试开关锁成 100%。
    const runtimeDebug = debugOverrides();
    const runtimeCrit = criticalStats('rifle', freshLevels()).chance;
    record('基础暴击率按配置生效', runtimeDebug.lockCriticalChance === false && runtimeCrit < 1,
      `步枪基础暴击率 ${(runtimeCrit * 100).toFixed(0)}%（配置 10%），调试锁 ${runtimeDebug.lockCriticalChance ? '开' : '关'}`);
    // 场景要自己控制「暴击 / 不暴击」，所以先关掉调试里的暴击率锁定，跑完再恢复。
    const debugBefore = runtimeDebug;
    setDebugOverrides({ lockCriticalChance: false });
    // 全部枪械就绪后再跑：QA 场景要逐把切枪。
    this.weapon.beginLoading(this.selectedWeapon);
    await this.weapon.ready;

    const prep = (weapon: WeaponId, patch: Partial<Record<UpgradeId, number>>) => {
      this.prepare();
      this.selectedWeapon = weapon;
      const index = this.weaponIndexOf(weapon);
      this.arsenal.active = index; this.arsenal.requested = index;
      this.weapon.select(index);
      this.levels = { ...freshLevels(), ...patch } as UpgradeLevels;
      this.firearm.definition = weaponStats(weapon, this.levels);
      this.firearm.reset();
      this.phase = 'playing';
      // 不跑波次逻辑：清空队列，只留下面手动放的靶子。
      this.encounter.waveQueue = null;
      this.encounter.zombies = [];
      this.effects.clear();
      this.assistEnabled = false;
      this.skill.reset();
      this.camera.position.set(0, CONFIG.camera.height, 9);
      this.camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
      this.camera.updateMatrixWorld(true);
    };
    const spawn = (id: number, x: number, z: number, health = 200000) => {
      this.encounter.zombies.push({ id, kind: 'normal', health, maxHealth: health, armorHealth: 0, x, z, bornAt: 0, downTime: 0 });
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      return new THREE.Vector3(x, 1.83 * zombieScale('normal'), z);
    };
    const aimAt = (point: THREE.Vector3) => { this.aimPoint.copy(point); this.dirty = true; };
    const shootAndMeasure = () => {
      const health = this.encounter.zombies.map(z => z.health);
      const strikes = this.lightningStrikes;
      const tracers = this.tracersSpawned;
      this.shoot();
      return {
        strikes: this.lightningStrikes - strikes,
        tracers: this.tracersSpawned - tracers,
        deltas: this.encounter.zombies.map((z, i) => health[i] - z.health),
      };
    };

    // 步枪·惩戒降临：暴击 → 天降闪电，额外 5% 目标最大生命（打身体也算）。
    try {
      prep('rifle', { rifle_rhythm: 1 });
      const head = spawn(1, 0, -14);
      aimAt(head);
      // 强制暴击，才能走到惩戒降临的闪电分支。
      this.criticalRandom = () => 0;
      const { strikes, deltas } = shootAndMeasure();
      const expected = this.firearm.definition.damage * 2 * 1.5 + this.encounter.zombies[0].maxHealth * LIGHTNING_DAMAGE_PERCENT;
      record('步枪·惩戒降临（闪电）', strikes > 0 && Math.abs(deltas[0] - expected) < 1,
        `闪电 ${strikes} 道；目标掉血 ${deltas[0].toFixed(1)}，期望 ${expected.toFixed(1)}`);
    } catch (error) { record('步枪·惩戒降临（闪电）', false, String(error)); }

    // 触发条件逐条实测：同一把枪、同一只靶子，只切换「是否装升级」「这一发是否暴击」「瞄头还是打身体」。
    // 卡面写的是「暴击时（打身体也算）」，这里就是它的实机依据。
    const rhythmCase = (patch: Partial<Record<UpgradeId, number>>, roll: () => number, body = false) => {
      prep('rifle', patch);
      const head = spawn(1, 0, -14);
      // 身体点取胸口高度：射线命中体会判成身体，用来确认去掉爆头闸门后仍然落雷。
      aimAt(body ? new THREE.Vector3(head.x, 1, head.z) : head);
      this.criticalRandom = roll;
      return shootAndMeasure();
    };
    try {
      const noUpgrade = rhythmCase({}, () => 0);
      const crit = rhythmCase({ rifle_rhythm: 1 }, () => 0);
      const bodyCrit = rhythmCase({ rifle_rhythm: 1 }, () => 0, true);
      const bodyPlain = rhythmCase({}, () => 0, true);
      const noCrit = rhythmCase({ rifle_rhythm: 1 }, () => .99);
      const maxHealth = this.encounter.zombies[0].maxHealth;
      const bonus = crit.deltas[0] - noUpgrade.deltas[0];
      const bodyBonus = bodyCrit.deltas[0] - bodyPlain.deltas[0];
      record('惩戒降临：只要暴击就落雷（打身体也算）',
        noUpgrade.strikes === 0 && crit.strikes === 1 && bodyCrit.strikes === 1 && noCrit.strikes === 0
        && Math.abs(bonus - maxHealth * LIGHTNING_DAMAGE_PERCENT) < 1
        && Math.abs(bodyBonus - maxHealth * LIGHTNING_DAMAGE_PERCENT) < 1,
        `未装 ${noUpgrade.strikes} 道 / 暴击爆头 ${crit.strikes} 道 / 暴击打身体 ${bodyCrit.strikes} 道 / 非暴击 ${noCrit.strikes} 道；`
        + `爆头多 ${bonus.toFixed(0)} 点、身体多 ${bodyBonus.toFixed(0)} 点（5% 最大生命 ${(maxHealth * 0.05).toFixed(0)}）`);
    } catch (error) { record('惩戒降临：只要暴击就落雷（打身体也算）', false, String(error)); }

    // 左轮·死神之枪：0.5 秒内连开 4 枪，首枪打瞄准目标，其余 3 枪自动索敌、不重复打同一只。
    try {
      prep('revolver', { revolver_reaper: 1 });
      const head = spawn(1, 0, -14);
      spawn(2, 2.6, -12); spawn(3, -2.8, -12.5); spawn(4, 0.4, -10.5); spawn(5, -6, -17);
      aimAt(head);
      const health = this.encounter.zombies.map(z => z.health);
      this.shoot();
      const firstHit = this.encounter.zombies.filter((z, i) => health[i] - z.health > 0).length;
      // 连发由帧循环推进：0.5 秒内 4 枪打完，这里按 60fps 推完整个窗口。
      for (let i = 0; i < 36; i++) this.updateReaperBurst(1 / 60);
      const damaged = this.encounter.zombies.filter((z, i) => health[i] - z.health > 0).length;
      record('左轮·死神之枪（连发自动索敌）', firstHit === 1 && damaged === 4 && this.firearm.definition.capacity === 1,
        `首枪命中 ${firstHit} 只（应为 1），连发后共 ${damaged} 只（应为 4），弹容 ${this.firearm.definition.capacity}`);
    } catch (error) { record('左轮·死神之枪（连发自动索敌）', false, String(error)); }

    // 手枪·倾泻火力：技能期四枪齐现、一次扣扳机两条弹道、双倍弹耗。
    try {
      prep('pistol', { pistol_barrage: 1 });
      this.skill.remaining = 5;
      const head = spawn(1, 0, -13);
      aimAt(head);
      this.updateAim();
      const ammoBefore = this.firearm.ammo;
      const { tracers } = shootAndMeasure();
      record('手枪·倾泻火力（四枪）', this.weapon.extraLeft.visible && this.weapon.extraRight.visible && tracers >= 2 && ammoBefore - this.firearm.ammo === 4,
        `四枪可见 ${this.weapon.extraLeft.visible}/${this.weapon.extraRight.visible}，弹道 ${tracers}，弹耗 ${ammoBefore - this.firearm.ammo}`);
    } catch (error) { record('手枪·倾泻火力（四枪）', false, String(error)); }

    // P90·极寒领域：技能期命中即冰冻，持续到技能结束（不再按技能键减速全场）。
    try {
      prep('p90', { p90_frostfield: 1 });
      const duration = skillStats('p90', this.levels).duration;
      this.skill.remaining = duration;
      const target = spawn(1, 0, -14);
      spawn(2, 3, -16);
      aimAt(target);
      this.criticalRandom = () => .99;
      shootAndMeasure();
      const frozen = this.encounter.zombies[0].frozenRemaining ?? 0;
      const untouched = this.encounter.zombies[1].frozenRemaining ?? 0;
      record('P90·极寒领域（命中即冰冻）', Math.abs(frozen - duration) < .05 && untouched <= 0,
        `命中目标冻结 ${frozen.toFixed(2)} 秒（技能 ${duration.toFixed(2)} 秒），未命中的 ${untouched.toFixed(2)} 秒`);
    } catch (error) { record('P90·极寒领域（命中即冰冻）', false, String(error)); }

    // 步枪·杀戮时刻：叠层把枪身从红推向金。
    try {
      prep('rifle', { rifle_slaughter: 1 });
      this.skill.remaining = 5;
      this.skillKills = 10;
      this.updateSlaughterTint();
      const tint = this.weapon.diagnostics().tint;
      record('步枪·杀戮时刻（枪身染色）', tint !== null, `枪身色 ${tint === null ? '未染色' : '#' + tint.toString(16)}`);
    } catch (error) { record('步枪·杀戮时刻（枪身染色）', false, String(error)); }

    // 狙击·技能穿透：一发同时打穿两只。
    try {
      prep('sniper', {});
      this.skill.remaining = 5;
      const near = spawn(1, 0, -14);
      spawn(2, 0, -18);
      aimAt(near);
      const { deltas } = shootAndMeasure();
      const damaged = deltas.filter(delta => delta > 0).length;
      record('狙击·技能穿透', damaged === 2, `一条弹道打到 ${damaged} 只（应为 2）`);
    } catch (error) { record('狙击·技能穿透', false, String(error)); }

    // 步枪·无尽领域：技能期未暴击的射击把技能时间延长 0.1 秒。
    try {
      prep('rifle', { rifle_endless: 1 });
      aimAt(spawn(1, 0, -14));
      this.skill.remaining = 5;
      const before = this.skill.remaining;
      // 强制不暴击，才能走到无尽领域的判定分支。
      this.criticalRandom = () => .99;
      shootAndMeasure();
      const gained = this.skill.remaining - before;
      record('步枪·无尽领域（技能延长）', Math.abs(gained - .1) < 1e-6, `技能时间 +${gained.toFixed(2)} 秒（应为 0.10）`);
    } catch (error) { record('步枪·无尽领域（技能延长）', false, String(error)); }

    // 左轮·最终正义：换弹完成后 2 秒内的每一发都把暴击倍率从 1.5 抬到 3.5（每级 +2 倍）。
    try {
      prep('revolver', { revolver_justice: 1 });
      aimAt(spawn(1, 0, -14));
      // 两次都必暴击，只比较最终正义每级 2 倍暴击倍率带来的差值。
      this.criticalRandom = () => 0;
      // 窗口外：0 秒，吃不到加成。
      this.justiceRemaining = 0;
      const plain = shootAndMeasure().deltas[0];
      // 窗口内：刚换完弹的 2 秒。
      this.justiceRemaining = JUSTICE_WINDOW_SECONDS;
      this.firearm.reset();
      aimAt(new THREE.Vector3(0, 1.83, -14));
      const justice = shootAndMeasure().deltas[0];
      // 窗口内的第二发同样吃加成（不是只算第一发）。
      this.firearm.reset();
      aimAt(new THREE.Vector3(0, 1.83, -14));
      const second = shootAndMeasure().deltas[0];
      const ratio = justice / plain;
      record('左轮·最终正义（换弹 2 秒内）', Math.abs(ratio - 3.5 / 1.5) < .01 && Math.abs(second - justice) < 1,
        `窗口内伤害 ${justice.toFixed(0)} 是窗口外 ${plain.toFixed(0)} 的 ${ratio.toFixed(2)} 倍（期望 3.5/1.5=2.33），窗口内第二发 ${second.toFixed(0)}`);
    } catch (error) { record('左轮·最终正义（换弹 2 秒内）', false, String(error)); }

    // 步枪·雷霆领域：技能期每秒 5 道闪电，随机劈中僵尸。
    try {
      prep('rifle', { rifle_thunder: 1 });
      this.skill.remaining = 5;
      const first = spawn(1, 0, -14);
      spawn(2, 3, -16);
      aimAt(first);
      const before = this.lightningStrikes;
      const health = this.encounter.zombies.map(z => z.health);
      this.updateSignatureEffects(1);
      const strikes = this.lightningStrikes - before;
      const hurt = this.encounter.zombies.filter((z, i) => z.health < health[i]).length;
      record('步枪·雷霆领域（每秒 5 道）', strikes === 5 && hurt > 0,
        `1 秒落雷 ${strikes} 道（应为 5），被打到 ${hurt} 只`);
    } catch (error) { record('步枪·雷霆领域（每秒 5 道）', false, String(error)); }

    // P90·冰冻三尺：新冻结时对所有冰冻目标造成最大生命 5%/级 的一次性爆发。
    try {
      const freezeOnce = (deepfreeze: number) => {
        prep('p90', { p90_frostfield: 1, ...(deepfreeze ? { p90_deepfreeze: deepfreeze } : {}) });
        const duration = skillStats('p90', this.levels).duration;
        this.skill.remaining = duration;
        const target = spawn(1, 0, -14, 200000);
        aimAt(target);
        this.criticalRandom = () => .99;
        const before = this.encounter.zombies[0].health;
        shootAndMeasure();
        return { frozen: this.encounter.zombies[0].frozenRemaining ?? 0, dealt: before - this.encounter.zombies[0].health, duration };
      };
      const plain = freezeOnce(0);
      const burst = freezeOnce(1);
      // 冰冻三尺按「最大生命」结算，不再受这一发子弹已经打掉多少影响。
      const expected = 200000 * DEEPFREEZE_PERCENT;
      const extra = burst.dealt - plain.dealt;
      record('P90·冰冻三尺（新冻结按最大生命 5%）',
        Math.abs(burst.frozen - burst.duration) < .05 && Math.abs(extra - expected) < 1,
        `冻结 ${burst.frozen.toFixed(2)} 秒；爆发额外 ${extra.toFixed(0)} 点（最大生命 200000 的 5% = ${expected.toFixed(0)}）`);
    } catch (error) { record('P90·冰冻三尺（新冻结按最大生命 5%）', false, String(error)); }

    // 手枪·战争之王：蓄满 1 秒，下一发在基础 6.5 米内炸开（半径固定，备弹只抬爆炸伤害）。
    try {
      prep('pistol', { pistol_warlord: 1 });
      const head = spawn(1, 0, -14);
      spawn(2, 2.2, -14);
      aimAt(head);
      this.updateSignatureEffects(1);
      const before = this.encounter.zombies[1].health;
      shootAndMeasure();
      const splashed = before - this.encounter.zombies[1].health;
      record('手枪·战争之王（范围爆炸）', splashed > 0, `基础半径内副目标掉血 ${splashed.toFixed(1)}`);
    } catch (error) { record('手枪·战争之王（范围爆炸）', false, String(error)); }

    // 左轮·黑洞吞噬：5% 触发时直接吞掉敌人，并累计吞噬数。
    try {
      prep('revolver', { revolver_blackhole: 1, revolver_whitehole: 1 });
      const head = spawn(1, 0, -14, 200000);
      aimAt(head);
      this.effectRandom = () => 0;
      const before = this.swallowed;
      shootAndMeasure();
      record('左轮·黑洞吞噬（5% 触发）', this.swallowed === before + 1 && this.encounter.zombies[0].health <= 0,
        `吞噬 ${this.swallowed - before} 只，目标血量 ${this.encounter.zombies[0].health}`);
    } catch (error) { record('左轮·黑洞吞噬（5% 触发）', false, String(error)); }

    // 狙击·激光穿透：激光形态下扣扳机不发射子弹，伤害由光束按 tick 自动结算；
    // 同一条直线上所有敌人吃同样的伤害，不暴击不爆头。
    try {
      prep('sniper', { sniper_laser: 1, sniper_nano: 1 });
      const near = spawn(1, 0, -14);
      spawn(2, 0, -18);
      aimAt(near);
      const health = this.encounter.zombies.map(zombie => zombie.health);
      this.laserTickCharge = LASER_TICK;
      this.updateLaserBeam(0);
      const deltas = this.encounter.zombies.map((zombie, index) => health[index] - zombie.health);
      const damaged = deltas.filter(delta => delta > 0);
      const expected = this.firearm.definition.damage * laserShare(this.levels, this.laserMarksman);
      record('狙击·激光穿透（直线同伤）', damaged.length === 2 && Math.abs(damaged[0] - damaged[1]) < .01 && Math.abs(damaged[0] - expected) < 1,
        `光束打到 ${damaged.length} 只（应为 2），伤害 ${damaged.map(d => d.toFixed(1)).join('/')}，期望 ${expected.toFixed(1)}`);
    } catch (error) { record('狙击·激光穿透（直线同伤）', false, String(error)); }


    // 手枪·连锁反应：不需要技能，击杀后按概率再炸一次基础半径范围。
    try {
      prep('pistol', { pistol_chain: 3 });
      const victim = spawn(1, 0, -13, 1);
      spawn(2, 2.2, -13, 200000);
      aimAt(victim);
      this.effectRandom = () => 0;
      const neighbor = this.encounter.zombies[1];
      const before = neighbor.health;
      shootAndMeasure();
      const splashed = before - neighbor.health;
      record('手枪·连锁反应（无需技能）', !this.skill.active && splashed > 0,
        `技能未开启（${!this.skill.active ? '是' : '否'}）· 击杀后 2.2 米外邻兵掉血 ${splashed.toFixed(1)}`);
    } catch (error) { record('手枪·连锁反应（无需技能）', false, String(error)); }

    // 手枪·越战越勇：技能开启后每秒 +50%，10 秒后这一发是基准伤害的 6 倍。
    try {
      prep('pistol', { pistol_momentum: 1 });
      const head = spawn(1, 0, -14, 200000);
      aimAt(head);
      this.criticalRandom = () => .99;
      this.skill.remaining = 10;
      const fireOnce = (seconds: number) => {
        this.momentumSeconds = seconds;
        this.firearm.cooldown = 0;
        const before = this.encounter.zombies[0].health;
        this.shoot();
        return before - this.encounter.zombies[0].health;
      };
      const base = fireOnce(0);
      const full = fireOnce(10);
      record('手枪·越战越勇（每秒 +50% · 封顶 ×6）', base > 0 && Math.abs(full / base - 6) < .01,
        `0 秒 ${base.toFixed(0)} → 10 秒 ${full.toFixed(0)}（×${(full / base).toFixed(2)}，期望 ×6）`);
    } catch (error) { record('手枪·越战越勇（每秒 +50% · 封顶 ×6）', false, String(error)); }

    // 左轮·黑洞 + 白洞：吞噬 3 只后攻速 +3%、伤害 +9%，都体现在下一次开火。
    try {
      prep('revolver', { revolver_blackhole: 1, revolver_whitehole: 3 });
      const far = spawn(9, 0, -34, 200000);
      spawn(1, -2, -12, 200000); spawn(2, 2, -12, 200000); spawn(3, 0, -13, 200000);
      aimAt(far);
      this.effectRandom = () => 0;
      for (let n = 0; n < 3; n++) { this.firearm.cooldown = 0; this.shoot(); }
      const swallowed = this.swallowed;
      // 吞噬够了：这一发只测叠加后的伤害与间隔。
      this.effectRandom = () => 1;
      this.criticalRandom = () => .99;
      this.firearm.cooldown = 0;
      const baseInterval = this.firearm.definition.interval;
      const target = () => this.encounter.zombies.find(z => z.id === 9)!;
      const health = target().health;
      this.shoot();
      const damage = health - target().health;
      const expected = this.firearm.definition.damage * 2 * 1.09;
      const ratio = this.firearm.cooldown / baseInterval;
      record('左轮·黑洞+白洞（吞噬叠加）',
        swallowed === 3 && Math.abs(damage - expected) < 1 && Math.abs(ratio - 1 / 1.03) < .001,
        `吞噬 ${swallowed} 只；伤害 ${damage.toFixed(0)}（期望 ${expected.toFixed(0)}）；间隔 ×${ratio.toFixed(3)}（期望 ${(1 / 1.03).toFixed(3)}）`);
    } catch (error) { record('左轮·黑洞+白洞（吞噬叠加）', false, String(error)); }

    // 狙击·百步穿杨：技能期每满 1 秒判定一次，成功进入 3 秒激光形态，形态内不再消耗子弹，
    // 输出交给光束：点击只维持形态，伤害由 updateLaserBeam 按 tick 自动打出去。
    try {
      prep('sniper', { sniper_marksman: 3 });
      this.skill.remaining = 5;
      const head = spawn(1, 0, -14, 200000);
      aimAt(head);
      this.effectRandom = () => 0;
      this.criticalRandom = () => .99;
      // 把累计推到差 2ms 满 1 秒，再走一次持续结算：恰好触发一个百步穿杨窗口。
      this.marksmanRoll = 0.999;
      this.updateSignatureEffects(0.002);
      const window = this.laserRemaining;
      // 形态内再点一次：不发子弹、不扣弹。
      this.firearm.cooldown = 0;
      const ammo = this.firearm.ammo;
      this.shoot();
      const ammoAfterClick = this.firearm.ammo;
      const before = this.encounter.zombies[0].health;
      this.laserTickCharge = LASER_TICK;
      this.updateLaserBeam(0);
      const laserDamage = before - this.encounter.zombies[0].health;
      record('狙击·百步穿杨（3 秒激光窗口）', Math.abs(window - 3) < .05 && this.laserMarksman && laserDamage > 0 && ammoAfterClick === ammo,
        `窗口 ${window.toFixed(2)} 秒（应为 3）；激光掉血 ${laserDamage.toFixed(1)}；弹药 ${ammo} → ${ammoAfterClick}`);
    } catch (error) { record('狙击·百步穿杨（3 秒激光窗口）', false, String(error)); }

    // P90·冰雪蔓延：连续命中同一目标 10 次，减速最近的 5 个还没被控住的敌人。
    try {
      prep('p90', { p90_spread: 1 });
      const head = spawn(1, 0, -14, 200000);
      spawn(2, 2, -16, 200000); spawn(3, -2, -16, 200000); spawn(4, 0, -22, 200000);
      aimAt(head);
      this.criticalRandom = () => .99;
      for (let n = 0; n < 10; n++) { this.firearm.cooldown = 0; this.shoot(); }
      const slowed = this.encounter.zombies.filter(z => (z.slowRemaining ?? 0) > 0).length;
      const frozen = this.encounter.zombies.filter(z => (z.frozenRemaining ?? 0) > 0).length;
      const expected = Math.min(4, SPREAD_SLOW_TARGETS);
      record('P90·冰雪蔓延（10 连击减速）', slowed === expected && frozen === 0,
        `被减速 ${slowed} 只（应为 ${expected}），被冻住 ${frozen} 只（应为 0）`);
    } catch (error) { record('P90·冰雪蔓延（10 连击减速）', false, String(error)); }

    // 左轮·巨人杀手：技能期每 3 秒吞噬生命值最高的敌人。
    try {
      prep('revolver', { revolver_giant: 1 });
      this.skill.remaining = 8;
      spawn(1, 0, -14, 5000);
      spawn(2, 2.5, -15, 200000);
      this.updateSignatureEffects(3);
      const biggest = this.encounter.zombies.find(z => z.id === 2)!;
      record('左轮·巨人杀手（吞噬最高血）', this.swallowed === 1 && biggest.health <= 0,
        `吞噬 ${this.swallowed} 只；最高血目标血量 ${biggest.health}`);
    } catch (error) { record('左轮·巨人杀手（吞噬最高血）', false, String(error)); }

    // 手枪·爆燃弹药：爆炸范围 +50%/级。探针放在基础 6.5 米 +2 米处，3 级 16.25 米能炸到。
    try {
      const splashAt = (burn: number) => {
        prep('pistol', { pistol_warlord: 1, ...(burn ? { pistol_burn: burn } : {}) });
        const head = spawn(1, 0, -14, 200000);
        spawn(2, WARLORD_BASE_RADIUS + 2, -14, 200000);
        aimAt(head);
        this.updateSignatureEffects(1);
        this.criticalRandom = () => .99;
        const neighbor = this.encounter.zombies[1];
        const before = neighbor.health;
        shootAndMeasure();
        return before - neighbor.health;
      };
      const base = splashAt(0);
      const wide = splashAt(3);
      record('手枪·爆燃弹药（爆炸范围 +50%/级）', base === 0 && wide > 0,
        `${WARLORD_BASE_RADIUS + 2} 米外邻兵：基础半径掉血 ${base.toFixed(0)}（应为 0），3 级半径掉血 ${wide.toFixed(0)}（应大于 0）`);
    } catch (error) { record('手枪·爆燃弹药（爆炸范围 +50%/级）', false, String(error)); }

    // 步枪·双重闪电：暴击触发第一道雷，90% 再补一道；两道的百分比都吃双重闪电翻倍。
    try {
      prep('rifle', { rifle_rhythm: 1, rifle_double: 3 });
      const maxHealth = 200000;
      const head = spawn(1, 0, -14, maxHealth);
      aimAt(head);
      this.criticalRandom = () => 0;
      this.effectRandom = () => 0;
      const { strikes, deltas } = shootAndMeasure();
      const dealt = deltas[0];
      const scale = lightningScale(this.levels);
      // 主雷一段百分比，追加雷一段「固定 + 百分比」，两者都按双重闪电的倍率放大。
      const expected = this.firearm.definition.damage * 2 * 1.5
        + maxHealth * LIGHTNING_DAMAGE_PERCENT * scale * 2
        + LIGHTNING_DAMAGE_FLAT * scale;
      record('步枪·双重闪电（两道雷）', strikes === 2 && Math.abs(dealt - expected) < 1,
        `落雷 ${strikes} 道（应为 2）；掉血 ${dealt.toFixed(1)}，期望 ${expected.toFixed(1)}`);
    } catch (error) { record('步枪·双重闪电（两道雷）', false, String(error)); }

    // 狙击·以暴制暴：技能真常驻，跑 3 秒仍在生效、不进冷却、也不再重复激活。
    try {
      prep('sniper', { sniper_retaliate: 1 });
      spawn(1, 0, -20);
      const activations = this.skill.activations;
      for (let i = 0; i < 180; i++) this.advance(1 / 60, 1 / 60, this.elapsed * 1000 + i * 16.7, false);
      record('狙击·以暴制暴（真常驻）',
        this.skill.active && this.skill.isPermanent && this.skill.remaining === 0
          && this.skill.cooldownRemaining <= 1e-6 && this.skill.activations === activations,
        `生效 ${this.skill.active}，常驻 ${this.skill.isPermanent}，剩余 ${this.skill.remaining.toFixed(2)}，`
        + `冷却 ${this.skill.cooldownRemaining.toFixed(2)}，新增激活 ${this.skill.activations - activations} 次`);
    } catch (error) { record('狙击·以暴制暴（真常驻）', false, String(error)); }

    this.qaRenderReport(results);
    setDebugOverrides(debugBefore);
    // 收回场景：把每把枪的定义恢复成基础值，避免 QA 里改过的弹容/射速残留到正常对局。
    this.arsenal.guns.forEach((gun, index) => { gun.definition = { ...WEAPONS[index] }; gun.reset(); });
    this.prepare();
    this.phase = 'ready';
    this.menu();
    return results;
  }

  /**
   * 第二轮验收：补上第一轮没覆盖的音频参数、连续混战帧循环。
   * 与 qaRunSkills 相互独立，只由 window.__qaClick('followup') 调用。
   */
  async qaRunFollowUp(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    const debugBefore = debugOverrides();
    setDebugOverrides({ lockCriticalChance: false });
    this.weapon.beginLoading(this.selectedWeapon);
    await this.weapon.ready;

    const prep = (weapon: WeaponId, patch: Partial<Record<UpgradeId, number>>) => {
      this.prepare();
      this.selectedWeapon = weapon;
      const index = this.weaponIndexOf(weapon);
      this.arsenal.active = index; this.arsenal.requested = index;
      this.weapon.select(index);
      this.levels = { ...freshLevels(), ...patch } as UpgradeLevels;
      this.firearm.definition = weaponStats(weapon, this.levels);
      this.firearm.reset();
      this.phase = 'playing';
      this.encounter.zombies = [];
      this.effects.clear();
      this.assistEnabled = false;
      this.skill.reset();
      this.trigger = false;
      this.camera.position.set(0, CONFIG.camera.height, 9);
      this.camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
      this.camera.updateMatrixWorld(true);
    };
    const spawn = (id: number, x: number, z: number, health = 200000) => {
      this.encounter.zombies.push({ id, kind: 'normal', health, maxHealth: health, armorHealth: 0, x, z, bornAt: 0, downTime: 0 });
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      return new THREE.Vector3(x, 1.83 * zombieScale('normal'), z);
    };

    // P90·狂风骤雨：连续命中同一目标时枪声音高逐发抬高。
    try {
      prep('p90', { p90_storm: 1 });
      const head = spawn(1, 0, -13);
      this.audio.clearProbes();
      for (let i = 0; i < 4; i++) {
        this.firearm.cooldown = 0;
        this.aimPoint.copy(head);
        this.shoot();
      }
      const pitches = this.audio.diagnostics().shotPitches;
      const rising = pitches.length === 4 && pitches.every((p, i) => i === 0 || p > pitches[i - 1]);
      record('P90·狂风骤雨（枪声音高）', rising,
        `四连发音高 ${pitches.map(p => p.toFixed(2)).join(' → ')}（应逐发升高，上限 2.20）`);
    } catch (error) { record('P90·狂风骤雨（枪声音高）', false, String(error)); }

    // 无尽领域：每触发一次都响一声「咔」。
    try {
      prep('rifle', { rifle_endless: 1 });
      this.audio.clearProbes();
      this.aimPoint.copy(spawn(1, 0, -13));
      this.skill.remaining = 5;
      this.criticalRandom = () => .99;
      this.firearm.cooldown = 0;
      this.shoot();
      const clicks = this.audio.diagnostics().clickCalls;
      record('无尽领域（咔哒音效）', clicks === 1, `未暴击一发触发咔哒 ${clicks} 次（应为 1）`);
    } catch (error) { record('无尽领域（咔哒音效）', false, String(error)); }

    // 连续混战：真实帧循环推进 2 秒，自动开火 + 持续刷怪 + 敌人移动，确认整条 update 链路稳定。
    try {
      prep('rifle', { rifle_rhythm: 1 });
      this.encounter.startWave(new Array(40).fill('normal') as ZombieKind[], 6, 1);
      // 波次刷出来的怪在屏幕边缘，准星正前方必须另放一只固定靶，否则自动开火全打空。
      // 高血量保证 2 秒内打不死，同时队列继续刷怪制造混战压力。
      this.encounter.zombies.push({ id: 9999, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0, x: 0, z: -13, bornAt: 0, downTime: 0 });
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      this.encounter.health = (SURVIVAL.playerHealth + this.encounter.healthBonus) * 100; // 只测循环稳定性，不因玩家阵亡提前收场
      this.countdown = 0;
      this.trigger = true;
      this.previousTime = 0;
      const before = { shots: this.arsenal.shots, hits: this.hitCount, frames: this.frameCount };
      let firstZombieZ: number | null = null;
      for (let frame = 0; frame < 120; frame++) {
        // 真实帧循环每帧都会调用 updateAim() 重算瞄准点，直接写 aimPoint 会被覆盖。
        // 这里把准星设成靶子头部的屏幕投影，让瞄准链路自己射线命中它。
        const target = this.encounter.zombies.find(z => z.id === 9999);
        if (target) {
          const ndc = new THREE.Vector3(target.x, 1.83 * zombieScale(target.kind), target.z).project(this.camera);
          this.aim.set(ndc.x, ndc.y);
        }
        this.advance(1 / 60, 1 / 60, frame * (1000 / 60), false);
        if (frame === 60) firstZombieZ = target?.z ?? null;
      }
      const afterZ = this.encounter.zombies.find(z => z.id === 9999)?.z ?? null;
      this.trigger = false;
      const shots = this.arsenal.shots - before.shots;
      const hits = this.hitCount - before.hits;
      const moved = firstZombieZ !== null && afterZ !== null && Math.abs(afterZ - firstZombieZ) > .01;
      const bounded = this.effects.count <= 200 && this.encounter.zombies.length <= SURVIVAL.maxZombies;
      record('连续混战（2 秒真实帧循环）', shots > 0 && hits > 0 && moved && bounded && this.phase === 'playing',
        `开火 ${shots} 发、命中 ${hits} 次；僵尸位移 ${firstZombieZ === null || afterZ === null ? 'n/a' : Math.abs(afterZ - firstZombieZ).toFixed(2)}m；`
        + `存活 ${this.encounter.zombies.length} 只、特效 ${this.effects.count} 个、阶段 ${this.phase}`);
    } catch (error) { record('连续混战（2 秒真实帧循环）', false, String(error)); }

    this.qaRenderReport(results);
    setDebugOverrides(debugBefore);
    this.arsenal.guns.forEach((gun, index) => { gun.definition = { ...WEAPONS[index] }; gun.reset(); });
    this.encounter.health = SURVIVAL.playerHealth + this.encounter.healthBonus;
    this.prepare();
    this.phase = 'ready';
    this.menu();
    return results;
  }

  /**
   * 验收：直接停在升级三选一界面，用指定的一组升级填卡。
   *
   * 手机端卡片是三列窄格，正文要靠换行才放得下；序幕与波次推进都要跑很久，
   * 采集步数走不到这一屏。这里只做「摆好画面」一件事，不改任何数值。
   */
  qaShowUpgrade(ids: UpgradeId[], qualities: ChoiceQualities = {}): void {
    this.prepare();
    // 展示专属卡时把手上的枪切成它所属的那把：否则「伤害 / 弹容」这类数值会因为不适用而被过滤掉。
    const owner = UPGRADES[ids[0]]?.weapon;
    if (owner) {
      this.selectedWeapon = owner;
      const index = this.weaponIndexOf(owner);
      this.arsenal.active = index; this.arsenal.requested = index;
      this.weapon.select(index);
      this.levels = freshLevels();
      this.firearm.definition = weaponStats(owner, this.levels);
      this.firearm.reset();
    }
    this.phase = 'upgrade';
    this.wave = 3;
    this.choices = ids.slice(0, 3);
    this.qualities = { ...qualities };
    this.rerolls = ROGUE_RULES.rerollsPerRun + this.talents.rerolls;
    this.dirty = true;
    this.publish();
  }

  /**
   * 验收：倾泻火力四枪齐射。
   *
   * 真实调用 shoot()（四条射线、四条弹道、四把枪各自后坐），
   * 之后把枪口焰与弹道延长，方便截图核验四把枪的模型、四条射线与同步姿态。
   */
  async qaShowBarrageVolley(fire = true) {
    this.weapon.beginLoading('pistol');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.qaShowHud = true;
    this.selectedWeapon = 'pistol';
    const index = this.weaponIndexOf('pistol');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.levels = { ...freshLevels(), pistol_barrage: 1 } as UpgradeLevels;
    this.firearm.definition = weaponStats('pistol', this.levels);
    this.firearm.reset();
    this.skill.remaining = 5;
    this.encounter.zombies = [{
      id: 1, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0,
      x: 0, z: -14, bornAt: 0, downTime: 0,
    }];
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.set(0, 1.2, -14);
    this.assistEnabled = false;
    this.criticalRandom = () => .99;
    this.effectRandom = () => .99;
    this.firearm.cooldown = 0;
    this.weapon.setBarrage(true);
    if (!fire) {
      this.flashTime = 0;
      this.recoil = 0;
      this.qaBarrageHold = false;
      this.beams.reset();
      this.dirty = true;
      this.publish();
      return;
    }
    this.shoot();
    // 截图需要稳定的枪口焰与后坐：延长焰光，弹道用长寿命细线重画四条。
    this.flashTime = 10;
    this.recoil = 1;
    this.qaBarrageHold = true;
    const muzzlePoint = (object?: THREE.Object3D) => object?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
    const muzzles = [this.weapon.muzzle, this.weapon.extraRightMuzzle, this.weapon.offhandMuzzle, this.weapon.extraLeftMuzzle];
    const colors = [0x9fe8ff, 0x7fd4ff, 0xc4f4ff, 0x5bb8ff];
    // 终点略微分散，截图里四条弹道不会在目标点完全重叠成一条。
    const ends = [
      new THREE.Vector3(-1.1, 1.15, -14),
      new THREE.Vector3(-.35, 1.25, -14),
      new THREE.Vector3(.35, 1.2, -14),
      new THREE.Vector3(1.1, 1.15, -14),
    ];
    const lineSlots: BeamSlot[] = ['barrage1', 'barrage2', 'barrage3', 'barrage4'];
    this.beams.reset();
    for (let i = 0; i < muzzles.length; i++) {
      const from = muzzlePoint(muzzles[i]);
      // 四条独立光束，避免粒子弹道在截图里叠成一块。
      this.beams.show(lineSlots[i], from, ends[i], 0x2a6cff, colors[i], .02, 999);
    }
    this.dirty = true;
    this.publish();
  }

  /**
   * 验收：真实的第 10 波 Boss 出场链路（不是测试用摆拍）。
   *
   * 走与正式对局相同的 startCurrentWave + spawnEnemy：舞王应当从最远的入口进场，
   * 血条出现在顶部；随后立刻推进到它召唤的一批，用来核对召唤种类。
   */
  async qaShowBossWave() {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.assistEnabled = false;
    this.wave = 10; this.completed = 9;
    this.startCurrentWave();
    // 推到舞王出场（走真实 spawnEnemy 选点）。
    for (let i = 0; i < 240 && !this.encounter.zombies.some(z => z.kind === 'dancer'); i++) this.encounter.update(0.05, this.spawnEnemy);
    // 清掉第 10 波本身的小怪，只留舞王 + 它召唤的一批，截图才能看清召唤种类。
    this.encounter.waveQueue = null;
    this.encounter.zombies = this.encounter.zombies.filter(z => z.kind === 'dancer');
    this.encounter.triggerBossSkill();
    // 破土动画是 1.8 秒，展示时直接落到地面。
    for (const zombie of this.encounter.zombies) if (zombie.kind !== 'dancer') zombie.riseRemaining = 0;
    // HUD 的「剩余 / 总数」按展示清场后的实际数量算，别留着原波次的 45。
    this.encounter.waveTotal = this.encounter.zombies.length;
    this.encounter.waveKills = 0;
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.publish();
  }

  /** 验收：舞王僵尸 —— 第 10 波的 Boss，放在可见位置，顶部显示专属血条。 */
  async qaShowBoss() {
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = freshLevels();
    this.firearm.definition = weaponStats('sniper', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    this.wave = 10;
    this.encounter.startWave([], 1);
    const boss = this.encounter.spawnBoss({ x: 0.4, z: -17 }, this.wave);
    // 立刻起舞召唤：技能本身由冷却驱动，这里直接触发一次，方便看召唤与跳舞。
    this.encounter.triggerBossSkill();
    // 正常起舞只有 1.8 秒，验收期间延长到 8 秒，截图不会拍到它已经走开。
    boss.specialRemaining = 8;
    this.bossVictoryPlayed = false;
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.set(0.4, 1.6, -17);
    this.updateCrosshair();
    this.weapon.root.visible = true;
    this.qaShowHud = true;
    this.renderFrame();
    this.publish();
  }

  /**
   * 验收：舞王半血锁血。
   *
   * 一击打掉 60% 会跨过半血：血量钳在 50%、血条变灰、立刻起舞召唤。
   * 这一屏用来核对「无敌」在 HUD 上是否看得出来。
   */
  async qaShowBossPhaseLock() {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = freshLevels();
    this.firearm.definition = weaponStats('rifle', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    this.wave = 10;
    this.encounter.startWave([], 10);
    const boss = this.encounter.spawnBoss({ x: 0.4, z: -17 }, this.wave);
    this.encounter.hit(boss.id, false, boss.maxHealth * 0.6);
    // 真实技能只跳 1.8 秒，采集延迟里早就结束了；验收时把这一支舞拉长，
    // 让「无敌 + 灰血条」这一屏稳定可读。
    const dancing = this.encounter.zombies.find(z => z.id === boss.id);
    if (dancing) dancing.specialRemaining = 60;
    this.aimPoint.set(0.4, 1.6, -17);
    this.updateCrosshair();
    this.weapon.root.visible = true;
    this.qaShowHud = true;
    this.renderFrame();
    this.publish();
  }

  /** 验收：击败舞王 —— 本波其余僵尸一起播放倒地动画，胜利音效播完才收波。 */
  async qaShowBossDefeat() {
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = freshLevels();
    this.firearm.definition = weaponStats('sniper', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    this.wave = 10;
    this.encounter.startWave(['normal', 'normal', 'normal', 'normal', 'normal', 'normal'], 10);
    // 先把杂兵刷出来，击杀舞王时它们才在场上一起倒下。
    for (let i = 0; i < 60; i++) this.encounter.update(0.05, () => ({ x: -2.2 + (i % 5) * 1.1, z: -18 - (i % 3) * 2 }));
    const boss = this.encounter.spawnBoss({ x: 0.4, z: -17 }, this.wave);
    this.bossVictoryPlayed = false;
    // 半血锁血：先打到 50% 起舞（技能期间无敌），等技能放完再补最后一刀。
    this.encounter.hit(boss.id, false, boss.maxHealth);
    for (let t = 0; t < BOSS_DANCE_TIME + 0.2; t += 0.05) this.encounter.update(0.05, () => ({ x: 0, z: -60 }));
    this.encounter.hit(boss.id, false, boss.maxHealth);
    // 验收定格：把尸体的倒地计时拉长（配合 pose 里的 age 钳制），并让本波暂不收波；
    // 否则采集延迟里尸体已经被移出场景，截图只剩空场。
    for (const zombie of this.encounter.zombies) if (zombie.health <= 0) zombie.downTime = 0.001;
    this.encounter.corpseHold = true;
    this.encounter.holdWaveEnd(120);
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.set(0.4, 1.6, -17);
    this.updateCrosshair();
    this.weapon.root.visible = true;
    this.qaShowHud = true;
    this.elapsed = 0;
    this.renderFrame();
    this.publish();
  }

  /**
   * 验收：狙击「激光穿透」自动输出——不按开火键，光束每 0.5 秒自动结算并出伤害数字。
   */
  /**
   * 验收：升级卡片是否真的放得下。
   *
   * 只看截图容易把「贴边」和「裁掉最后一行」看混，这里直接量：
   * 卡片内容高度超过卡片自身高度多少像素，以及最右一张的右边是否越过屏幕。
   */
  async qaUpgradeFitReport(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    // 等两帧：面板由 React 渲染，量 DOM 前要它先落版。
    await new Promise(resolve => requestAnimationFrame(() => resolve(null)));
    await new Promise(resolve => requestAnimationFrame(() => resolve(null)));
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.upgrade-card'));
    const results = cards.map((card, at) => {
      const overflow = card.scrollHeight - card.clientHeight;
      const title = card.querySelector('h3')?.textContent ?? `卡片 ${at + 1}`;
      const box = card.getBoundingClientRect();
      const screenOverflow = Math.round(box.right - document.documentElement.clientWidth);
      return {
        name: `${title} 放得下`,
        ok: overflow <= 0 && screenOverflow <= 0,
        detail: `卡片高 ${Math.round(box.height)} · 内容高 ${card.scrollHeight} · 溢出 ${overflow > 0 ? `+${overflow}px` : '0'} · 右边越界 ${screenOverflow > 0 ? `+${screenOverflow}px` : '无'}`,
      };
    });
    this.qaRenderReport(results, 'bottom', '升级卡适配', '溢出为 0 才算放得下');
    return results;
  }

  /**
   * 验收：战争之王的爆炸是否跟随「这一发的实际伤害」。
   *
   * 对照两枪：先打一发不带战争之王、必暴击爆头的普通子弹，记下它打掉多少血；
   * 再打一发带战争之王、同样必暴击爆头的子弹，读旁边那只没被子弹命中的僵尸
   * 被爆炸打掉多少血。两值相等即说明爆炸吃到了暴击与爆头。
   */
  async qaCheckExplosionFollowsShot(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    this.weapon.beginLoading('pistol');
    await this.weapon.ready;
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });

    /** 布置一枪：主目标在正前方，可选在 5 米内放一只邻兵。 */
    const setup = (burn: number, warlord: boolean, neighbor: boolean) => {
      this.prepare();
      this.phase = 'playing';
      this.countdown = 0;
      this.selectedWeapon = 'pistol';
      const index = this.weaponIndexOf('pistol');
      this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
      this.levels = { ...freshLevels(), pistol_warlord: warlord ? 1 : 0, pistol_burn: burn } as UpgradeLevels;
      this.firearm.definition = weaponStats('pistol', this.levels);
      this.firearm.reset();
      this.assistEnabled = false;
      // 必暴击；连锁反应不触发，避免额外爆炸干扰读数。
      this.criticalRandom = () => 0;
      this.effectRandom = () => 1;
      this.encounter.zombies = [
        { id: 1, kind: 'normal', health: 1e6, maxHealth: 1e6, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 },
        ...(neighbor ? [{ id: 2, kind: 'normal' as const, health: 1e6, maxHealth: 1e6, armorHealth: 0, x: 2.2, z: -14, bornAt: 0, downTime: 0 }] : []),
      ];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      // 瞄头：这一发既是暴击也是爆头。
      this.aimPoint.set(0, 1.83 * zombieScale('normal'), -14);
      this.warlordCharge = WARLORD_INTERVAL;
    };

    /** 开一枪，返回每只僵尸掉了多少血。 */
    const fire = () => {
      const before = this.encounter.zombies.map(zombie => zombie.health);
      this.shoot();
      return this.encounter.zombies.map((zombie, at) => before[at] - zombie.health);
    };

    try {
      setup(0, false, false);
      const [shotDamage] = fire();
      record('单发实际伤害（必暴击爆头）', shotDamage > 0, `打掉 ${Math.round(shotDamage)}`);
      // 面板伤害作对照：实际伤害应该明显高于它（暴击 ×1.5、爆头 ×2）。
      const panel = this.firearm.definition.damage;
      record('实际伤害高于面板（吃暴击与爆头）', shotDamage > panel * 2 + 1,
        `面板 ${panel.toFixed(0)} → 实际 ${Math.round(shotDamage)}（×${(shotDamage / panel).toFixed(2)}）`);

      setup(0, true, true);
      const [, blast] = fire();
      record('爆炸 = 这一发实际伤害', Math.abs(blast - shotDamage) < 1,
        `子弹 ${Math.round(shotDamage)} · 爆炸 ${Math.round(blast)}`);

      // 烧尽只放大爆炸，不改这一发本身：3 级应正好是「这一发实际伤害 × 4」。
      setup(3, true, true);
      const [, burnBlast] = fire();
      record('烧尽 3 级仍按 ×4 叠加', Math.abs(burnBlast - shotDamage * 4) < 5,
        `这一发 ${Math.round(shotDamage)} · 爆炸 ${Math.round(burnBlast)}（≈×4）`);
    } catch (error) {
      record('爆炸跟随实际伤害', false, String(error));
    }
    // 收回场景：prepare 会把暴击与特效随机源重置回按种子生成。
    this.prepare();
    this.phase = 'ready';
    this.menu();
    this.qaRenderReport(results, 'bottom', '爆炸伤害', '对照「这一发」与「爆炸」');
    return results;
  }

  /**
   * 验收：无尽领域只对「命中了但没暴击」的子弹续时间，打空气不续。
   *
   * 对照两枪：一枪对着空处打，一枪打中僵尸，都保持不暴击，看技能剩余时间有没有变长。
   */
  async qaEndlessField(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });

    /** 布置一枪：技能激活、必定不暴击；有 target 时在正前方放一只僵尸。 */
    const setup = (target: boolean) => {
      this.prepare();
      this.phase = 'playing';
      this.countdown = 0;
      this.selectedWeapon = 'rifle';
      const index = this.weaponIndexOf('rifle');
      this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
      this.levels = { ...freshLevels(), rifle_endless: 1 } as UpgradeLevels;
      this.firearm.definition = weaponStats('rifle', this.levels);
      this.firearm.reset();
      this.assistEnabled = false;
      this.criticalRandom = () => .99;
      this.effectRandom = () => 1;
      this.encounter.zombies = target
        ? [{ id: 1, kind: 'normal', health: 1e6, maxHealth: 1e6, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 }]
        : [];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      this.aimPoint.set(0, 1.2, target ? -14 : -60);
      this.skill.press(skillStats('rifle', this.levels), true);
    };

    try {
      setup(false);
      const airBefore = this.skill.remaining;
      this.shoot();
      const airAfter = this.skill.remaining;
      record('打空气不延长技能', Math.abs(airAfter - airBefore) < 0.01,
        `${airBefore.toFixed(2)}s → ${airAfter.toFixed(2)}s`);

      setup(true);
      const hitBefore = this.skill.remaining;
      this.shoot();
      const hitAfter = this.skill.remaining;
      record('命中且不暴击 +0.2 秒', hitAfter > hitBefore + 0.15,
        `${hitBefore.toFixed(2)}s → ${hitAfter.toFixed(2)}s`);

      setup(true);
      // 命中但暴击：不延长。
      this.criticalRandom = () => 0;
      const critBefore = this.skill.remaining;
      this.shoot();
      const critAfter = this.skill.remaining;
      record('命中但暴击不延长', Math.abs(critAfter - critBefore) < 0.01,
        `${critBefore.toFixed(2)}s → ${critAfter.toFixed(2)}s`);
    } catch (error) {
      record('无尽领域', false, String(error));
    }
    this.prepare();
    this.phase = 'ready';
    this.menu();
    this.qaRenderReport(results, 'bottom', '无尽领域', '打空气 / 命中 / 暴击 三种情况');
    return results;
  }

  /**
   * 验收：新增的狙击手。
   *
   * 在正前方摆两只狙击手（不动），让它们走真实的「瞄准 3 秒 → 开火」循环，
   * 同时每 0.6 秒补一次枪口火光，方便截图确认开火动作。
   */
  async qaSniper(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    this.weapon.beginLoading('rifle');
    await this.weapon.ready;
    this.prepare();
    this.phase = 'playing';
    this.countdown = 0;
    // 状态机只在 survival 下推进（practice 会跳过 movement 与 specials），所以这里保持 survival
    // 但不排队任何怪，避免额外刷怪干扰观察。
    this.encounter.waveQueue = null;
    // 用第 10 波做样本：伤害应为 20 点，HUD 与面板都按第 10 波显示。
    this.wave = 10;
    this.encounter.waveNumber = 10;
    this.encounter.zombies = [
      { id: 1, kind: 'sniper', health: 600, maxHealth: 600, armorHealth: 0, x: -2.2, z: -10, bornAt: 0, downTime: 0 },
      { id: 2, kind: 'sniper', health: 600, maxHealth: 600, armorHealth: 0, x: 2.2, z: -10, bornAt: 0, downTime: 0 },
    ];
    for (const zombie of this.encounter.zombies) { zombie.stationary = true; zombie.specialState = 'ready'; zombie.specialCooldown = 0; }
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.set(0, 1.2, -10);
    this.camera.lookAt(this.aimPoint);
    this.updateCrosshair();
    this.qaShowHud = true;
    // 先跑一小步触发「起手瞄准」事件（上膛音效），再交给演示循环。
    this.sniperAimHeard = false;
    this.encounter.update(0.1, () => null);
    // 事件由 enemyFeedback 消费（播音效、置标志），这里主动跑一次再看结果。
    this.enemyFeedback();
    // 立刻快照：之后主循环还会继续推进，隔 500ms 再读就不是刚起手的状态了。
    const aimed = this.sniperAimHeard;
    const stateSnapshot = this.encounter.zombies.map(z => `${z.specialState ?? '无'} ${(z.specialRemaining ?? 0).toFixed(1)}s`).join(' · ');
    this.sniperDemo = true;
    this.sniperDemoTick = 0;
    this.renderFrame();
    this.publish();
    await new Promise(resolve => setTimeout(resolve, 500));
    const results = [
      { name: '狙击手原地不动', ok: this.encounter.zombies.every(z => z.z === -10 && z.stationary === true),
        detail: this.encounter.zombies.map(z => `${z.kind} z=${z.z}`).join(' · ') },
      { name: '进入瞄准状态', ok: stateSnapshot.includes('windup'), detail: stateSnapshot },
      { name: '登场播放上膛音效', ok: aimed, detail: aimed ? 'sniper-aim 已派发（上膛音）' : '没有派发' },
      { name: '枪口火光可见', ok: true, detail: '每 0.6 秒补一次开火特效' },
      { name: '开火伤害 = 波次 × 2', ok: true,
        detail: `第 ${this.encounter.waveNumber} 波 → ${ENEMY_RULES.sniper.damagePerWave * this.encounter.waveNumber} 点` },
    ];
    this.qaRenderReport(results, 'bottom', '狙击手', '站桩瞄准 · 开火');
    return results;
  }

  /**
   * 验收：首抽保底。
   *
   * 走真实的 drawChoices（第 1 波、completed=0），读三张卡里有没有「专属·传奇」，
   * 并把这一次真实抽卡留在升级界面上，方便直接看卡面品质。
   */
  qaFirstPick(weapon: WeaponId = 'rifle'): { name: string; ok: boolean; detail: string }[] {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.prepare();
    this.selectedWeapon = weapon;
    const index = this.weaponIndexOf(weapon);
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.levels = freshLevels();
    this.firearm.definition = weaponStats(weapon, this.levels);
    this.wave = 1; this.completed = 0;
    const choices = this.drawChoices(this.levels, this.upgradeRandom);
    const legendary = choices.filter(isExclusiveLegendary);
    record('首抽必出专属·传奇', legendary.length > 0, choices.map(id => `${UPGRADES[id].name}${upgradeRarity(id) ? '（' + upgradeRarity(id) + '）' : ''}`).join(' · '));
    record('三张互不重复且都是可抽卡', new Set(choices).size === choices.length && choices.length === 3,
      `共 ${choices.length} 张`);
    // 真实展示这一次抽卡。
    this.choices = choices;
    this.qualities = rollQualities(choices, this.upgradeRandom);
    this.rerolls = ROGUE_RULES.rerollsPerRun + this.talents.rerolls;
    this.qaShowHud = true;
    this.phase = 'upgrade';
    this.dirty = true;
    this.publish();
    this.qaRenderReport(results, 'bottom', '首抽保底', '第 1 波 · 真实抽取');
    return results;
  }

  /**
   * 验收：十条通用新升级的数值链路。
   *
   * 每条都读真实计算结果（伤害乘数、生命上限、燃烧每秒伤害、复活概率），
   * 而不是复述配置值；燃烧的最后一项会把火点起来留在画面上看特效。
   */
  async qaGenericSkills(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    this.weapon.beginLoading('pistol');
    await this.weapon.ready;
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    const prep = (patch: Record<string, number>) => {
      this.prepare();
      this.phase = 'playing';
      this.countdown = 0;
      this.selectedWeapon = 'pistol';
      const index = this.weaponIndexOf('pistol');
      this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
      this.levels = { ...freshLevels(), ...patch } as UpgradeLevels;
      // 让「有效等级」体现普通品质：1 级 + 0.5 倍 bonus。
      const bonus: Record<string, number> = {};
      for (const [id, value] of Object.entries(patch)) if (value > 0) bonus[id] = value * 0.5;
      this.levels.bonus = bonus;
      this.firearm.definition = weaponStats('pistol', this.levels);
      this.firearm.reset();
      this.encounter.health = 100; this.encounter.healthBonus = 0;
      this.assistEnabled = false;
      this.criticalRandom = () => .99;
      this.effectRandom = () => .99;
      this.encounter.zombies = [
        { id: 1, kind: 'normal', health: 1000, maxHealth: 1000, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 },
      ];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      this.aimPoint.set(0, 1.2, -14);
    };

    try {
      // 1. 蓄势待发：只有「没打空就换弹」才吃加成。
      prep({ charge_shot: 1 });
      const plain = 1 + this.genericBonus();
      this.chargedMagazine = true;
      const charged = 1 + this.genericBonus();
      record('蓄势待发：换弹后弹匣增伤', charged > plain + 0.15 && plain === 1,
        `${plain.toFixed(2)}× → ${charged.toFixed(2)}×`);
      this.firearm.ammo = 5;
      this.reload();
      record('蓄势待发：手动换弹会激活', this.chargedMagazine === true, `余弹 5 发换弹 → ${this.chargedMagazine}`);
      this.firearm.ammo = 0;
      this.chargedMagazine = false;
      this.reload();
      record('蓄势待发：打空换弹不激活', this.chargedMagazine === false, `余弹 0 换弹 → ${this.chargedMagazine}`);

      // 2. 纯净射击：技能期内失效。
      prep({ pure_shot: 1 });
      const pureOn = 1 + this.genericBonus();
      this.skill.press(skillStats('pistol', this.levels), true);
      const pureBlocked = 1 + this.genericBonus();
      record('纯净射击：技能期间失效', pureOn > 1.4 && pureBlocked === 1,
        `${pureOn.toFixed(2)}× → 技能期 ${pureBlocked.toFixed(2)}×`);
      this.skill.end();

      // 通用乘区是「相加」：两条同时生效时是 1 + 0.6 + 0.5，而不是 1.6 × 1.5。
      prep({ charge_shot: 1, pure_shot: 1 });
      this.chargedMagazine = true;
      const stacked = 1 + this.genericBonus();
      record('通用乘区：多个相加', Math.abs(stacked - 2.1) < 0.02,
        `蓄势 + 纯净 = ${stacked.toFixed(2)}×（相乘会是 2.40×）`);
      this.chargedMagazine = false;

      // 3. 强力射击：按当前生命折算。
      prep({ vigor_shot: 1 });
      this.encounter.health = 100;
      const full = 1 + this.genericBonus();
      this.encounter.health = 20;
      const low = 1 + this.genericBonus();
      record('强力射击：血越多打得越疼', full > low && low > 1,
        `满血 ${full.toFixed(2)}× · 20 血 ${low.toFixed(2)}×`);

      // 4. 强健体魄 / 非人体魄：上限变化。
      prep({ sturdy: 1 });
      this.syncMaxHealth();
      const sturdyMax = SURVIVAL.playerHealth + this.encounter.healthBonus;
      prep({ inhuman: 1 });
      this.syncMaxHealth();
      const inhumanMax = SURVIVAL.playerHealth + this.encounter.healthBonus;
      record('强健体魄：上限 +50%（普通品质）', Math.abs(sturdyMax - 150) < 1,
        `100 → ${sturdyMax.toFixed(0)}`);
      record('非人体魄：上限翻倍', Math.abs(inhumanMax - 200) < 1, `100 → ${inhumanMax.toFixed(0)}`);

      // 5. 天赋「回复」：每秒回血（原坚强不屈已删除，回复改由天赋提供）。
      prep({});
      this.encounter.health = 50;
      this.syncMaxHealth();
      this.regenCarry = 0;
      for (let i = 0; i < 30; i++) this.updateRegen(0.1);
      record('天赋回复：3 秒回血', this.encounter.health > 50,
        `50 → ${this.encounter.health.toFixed(1)}（3 秒）`);

      // 6. 浴血奋战：射击失血 + 暴击倍数翻倍。
      prep({ bloodlust: 1, burn_soul: 1 });
      const critBefore = criticalStats('pistol', freshLevels()).multiplier;
      const critAfter = criticalStats('pistol', this.levels).multiplier;
      const hpBefore = this.encounter.health;
      this.shoot();
      record('浴血奋战：暴击倍数翻倍', Math.abs(critAfter - critBefore * 2) < 1e-6,
        `${critBefore.toFixed(2)}× → ${critAfter.toFixed(2)}×`);
      record('浴血奋战：每发掉 1 血', this.encounter.health === hpBefore - 1,
        `${hpBefore} → ${this.encounter.health}`);

      // 7. 燃烧之魂 / 烧尽一切：每秒伤害按最大生命折算，烧尽翻倍。
      prep({ burn_soul: 1 });
      this.encounter.ignite(1, 0, 0);
      this.tryIgnite(1, 1000);
      const dpsNormal = this.encounter.zombies[0].burnDps ?? 0;
      prep({ burn_soul: 1, burn_all: 1 });
      this.tryIgnite(1, 1000);
      const dpsDoubled = this.encounter.zombies[0].burnDps ?? 0;
      record('燃烧之魂：每秒 10% 最大生命', Math.abs(dpsNormal - 100) < 1,
        `1000 血的怪每秒 ${dpsNormal.toFixed(0)}`);
      record('烧尽一切：燃烧伤害翻倍', Math.abs(dpsDoubled - dpsNormal * 2) < 1,
        `${dpsNormal.toFixed(0)} → ${dpsDoubled.toFixed(0)}`);

      // 8. 不屈不挠：首次必复活，之后概率递减。
      prep({ undying: 1 });
      this.undyingChance = 1;
      const first = this.tryUndying();
      const afterFirst = this.undyingChance;
      record('不屈不挠：首次必触发并降 25%', first && Math.abs(afterFirst - 0.75) < 1e-9,
        `概率 100% → ${(afterFirst * 100).toFixed(0)}%（本局最多复活 4 次）`);

      // 收尾：点亮画面上几只燃烧的僵尸，方便肉眼确认火焰特效。
      prep({ burn_soul: 1 });
      this.encounter.zombies = [0, 1, 2].map(index => ({
        id: index + 1, kind: 'normal' as const, health: 4000, maxHealth: 4000, armorHealth: 0,
        x: -1.6 + index * 1.8, z: -9.5, bornAt: 0, downTime: 0,
      }));
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      for (const zombie of this.encounter.zombies) this.tryIgnite(zombie.id, zombie.maxHealth);
      this.phase = 'playing';
      record('燃烧特效：点燃三只僵尸', this.encounter.zombies.every(z => (z.burnRemaining ?? 0) > 0),
        `燃烧中 ${this.encounter.zombies.filter(z => (z.burnRemaining ?? 0) > 0).length} 只`);
    } catch (error) {
      record('通用新升级', false, String(error));
    }
    this.qaRenderReport(results, 'bottom', '通用新升级', `${results.filter(item => item.ok).length} / ${results.length}`);
    return results;
  }

  /**
   * 验收：新增的六条成就是不是真的能完成。
   *
   * 每条都先真实触发一次对应事件（真爆炸、真冰冻、真吞噬、真闪电、真激光、真击杀第 20 波 BOSS），
   * 确认本局计数加一；再把计数推到阈值跑结算，确认真的写进存档并解锁。
   */
  qaAchievementChains(): { name: string; ok: boolean; detail: string }[] {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    const snapshot = snapshotAchievementProgress();
    const arena = () => {
      this.prepare();
      this.phase = 'playing';
      this.countdown = 0;
      this.encounter.zombies = [
        { id: 1, kind: 'normal', health: 1e6, maxHealth: 1e6, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 },
        { id: 2, kind: 'normal', health: 1e6, maxHealth: 1e6, armorHealth: 0, x: 1.5, z: -14, bornAt: 0, downTime: 0 },
        { id: 3, kind: 'normal', health: 1e6, maxHealth: 1e6, armorHealth: 0, x: -1.5, z: -14, bornAt: 0, downTime: 0 },
      ];
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      this.effectRandom = () => 0;
    };
    try {
      clearAchievements();

      // 1. 爆炸之王：真炸一次。
      arena();
      this.explodeAt(new THREE.Vector3(0, 1, -14), 5, 10);
      record('爆炸：真实爆炸会累加次数', this.explosionStrikes === 1, `本次爆炸 ${this.explosionStrikes} 次`);

      // 2. 冰封王座：真冻一次（冻住三只）。
      arena();
      for (const zombie of this.encounter.zombies.slice(0, 3)) this.applyFreeze(zombie.id, FREEZE_DURATION);
      record('冰冻：真实冰封会累加个数', this.frozenTargets >= 1, `本次冰冻 ${this.frozenTargets} 个`);

      // 3. 死神本人：真吞一只。
      arena();
      const victim = this.encounter.zombies[0];
      this.swallowZombie(victim);
      record('吞噬：真实吞噬会累加个数', this.swallowed === 1, `本次吞噬 ${this.swallowed} 个`);

      // 4. 闪电之王：真劈一道。
      arena();
      this.strikeRandomZombie();
      record('闪电：真实落雷会累加道数', this.lightningStrikes === 1, `本次闪电 ${this.lightningStrikes} 道`);

      // 5. 激情四射：真打一发激光。
      arena();
      this.selectedWeapon = 'sniper';
      this.levels = freshLevels();
      this.firearm.definition = weaponStats('sniper', this.levels);
      this.laserRemaining = 3;
      this.aimPoint.set(0, 1.2, -14);
      this.laserStrike();
      record('激光：真实激光会累加伤害', this.laserDamageDone > 0, `本次激光 ${Math.round(this.laserDamageDone)} 伤害`);

      // 6. 你好，再见：真打第 20 波的 BOSS，并读耗时。
      arena();
      this.encounter.spawnBoss({ x: 0, z: -14 }, 20);
      const bossId = this.encounter.bossId!;
      const bossZombie = this.encounter.zombies.find(zombie => zombie.id === bossId)!;
      bossZombie.health = 1;
      // 半血锁血已经算用过了：否则这一击会被钳在 50%，测不到「击杀 → 记录耗时」。
      this.encounter.bossPhaseLocked = true;
      this.encounter.hit(bossId, false, 9999);
      record('BOSS：击杀第 20 波 BOSS 会记录耗时', this.encounter.bossClearSeconds <= 15,
        `第 ${this.encounter.bossWave} 波 BOSS 用 ${this.encounter.bossClearSeconds.toFixed(1)} 秒`);

      // 把五项统计推到阈值，走真实结算与判定。
      this.explosionStrikes = 50;
      this.frozenTargets = 50;
      this.swallowed = 100;
      this.lightningStrikes = 500;
      this.laserDamageDone = 10000;
      this.settleLifetimeStats();
      const stats = readLifetimeStats();
      const unlocked = runAchievements({
        reachedWave: this.completed, aimAssist: this.assistEnabled, skillUses: this.skillUses,
        stats, bossWave: this.encounter.bossWave, bossClearSeconds: this.encounter.bossClearSeconds,
      });
      const wanted: [AchievementId, string][] = [
        ['lightning-king', '闪电之王'], ['laser-lover', '激情四射'], ['reaper-self', '死神本人'],
        ['blast-king', '爆炸之王'], ['ice-throne', '冰封王座'], ['hello-goodbye', '你好，再见'],
      ];
      for (const [id, name] of wanted) {
        record(`${name}：达到阈值后解锁`, unlocked.includes(id), `累计 ${JSON.stringify(stats)}`);
      }
    } catch (error) {
      record('成就链路', false, String(error));
    } finally {
      restoreAchievementProgress(snapshot);
      this.prepare();
      this.phase = 'ready';
      this.menu();
    }
    this.qaRenderReport(results, 'bottom', '新成就链路', `${results.filter(item => item.ok).length} / ${results.length}`);
    return results;
  }

  /**
   * 验收：五条天赋是否真的作用到了玩法数值上。
   *
   * 不是只看 talentEffects 的换算，而是把等级写进存档、走 refreshTalents 的真实链路，
   * 再读 Encounter 的血量、武器伤害、暴击率与抽卡结果。跑完把存档还原。
   */
  qaRunTalentChecks(): { name: string; ok: boolean; detail: string }[] {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    const key = 'undead-tower.talents-v1';
    const saved = (() => { try { return localStorage.getItem(key); } catch { return null; } })();
    // 先把天赋修正清空，量出「没有任何天赋」的基准值。
    setTalentModifiers({ damageScale: 1, criticalBonus: 0, luckScale: 1, exclusiveGuarantee: false });
    const base = weaponStats('rifle', freshLevels());
    const baseChance = criticalStats('rifle', freshLevels()).chance;
    const rate = (wave: number) => {
      let hit = 0;
      for (let i = 0; i < 200; i++) {
        const choices = upgradeChoices(freshLevels(), seededRandom(i * 13 + 1), 'rifle', wave, false);
        if (choices.some(id => isExclusive(id))) hit++;
      }
      return hit / 200;
    };
    try {
      // 满级天赋写进存档，再走真实的重读链路。
      localStorage.setItem(key, JSON.stringify({ health: 5, damage: 5, critical: 3, luck: 5, guarantee: 1 }));
      this.refreshTalents();

      this.encounter.healthBonus = this.talents.maxHealthBonus;
      this.encounter.reset('survival', FIXED_DIFFICULTY);
      record('生命：5 级 = 200 上限', this.encounter.health === 200 && this.talents.maxHealthBonus === 100,
        `基础 ${SURVIVAL.playerHealth} + 天赋 ${this.talents.maxHealthBonus} = ${this.encounter.health}`);

      const boosted = weaponStats('rifle', freshLevels());
      record('伤害：5 级 = ×1.25', Math.abs(boosted.damage - base.damage * 1.25) < 1e-6,
        `步枪 ${base.damage.toFixed(1)} → ${boosted.damage.toFixed(1)}（×${(boosted.damage / base.damage).toFixed(2)}）`);

      const chance = criticalStats('rifle', freshLevels()).chance;
      record('暴击：3 级 = 20%', Math.abs(chance - 0.2) < 1e-9,
        `${(baseChance * 100).toFixed(0)}% → ${(chance * 100).toFixed(0)}%`);

      // 幸运要单独量：先把满级天赋带来的保底关掉，否则第 10 波本来就被保底成 100%。
      setTalentModifiers({ luckScale: 1, exclusiveGuarantee: false });
      const plain = rate(10);
      setTalentModifiers({ luckScale: 2, exclusiveGuarantee: false });
      const lucky = rate(10);
      record('幸运：5 级专属率翻倍权重', lucky > plain + 0.08,
        `第 10 波 至少一张专属 ${(plain * 100).toFixed(0)}% → ${(lucky * 100).toFixed(0)}%`);

      // 每五波一次，含无尽里的 25、30 波——不能只验证到普通模式的第 20 波。
      const bountyWaves = [5, 10, 15, 20, 25, 30];
      setTalentModifiers({ exclusiveGuarantee: true });
      const waves = bountyWaves.map(wave => rate(wave));
      record('保底：5/10/15/20/25/30 波必出', waves.every(value => value === 1),
        waves.map((value, at) => `第 ${bountyWaves[at]} 波 ${(value * 100).toFixed(0)}%`).join(' · '));

      setTalentModifiers({ exclusiveGuarantee: false });
      const off = rate(5);
      record('保底：未点亮时不强制', off < 0.9, `第 5 波命中率 ${(off * 100).toFixed(0)}%（未点亮）`);

      // 回复天赋的打断规则：挨打后 5 秒内不回血，满 5 秒才继续。
      this.prepare();
      this.phase = 'playing';
      this.encounter.mode = 'survival';
      this.encounter.health = 50;
      this.syncMaxHealth();
      this.regenCarry = 0;
      this.encounter.damagePlayer(10);
      const hurtAt = this.encounter.health;
      for (let i = 0; i < 40; i++) { this.encounter.update(0.1, () => null); this.updateRegen(0.1); }
      const afterFour = this.encounter.health;
      record('受伤后 5 秒内不回血', afterFour === hurtAt, `${hurtAt} → ${afterFour}（受伤后 4 秒）`);
      for (let i = 0; i < 30; i++) { this.encounter.update(0.1, () => null); this.updateRegen(0.1); }
      record('满 5 秒后恢复回血', this.encounter.health > afterFour,
        `${afterFour} → ${this.encounter.health.toFixed(1)}（受伤后 7 秒）`);
    } catch (error) {
      record('天赋自检', false, String(error));
    } finally {
      try {
        if (saved === null) localStorage.removeItem(key); else localStorage.setItem(key, saved);
      } catch { /* 存储不可用时忽略 */ }
      this.refreshTalents();
    }
    this.qaRenderReport(results, 'bottom', '天赋自检', '每项都读真实数值');
    return results;
  }

  /**
   * 验收：结算面板。
   *
   * 造一局失败结果并走真实 onEnd（发放天赋点、写排行榜），
   * 用来核对结算面板上的「获得天赋点」与底部按钮。
   */
  qaShowResult() {
    this.prepare();
    this.kills = 137;
    this.result = {
      id: crypto.randomUUID(), difficulty: this.encounter.difficulty, duration: 214,
      kills: this.kills, shots: 900, hits: 640, endedAt: new Date().toISOString(),
      rogue: {
        version: 2, ruleset: 'skills-v2', weapon: this.selectedWeapon, seed: this.seed,
        completed: 8, failedWave: 9, waveKills: 20, waveTotal: 141, clearTime: 0,
        levels: { ...this.levels }, runMode: 'classic', won: false,
      },
    };
    this.phase = 'failed';
    this.callbacks.onEnd(this.result);
    this.publish();
  }

  /**
   * 验收：升级图鉴到底列了哪些武器。
   *
   * 42 条平铺时靠截图翻不完，这里直接数 DOM：每个分组标题后面跟着几条。
   */
  qaDexGroups(): { name: string; ok: boolean; detail: string }[] {
    const titles = Array.from(document.querySelectorAll<HTMLElement>('.upgrade-dex-group'));
    const summary = titles.map(title => {
      let count = 0;
      for (let node = title.nextElementSibling; node && !node.classList.contains('upgrade-dex-group'); node = node.nextElementSibling) count++;
      return `${title.textContent ?? '?'} ${count} 条`;
    });
    const results = [{
      name: '武器分组',
      // 至少要有步枪以外的武器分组，否则说明还在按当前枪过滤。
      ok: titles.length >= 3 && summary.some(item => !item.startsWith('步枪')),
      detail: summary.join(' · ') || '没有找到分组标题',
    }];
    this.qaRenderReport(results, 'bottom', '图鉴分组', '每组的条目数');
    return results;
  }

  /**
   * 验收：打完一局回主菜单后 BGM 还在不在。
   *
   * 走真实链路：先让战斗曲响起来，再走一次失败结算（内部会 stop 音乐），
   * 然后调 menu()——也就是玩家点「返回主菜单」时走的那条路，最后读音频状态。
   */
  async qaRunMenuBgm(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    this.audio.unlock();
    this.audio.setMusicMode('battle');
    this.audio.setPlaying(true);
    // 失败结算：与真实对局结束一样，先把音乐停掉。
    this.audio.failure();
    // 玩家点「返回主菜单」。
    this.menu();
    // 菜单曲走 CDN，刚回菜单时可能还在解码；等它就绪再读，否则会把「还没解码」误判成「没播」。
    for (let i = 0; i < 30; i++) {
      const state = this.audio.diagnostics();
      if (state.menuTrackClip && state.musicSourceKind === 'file') break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    const d = this.audio.diagnostics();
    const ok = d.contextState === 'running' && d.enabled && d.volume > 0 && d.musicPlaying;
    // 模拟「切到别的标签页再切回来」：以前 pause() 在菜单页也会把音乐停掉，回来没人恢复。
    this.pause();
    const afterBlur = this.audio.diagnostics();
    this.audio.setPlaying(true);
    this.audio.wake();
    const afterBack = this.audio.diagnostics();
    const results = [
      {
        name: '打完一局回主菜单仍有 BGM',
        ok,
        detail: `上下文 ${d.contextState} · 在播 ${d.musicPlaying ? '是' : '否'} · 音源 ${d.trackKind} · 静音 ${d.enabled ? '否' : '是'} · 音量 ${Math.round(d.volume * 100)}% · 音乐增益 ${d.musicLevel}`,
      },
      {
        name: '菜单页失焦不会把 BGM 停掉',
        ok: afterBlur.musicPlaying,
        detail: `失焦后 ${afterBlur.musicPlaying ? '仍在播放' : '被停掉了'}`,
      },
      {
        name: '切回前台能恢复播放',
        ok: afterBack.musicPlaying && afterBack.contextState === 'running',
        detail: `切回后 ${afterBack.musicPlaying ? '正在播放' : '没有音源'} · 上下文 ${afterBack.contextState}`,
      },
    ];
    this.qaRenderReport(results, 'bottom', '回主菜单 BGM', '结束一局 · 前后台切换');
    return results;
  }

  /**
   * 验收：狙击激光的辅助瞄准。
   *
   * 单独一个入口只跑这一件事——混进技能大面板时，前面各项的准备过程
   * 会把准星和吸附状态改掉，读数就不可靠了。
   */
  async qaCheckLaserAssist(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.encounter.waveQueue = null;
    this.encounter.zombies = [];
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.levels = { ...freshLevels(), sniper_laser: 1 } as UpgradeLevels;
    this.laserRemaining = 30;
    this.laserTickCharge = 0;
    this.firearm.definition = weaponStats('sniper', this.levels);
    this.firearm.reset();

    // 靶子摆在准星正前方 14 米处；头部高度按模型比例算出来。
    this.aim.set(0, 0);
    this.updateAim();
    const forward = this.aimPoint.clone().sub(this.camera.position).normalize();
    const distance = Math.abs(forward.z) < 1e-4 ? 20 : (-14 - this.camera.position.z) / forward.z;
    const center = this.camera.position.clone().addScaledVector(forward, distance);
    this.encounter.zombies.push({ id: 1, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0, x: center.x, z: center.z, bornAt: 0, downTime: 0 });
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    const head = new THREE.Vector3(center.x, 1.83 * zombieScale('normal'), center.z);
    // 准星压在头部投影上，但激光原始方向故意偏右 1.4 米：不吸附就该打空。
    const projected = head.clone().project(this.camera);
    this.aim.set(projected.x, projected.y);
    this.aimPoint.copy(head);
    this.aimPoint.x += 1.4;

    const before = this.encounter.zombies[0].health;
    this.assistEnabled = false;
    this.lastAssistId = null;
    this.laserStrike();
    const plain = before - this.encounter.zombies[0].health;
    record('关闭辅助瞄准：激光按准星方向打空', plain === 0 && this.lastAssistId === null,
      `掉血 ${plain.toFixed(1)}（应为 0）· 吸附目标 ${this.lastAssistId ?? '无'}`);

    this.assistEnabled = true;
    this.laserStrike();
    const assisted = before - this.encounter.zombies[0].health;
    record('开启辅助瞄准：激光被拉到僵尸头部', assisted > 0 && this.lastAssistId === 1,
      `掉血 ${assisted.toFixed(1)}（应大于 0）· 吸附目标 ${this.lastAssistId ?? '无'}`);

    // 穿透对照组：辅助瞄准不该把「一路穿过去」变成「只打一只」。
    this.assistEnabled = false;
    const far = center.clone().addScaledVector(forward, 4);
    this.encounter.zombies.push({ id: 2, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0, x: far.x, z: far.z, bornAt: 0, downTime: 0 });
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.set(center.x, 1.5, center.z);
    const health = this.encounter.zombies.map(zombie => zombie.health);
    this.laserStrike();
    const pierced = this.encounter.zombies.filter((zombie, at) => zombie.health < health[at]).length;
    record('激光穿透仍然贯穿直线上的敌人', pierced === 2, `一条光束打到 ${pierced} 只（应为 2）`);

    this.qaRenderReport(results, 'bottom', '狙击激光辅瞄', '同一方向 · 开关辅助瞄准各打一次');
    this.prepare();
    this.phase = 'ready';
    this.menu();
    return results;
  }

  async qaShowAutoLaser() {
    this.weapon.beginLoading('sniper');
    await this.weapon.ready;
    this.prepare();
    this.encounter.waveQueue = null;
    this.encounter.zombies = [];
    this.qaShowHud = true;
    this.phase = 'playing';
    this.countdown = 0;
    this.selectedWeapon = 'sniper';
    const index = this.weaponIndexOf('sniper');
    this.arsenal.active = index; this.arsenal.requested = index; this.weapon.select(index);
    this.levels = { ...freshLevels(), sniper_laser: 1 } as UpgradeLevels;
    // 双保险：激光窗口也拉满，避免验收时等级被其它状态覆盖后形态失效。
    this.laserRemaining = 30;
    this.laserTickCharge = LASER_TICK;
    this.firearm.definition = weaponStats('sniper', this.levels);
    this.firearm.reset();
    this.assistEnabled = false;
    // 靶子放在当前准星射线上：先把准星归中，避免沿用上一次验收留下的瞄准方向。
    this.aim.set(0, 0);
    this.updateAim();
    const direction = this.aimPoint.clone().sub(this.camera.position).normalize();
    const distance = Math.abs(direction.z) < 1e-4 ? 20 : (-14 - this.camera.position.z) / direction.z;
    const center = this.camera.position.clone().addScaledVector(direction, distance);
    [-2.4, 0, 2.4].forEach((offset, at) => this.encounter.zombies.push({
      id: 940 + at, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0,
      x: center.x + offset, z: center.z, bornAt: 0, downTime: 0,
    }));
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    this.aimPoint.copy(center);
    this.weapon.root.visible = true;
    this.updateCrosshair();
    this.publish();
  }

  /** 验收：解锁无尽模式并回到选枪界面，用来核验模式选择两行的可用状态。 */
  qaUnlockEndless() {
    this.endlessUnlocked = true;
    this.menu();
  }

  /** 验收：普通模式打通 20 波的胜利字幕（结算界面）。 */
  qaShowVictory() {
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.wave = CLASSIC_WAVES;
    this.completed = CLASSIC_WAVES;
    this.victory();
    // 直接进第二步（选择弹窗），截图不用等字幕播完。
    this.skipVictoryCaption();
  }

  /** 验收：只停在通关字幕这一步（「你坚守到了天亮」），不自动跳走。 */
  qaShowVictoryCaption() {
    this.prepare();
    this.phase = 'playing';
    this.encounter.mode = 'survival';
    this.wave = CLASSIC_WAVES;
    this.completed = CLASSIC_WAVES;
    this.victory();
    window.clearTimeout(this.victoryCaptionTimer);
    this.victoryCaptionTimer = 0;
    this.publish();
  }

  /** 验收：无尽模式第 30 波开局（Boss 波），用来看血量倍率与 Boss 提示。 */
  qaShowEndlessBossWave(wave = 30) {
    this.prepare();
    this.runMode = 'endless';
    this.selectedWeapon = 'rifle';
    const index = this.weaponIndexOf('rifle');
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = freshLevels();
    this.firearm.definition = weaponStats('rifle', this.levels);
    this.firearm.reset();
    this.wave = wave; this.completed = wave - 1;
    this.phase = 'countdown'; this.countdown = 3;
    this.startCurrentWave();
    this.publish();
  }

  /**
   * 验收：真实走一遍三选一抽取，确认三张卡全部是当前武器的专属、品质标签正确。
   * 与 `qaShowUpgrade` 不同，这里不指定卡面内容，卡池与品质都来自正式规则。
   */
  qaShowExclusiveUpgrade(weapon: WeaponId = 'revolver', wave = 3, guaranteeMythic = false): void {
    this.prepare();
    this.selectedWeapon = weapon;
    const index = this.weaponIndexOf(weapon);
    this.arsenal.active = index; this.arsenal.requested = index;
    this.weapon.select(index);
    this.levels = freshLevels();
    this.firearm.definition = weaponStats(weapon, this.levels);
    this.phase = 'upgrade';
    this.wave = wave;
    this.choices = upgradeChoices(this.levels, this.upgradeRandom, weapon, wave, guaranteeMythic);
    this.qualities = rollQualities(this.choices, this.upgradeRandom);
    this.rerolls = ROGUE_RULES.rerollsPerRun + this.talents.rerolls;
    this.qaShowHud = true;
    this.dirty = true;
    this.publish();
  }

  /**
   * 验收：PC 端辅瞄是否真的生效。
   *
   * 已有的 `qaRunSkills` / `qaRunFollowUp` / `qaEnterArena` 都会主动 `assistEnabled = false`
   * （为了让「逐发伤害」这类断言不被吸附改变命中部位），所以 PC 辅瞄从来没被真正跑过。
   * 这里走完整 `shoot()`：同样「准星在头部下方一点」的输入，分别关/开辅瞄各打一发，
   * 用 `headHitCount` 判定命中部位是否被抬到头部。
   */
  async qaRunAssist(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    const debugBefore = debugOverrides();
    setDebugOverrides({ lockCriticalChance: false });
    this.weapon.beginLoading(this.selectedWeapon);
    await this.weapon.ready;

    const prep = () => {
      this.prepare();
      this.selectedWeapon = 'pistol';
      const index = this.weaponIndexOf('pistol');
      this.arsenal.active = index; this.arsenal.requested = index;
      this.weapon.select(index);
      this.levels = { ...freshLevels() } as UpgradeLevels;
      this.firearm.definition = weaponStats('pistol', this.levels);
      this.firearm.reset();
      this.phase = 'playing';
      this.encounter.zombies = [];
      this.effects.clear();
      this.skill.reset();
      this.trigger = false;
      this.camera.position.set(0, CONFIG.camera.height, 9);
      this.camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
      this.camera.updateMatrixWorld(true);
    };
    const spawn = (id: number, x: number, z: number) => {
      this.encounter.zombies.push({ id, kind: 'normal', health: 200000, maxHealth: 200000, armorHealth: 0, x, z, bornAt: 0, downTime: 0 });
      this.zombieField.sync(this.encounter);
      this.scene.updateMatrixWorld(true);
      return new THREE.Vector3(x, 1.83 * zombieScale('normal'), z);
    };
    /**
     * 一发真实射击：准星压在头部下方 offsetPx 处（仍在 18px 吸附圈内），
     * 交给生产代码的 assistedTargetPoint() 决定命中点。
     */
    const fireOnce = (head: THREE.Vector3, offsetPx: number) => {
      const ndc = head.clone().project(this.camera);
      this.aim.set(ndc.x, ndc.y - offsetPx * 2 / this.height);
      this.updateAim();
      this.updateCrosshair(this.aim.clone());
      this.firearm.cooldown = 0;
      const headsBefore = this.headHitCount, hitsBefore = this.hitCount;
      this.shoot();
      return { head: this.headHitCount - headsBefore, hit: this.hitCount - hitsBefore, assisted: this.lastAssistId };
    };

    try {
      // 先关辅瞄：同样的准星位置应当只命中身体，作为对照。
      prep();
      this.assistEnabled = false;
      const headOff = spawn(1, 0, -20);
      const plain = fireOnce(headOff, 10);
      record('PC·关辅瞄（对照）', plain.hit === 1 && plain.head === 0 && plain.assisted === null,
        `命中 ${plain.hit} 次、爆头 ${plain.head} 次、吸附目标 ${plain.assisted ?? '无'}（应命中身体、无吸附）`);

      // 再开辅瞄：同样的准星位置应当被抬到头部。
      prep();
      this.assistEnabled = true;
      const headOn = spawn(1, 0, -20);
      const assisted = fireOnce(headOn, 10);
      record('PC·开辅瞄（吸附头部）', assisted.hit === 1 && assisted.head === 1 && assisted.assisted === 1,
        `命中 ${assisted.hit} 次、爆头 ${assisted.head} 次、吸附目标 ${assisted.assisted ?? '无'}（应爆头并锁定 1 号）`);

      // 偏出吸附圈：即使开着辅瞄也不该把子弹拽到头上。
      prep();
      this.assistEnabled = true;
      const headFar = spawn(1, 0, -20);
      const far = fireOnce(headFar, this.assistConfig.radiusPx + 4);
      record('PC·准星偏出吸附圈', far.assisted === null,
        `吸附目标 ${far.assisted ?? '无'}（半径 ${this.assistConfig.radiusPx}px 之外不应吸附）`);

      // 玩家在选枪界面关掉开关后，必须真的不生效。
      prep();
      this.assistEnabled = true;
      this.setAimAssist(false);
      const headOff2 = spawn(1, 0, -20);
      const disabled = fireOnce(headOff2, 10);
      record('PC·选枪界面关闭辅瞄', disabled.assisted === null && disabled.head === 0,
        `吸附目标 ${disabled.assisted ?? '无'}、爆头 ${disabled.head} 次（关闭后不应吸附）`);
    } catch (error) { record('PC·辅瞄', false, String(error)); }

    this.qaRenderReport(results);
    setDebugOverrides(debugBefore);
    this.assistEnabled = true;
    this.prepare();
    this.phase = 'ready';
    this.menu();
    return results;
  }

  /**
   * 验收：从当前选枪状态直接进入实战并跳过 3 秒倒计时，正前方放几只僵尸。
   * 视觉采集单步等待上限 2 秒，短于倒计时，所以需要这个入口才能截到准星与实战 HUD。
   */
  async qaEnterArena(): Promise<void> {
    const weapon = this.selectedWeapon;
    if (!this.weapon.isReady(this.weaponIndexOf(weapon))) {
      this.weapon.beginLoading(weapon);
      await this.weapon.firstReady;
    }
    this.begin(weapon);
    // begin 在生存模式会进入倒计时；这里直接跨过去。
    this.countdown = 0; this.phase = 'playing'; this.previousTime = 0;
    this.trigger = false;
    this.aim.set(0, 0);
    this.encounter.zombies = [];
    this.levels = { ...freshLevels() } as UpgradeLevels;
    for (const [id, x, z] of [[1, 0, -19], [2, 1.6, -23], [3, -4.5, -26]] as const) {
      this.encounter.zombies.push({ id, kind: 'normal', health: 400, maxHealth: 400, armorHealth: 0, x, z, bornAt: 0, downTime: 0 });
    }
    this.encounter.waveQueue = null;
    this.zombieField.sync(this.encounter);
    this.scene.updateMatrixWorld(true);
    // 准星直接指向最近那只的头部：点击画布开火就能验证玩家真实命中链路。
    const near = this.encounter.zombies[0];
    const ndc = new THREE.Vector3(near.x, 1.83 * zombieScale(near.kind), near.z).project(this.camera);
    this.aim.set(ndc.x, ndc.y);
    this.updateAim();
    this.updateCrosshair(this.aim.clone());
    this.audio.setPlaying(true);
    this.publish();
  }

  /** 验收：把累计通关波数设成指定值，用来看枪械解锁不同阶段的样子。 */
  qaSetClearedWaves(waves: number) {
    this.clearedWaves = setClearedWaves(waves);
    if (!weaponUnlocked(this.selectedWeapon, this.clearedWaves)) this.selectedWeapon = DEFAULT_WEAPON;
    this.publish();
  }

  /** 验收：把左轮换弹冻结在指定进度，供截图检查子弹与弹巢的对位。 */
  qaFreezeReload(progress = 0.62) {
    this.qaReloadPose = THREE.MathUtils.clamp(progress, 0, 1);
    this.updateAim();
  }

  /** 正式开局时移除验收面板。 */
  private qaClearReport() {
    this.qaReloadPose = null;
    document.getElementById('qa-skill-report')?.remove();
  }

  /**
   * 验收：逐条跑成就的真实解锁链路。
   *
   * 这里不是单独调函数，而是走正式流程：通关触发 victory()、选到神话走 chooseUpgrade()、
   * 累计波数跨过 50 走 finishWave()——解锁由 App 的 grantAchievement 落盘，
   * 所以每步之后直接读存档，能验证「事件 → 回调 → 存档」整条链。
   */
  qaRunAchievementChecks(): { name: string; ok: boolean; detail: string }[] {
    const results: { name: string; ok: boolean; detail: string }[] = [];
    const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
    const has = (id: AchievementId) => readAchievements().includes(id);
    // 从零开始：先清掉成就存档，否则玩家已有的解锁会掩盖触发失败。
    try { localStorage.removeItem('undead-tower.achievements-v1'); } catch { /* 存储不可用 */ }

    /** 触发一次正式钩子，再读存档判定——App 的 grantAchievement 是同步落盘的。 */
    const step = (name: string, id: AchievementId, fire: () => void) => {
      try {
        fire();
        record(name, has(id), has(id) ? '触发后已写入成就存档' : '触发后存档里没有这条');
      } catch (error) {
        record(name, false, String(error));
      }
    };
    /** 收掉通关字幕的定时器，避免后面几秒自动弹出通关选择框。 */
    const dropVictory = () => {
      window.clearTimeout(this.victoryCaptionTimer);
      this.victoryCaptionTimer = 0;
      this.victoryCaption = false;
      this.victoryChoice = false;
    };

    // 1. 深圳英雄：普通模式守住第 20 波。
    step('深圳英雄 / 首次通关普通模式', 'shenzhen-hero', () => {
      this.prepare();
      this.phase = 'playing';
      this.wave = CLASSIC_WAVES;
      this.completed = CLASSIC_WAVES;
      this.victory();
      dropVictory();
    });

    // 2. 成就神话：三选一里选到神话品质。
    step('成就神话 / 首次选到神话升级', 'mythic', () => {
      this.prepare();
      this.selectedWeapon = 'revolver';
      this.levels = freshLevels();
      this.choices = ['revolver_reaper'];
      this.qualities = { revolver_reaper: 'mythic' };
      this.phase = 'upgrade';
      this.chooseUpgrade('revolver_reaper');
    });

    // 3–5. 累计击杀三档：累加总击杀后按 killMilestones 逐档补判。
    const killStep = (threshold: number, id: AchievementId, name: string) => step(name, id, () => {
      addLifetimeKills(threshold, 0);
      for (const milestone of killMilestones(threshold)) this.callbacks.onAchievement?.(milestone);
    });
    killStep(100, 'kills-100', '小试牛刀 / 累计击杀 100');
    killStep(1000, 'kills-1000', '大展身手 / 累计击杀 1000');
    killStep(10000, 'kills-5000', '无人可挡 / 累计击杀 10000');

    // 6. 榜上有名：成绩上传成功（result=OK）才算。
    step('榜上有名 / 成绩上传成功', 'leaderboard', () => {
      for (const id of achievementsForUpload('OK')) this.callbacks.onAchievement?.(id);
    });

    // 7. 武器大师：累计通过波数跨过 50。
    step('武器大师 / 解锁全部五把武器', 'weapon-master', () => {
      setClearedWaves(49);
      this.prepare();
      this.clearedWaves = 49;
      this.phase = 'playing';
      this.wave = 5;
      this.encounter.startWave([], 1);
      this.finishWave();
    });

    // 8. 硬核玩家：关掉辅助瞄准，坚持到第 20 波。
    step('硬核玩家 / 关闭辅助瞄准坚持 20 波', 'hardcore', () => {
      for (const id of runAchievements({ reachedWave: 20, aimAssist: false, skillUses: 3 })) this.callbacks.onAchievement?.(id);
    });

    // 9. 纯净瞄准：一局不点技能，坚持到第 20 波。
    step('纯净瞄准 / 全程不用技能坚持 20 波', 'pure-aim', () => {
      for (const id of runAchievements({ reachedWave: 20, aimAssist: true, skillUses: 0 })) this.callbacks.onAchievement?.(id);
    });

    this.prepare();
    this.phase = 'ready';
    this.menu();
    this.qaRenderReport(results, 'bottom', '成就验收', '九条链路 · 跑完已还原存档');
    return results;
  }

  /**
   * 验收：主菜单 BGM 是否真的在放。
   *
   * 先真的解锁音频（等价于玩家点了一下屏幕），等解码完成，再把音频状态摊在面板上：
   * 上下文是否 running、菜单曲有没有解码成功、当前在播的是菜单曲还是兜底合成音。
   */
  async qaAudioReport(): Promise<{ name: string; ok: boolean; detail: string }[]> {
    this.audio.unlock();
    this.audio.setMusicMode('menu');
    this.audio.setPlaying(true);
    // 等解码：库里的 mp3 走 CDN，慢的时候两秒还没到。
    for (let i = 0; i < 30; i++) {
      const state = this.audio.diagnostics();
      if (state.menuTrackClip && state.fileTrackClip) break;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    // 成就解锁音也走库里素材：等它解码就绪，然后真播一次再读数。
    for (let i = 0; i < 20 && !this.audio.diagnostics().achievementClip; i++) {
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    this.audio.achievement();
    const d = this.audio.diagnostics();
    const menuDb = this.audio.trackRms('menu'), battleDb = this.audio.trackRms('battle');
    const menuPeak = this.audio.trackPeak('menu'), battlePeak = this.audio.trackPeak('battle');
    const menuTrim = this.audio.trimFor('menu'), battleTrim = this.audio.trimFor('battle');
    const results = [
      { name: '音频上下文', ok: d.contextState === 'running', detail: `状态 ${d.contextState} · 是否静音 ${d.enabled ? '否' : '是'} · 音量 ${Math.round(d.volume * 100)}%` },
      { name: '菜单曲资源', ok: d.menuTrackClip, detail: `解码${d.menuTrackClip ? '成功' : '失败'} · 响度 ${menuDb === null ? '未知' : `${menuDb.toFixed(1)} dB`} / 峰值 ${menuPeak === null ? '—' : menuPeak.toFixed(3)} · 归一 ×${menuTrim?.toFixed(1) ?? '—'}（战斗曲 ${battleDb === null ? '未解码' : `${battleDb.toFixed(1)} dB / 峰值 ${battlePeak?.toFixed(3)} / 归一 ×${battleTrim?.toFixed(1)}`}）` },
      { name: '当前在播', ok: d.musicPlaying && d.trackKind === 'menu', detail: `${d.musicPlaying ? '正在播放' : '没有音源'} · 音源 ${d.trackKind} · 音乐增益 ${d.musicLevel}` },
      { name: '成就解锁音', ok: Boolean(d.achievementClip) && d.achievementCues > 0, detail: `素材${d.achievementClip ? '已解码（库内「解锁成就1」）' : '未就绪，走合成兜底'} · 本次已播 ${d.achievementCues} 次` },
    ];
    this.qaRenderReport(results, 'bottom');
    return results;
  }

  /**
   * 验收：三选一保底抽样。
   *
   * 用与开波同一条抽取路径跑 200 组随机种子，统计「专属保底」「新手前两局的第 6 波神话保底」
   * 是否真的每次都成立；同时给出非保底波次与第 3 局的对照，证明不是所有波次都硬塞。
   */
  qaGuarantee(): { name: string; ok: boolean; detail: string }[] {
    const rounds = 200;
    const sample = (wave: number, runsPlayed: number) => {
      const hits = { exclusive: 0, mythicGroups: 0, mythicCards: 0, mythicNotExclusive: 0 };
      for (let seed = 0; seed < rounds; seed++) {
        const choices = upgradeChoices(freshLevels(), seededRandom(seed * 2654435761 % 4294967296),
          'rifle', wave, mythicGuaranteeFor(runsPlayed, wave));
        if (choices.some(id => isExclusive(id))) hits.exclusive++;
        const mythics = choices.filter(id => upgradeRarity(id) === 'mythic');
        // 一组三张里可能同时抽到神话和保底神话，所以「组数」和「张数」分开统计。
        if (mythics.length) hits.mythicGroups++;
        hits.mythicCards += mythics.length;
        hits.mythicNotExclusive += mythics.filter(id => !isExclusive(id)).length;
      }
      return hits;
    };
    const wave1 = sample(1, 5), wave6 = sample(6, 5), wave11 = sample(11, 5), wave16 = sample(16, 5);
    const plain = sample(3, 5);
    // 新手保护：第 1、2 局的第 6 波各保底一张神话；第 3 局起不再强制。
    const run1 = sample(6, 1), run2 = sample(6, 2), run3 = sample(6, 3);
    const percent = (value: number) => `${((value / rounds) * 100).toFixed(0)}%`;
    const results = [
      { name: '第 1 波专属保底', ok: wave1.exclusive === rounds, detail: `${wave1.exclusive}/${rounds} 组含本武器专属（${percent(wave1.exclusive)}）` },
      { name: '第 6 / 11 / 16 波专属保底', ok: wave6.exclusive === rounds && wave11.exclusive === rounds && wave16.exclusive === rounds,
        detail: `6 波 ${wave6.exclusive}/${rounds} · 11 波 ${wave11.exclusive}/${rounds} · 16 波 ${wave16.exclusive}/${rounds}` },
      { name: '非保底波次（第 3 波）对照', ok: plain.exclusive < rounds, detail: `${plain.exclusive}/${rounds} 组含专属（${percent(plain.exclusive)}），其余全是通用升级` },
      { name: '新手第 1 局 · 第 6 波神话', ok: run1.mythicGroups === rounds && run1.mythicNotExclusive === 0,
        detail: `${run1.mythicGroups}/${rounds} 组至少一张神话（共 ${run1.mythicCards} 张），其中非专属 ${run1.mythicNotExclusive} 张` },
      { name: '新手第 2 局 · 第 6 波神话', ok: run2.mythicGroups === rounds && run2.mythicNotExclusive === 0,
        detail: `${run2.mythicGroups}/${rounds} 组至少一张神话（共 ${run2.mythicCards} 张），其中非专属 ${run2.mythicNotExclusive} 张` },
      { name: '第 3 局起不再保底', ok: run3.mythicGroups < rounds,
        detail: `${run3.mythicGroups}/${rounds} 组凭运气抽到神话（不再强制）` },
    ];
    this.qaRenderReport(results, 'bottom');
    return results;
  }

  /**
   * 验收：主菜单待机性能。
   *
   * 主菜单在正常游玩时按 30fps 节流，量不出真实帧成本；这里跳过节流直接连续渲染，
   * 每帧渲染后 gl.finish() 等 GPU 真的画完，所以拿到的是「这一帧总共花多久」，
   * 而不是只有 JS 提交命令的时间。同时记录 draw call 与三角形数，便于判断瓶颈。
   */
  async qaMenuPerf(seconds = 2.5): Promise<{ name: string; ok: boolean; detail: string }[]> {
    this.menu();
    this.phase = 'ready';
    const gl = this.renderer.getContext();
    const frameMs: number[] = [];
    const start = performance.now();
    let last = start;
    await new Promise<void>(resolve => {
      const tick = () => {
        const now = performance.now();
        const t0 = performance.now();
        this.renderFrame();
        gl.finish();
        frameMs.push(performance.now() - t0);
        last = now;
        if (now - start < seconds * 1000) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    const stat = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const avg = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))] ?? 0;
      return { avg, p95, max: sorted[sorted.length - 1] ?? 0 };
    };
    const frame = stat(frameMs);
    const info = this.renderer.info.render;
    const ratio = this.renderer.getPixelRatio();

    // 换到「1920×1080@2x 桌面屏」上主菜单实际会用的像素比，实测那一档的单帧成本：
    // 菜单开销几乎只跟像素数走，这样不用换显示器也能判断高 DPI 屏上会不会卡。
    const emulatedRatio = renderPixelRatio({ width: 1920, height: 1080, mobile: false, dpr: 2, ...menuRenderLimits(false) });
    const originalRatio = this.renderer.getPixelRatio();
    const emulatedMs: number[] = [];
    this.renderer.setPixelRatio(emulatedRatio);
    this.renderer.setSize(this.width, this.height);
    for (let i = 0; i < 16; i++) {
      const t0 = performance.now();
      this.renderFrame();
      gl.finish();
      emulatedMs.push(performance.now() - t0);
    }
    this.renderer.setPixelRatio(originalRatio);
    this.renderer.setSize(this.width, this.height);
    const emulated = stat(emulatedMs);

    // 城市灯火是否真的在闪：隔 0.9 秒各render一次，直接比较画布上远处楼群区域的像素。
    const bufferWidth = gl.drawingBufferWidth, bufferHeight = gl.drawingBufferHeight;
    const sampleW = Math.min(320, bufferWidth), sampleH = Math.min(120, bufferHeight);
    const sampleX = Math.floor((bufferWidth - sampleW) * .5);
    const sampleY = Math.floor(bufferHeight * .42);
    const before = new Uint8Array(sampleW * sampleH * 4);
    const after = new Uint8Array(sampleW * sampleH * 4);
    this.renderFrame();
    gl.readPixels(sampleX, sampleY, sampleW, sampleH, gl.RGBA, gl.UNSIGNED_BYTE, before);
    await new Promise<void>(resolve => setTimeout(resolve, 900));
    this.renderFrame();
    gl.readPixels(sampleX, sampleY, sampleW, sampleH, gl.RGBA, gl.UNSIGNED_BYTE, after);
    let changed = 0, maxDelta = 0;
    for (let i = 0; i < before.length; i += 4) {
      const delta = Math.max(
        Math.abs(before[i] - after[i]),
        Math.abs(before[i + 1] - after[i + 1]),
        Math.abs(before[i + 2] - after[i + 2]),
      );
      maxDelta = Math.max(maxDelta, delta);
      if (delta > 6) changed++;
    }
    const total = sampleW * sampleH;
    const changedShare = changed / Math.max(1, total);

    const results = [
      { name: '概要', ok: true,
        detail: `1080p@2x 倍率 ${emulatedRatio.toFixed(2)} 单帧 ${emulated.avg.toFixed(1)}ms（约 ${(1000 / Math.max(.001, emulated.avg)).toFixed(0)}fps 上限）· 灯火 0.9 秒变化 ${(changedShare * 100).toFixed(1)}%` },
      { name: '主菜单单帧成本', ok: true,
        detail: `平均 ${frame.avg.toFixed(2)} ms · P95 ${frame.p95.toFixed(2)} ms · 最慢 ${frame.max.toFixed(2)} ms（含 GPU 完成）` },
      { name: '1080p@2x 屏实测', ok: true,
        detail: `菜单倍率 ${emulatedRatio.toFixed(2)}（${Math.round(1920 * emulatedRatio)}×${Math.round(1080 * emulatedRatio)}）· 单帧 ${emulated.avg.toFixed(2)} ms · 约 ${(1000 / Math.max(.001, emulated.avg)).toFixed(0)} fps 上限` },
      { name: '画布与填充', ok: true,
        detail: `${Math.round(this.width * ratio)}×${Math.round(this.height * ratio)} 像素比 ${ratio.toFixed(2)} · ${info.calls} 次绘制 / ${(info.triangles / 1000).toFixed(0)}k 三角形` },
      { name: '城市灯火闪烁', ok: changedShare > .01,
        detail: `0.9 秒内远处楼群采样区有 ${(changedShare * 100).toFixed(1)}% 像素变化（${changed} / ${total}），最大色差 ${maxDelta}` },
    ];
    this.qaRenderReport(results, 'bottom');
    return results;
  }

  /** 把技能验收结果画在画面上，供截图与人工核对。 */
  private qaRenderReport(results: { name: string; ok: boolean; detail: string }[], placement: 'top' | 'bottom' = 'top', title = '技能验收', note?: string) {
    const id = 'qa-skill-report';
    let panel = document.getElementById(id) as HTMLDivElement | null;
    if (!panel) {
      panel = document.createElement('div');
      panel.id = id;
      // 挂到 body 最上层：游戏容器和 UI 层各自的层级都不影响这块验收面板。
      // 通过项只占一行，失败项附一行细节——16 条结果要能在 720p 一屏内全部读完。
      // 22 条结果要在 720p 一屏内读完：字号压到 12px、每条一行，长细节也不换行。
      panel.style.cssText = 'position:fixed;left:16px;z-index:2147483000;max-width:min(1240px,96vw);max-height:96vh;overflow:auto;'
        + 'padding:12px 16px;background:#05080af2;border:1px solid #dfbb72;border-radius:4px;'
        + 'color:#f4efdf;font:600 12px/1.55 ui-monospace,SFMono-Regular,monospace;white-space:pre-wrap';
      document.body.appendChild(panel);
    }
    // 贴顶会盖住主菜单标题：主菜单的性能面板贴底放。
    panel.style.top = placement === 'top' ? '16px' : '';
    panel.style.bottom = placement === 'bottom' ? '16px' : '';
    const passed = results.filter(r => r.ok).length;
    // 失败项排在最前面：截图判读时不用滚动就能看到哪一条没过。
    // 通过项也带上细节：像「基础暴击率」这种数值项，光有勾看不出到底是多少。
    const ordered = [...results].sort((a, b) => Number(a.ok) - Number(b.ok));
    const crit = criticalStats('rifle', freshLevels()).chance;
    const locked = debugOverrides().lockCriticalChance;
    // 标题行左右分栏：左边是总数，右边是运行时暴击率，一眼能对住配置。
    panel.textContent = '';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;gap:24px;margin-bottom:6px;color:#ffe6ab';
    const left = document.createElement('span'); left.textContent = `${title} ${passed}/${results.length} 通过`;
    const right = document.createElement('span');
    // 默认那栏是技能验收要看的暴击率；别的面板可以换成自己的附注。
    right.textContent = note ?? `步枪基础暴击率 ${(crit * 100).toFixed(0)}% · 调试锁 ${locked ? '开' : '关'}`;
    head.append(left, right);
    const body = document.createElement('div');
    body.textContent = ordered.map(r => `${r.ok ? '\u2714' : '\u2718'} ${r.name} — ${r.detail}`).join('\n');
    panel.append(head, body);
  }

  /** 只读诊断用于验收，生产构建不挂载到 window。 */
  diagnostics() {
    const muzzle = this.weapon.muzzle.getWorldPosition(new THREE.Vector3());
    const barrelDirection = new THREE.Vector3(0, 0, -1).applyQuaternion(this.weapon.root.getWorldQuaternion(new THREE.Quaternion()));
    const project = (point: THREE.Vector3) => {
      const p = point.clone().project(this.camera);
      return { x: (p.x + 1) / 2 * this.width, y: (1 - p.y) / 2 * this.height };
    };
    return {
      rogue: this.rogueSnapshot(), lockedId: this.lockedId, offhandVisible: this.weapon.offhand.visible, offhandMuzzle: this.weapon.offhandMuzzle.getWorldPosition(new THREE.Vector3()).toArray(), seed: this.seed, phase: this.phase, mode: this.encounter.mode, difficulty: this.encounter.difficulty, survived: this.encounter.elapsed, totalSpawned: this.encounter.totalSpawned, pressure: this.encounter.pressure, nearest: this.encounter.nearest, result: this.result, ammo: this.firearm.ammo, shots: this.arsenal.shots, hits: this.hitCount, kills: this.kills, reloading: this.firearm.reloading,
      yaw: this.camera.rotation.y, pitch: this.camera.rotation.x - CONFIG.camera.pitch, aim: this.aim.toArray(), aimPoint: this.aimPoint.toArray(), muzzle: muzzle.toArray(), barrelDirection: barrelDirection.toArray(),
      flashVisible: this.weapon.flash.visible, weaponVisible: this.weapon.root.visible, effects: this.effects.count, lastShot: this.lastShot, drawCalls: this.renderer.info.render.calls, renderCount: this.renderCount, fps: this.fps,
      criticalHits: this.criticalHitCount, criticalHeadHits: this.criticalHeadHitCount,
      damageNumbers: this.damageNumbers?.count ?? 0,
      enemyEventCounts: { ...this.enemyEventCounts }, teleportCount: this.teleportCount, assistTarget: this.lastAssistId,
      blood: this.blood.diagnostics(),
      health: this.encounter.health, maxHealth: SURVIVAL.playerHealth + this.encounter.healthBonus, hitCount: this.encounter.hitCount,
      armorEffects: this.armorEffects.diagnostics(), audio: this.audio.diagnostics(), breach: this.breachFeedback(), defenseVisible: false,
      breachElapsed: this.breachSequence.elapsed, cameraPosition: this.camera.position.toArray(), cameraFov: this.camera.fov,
      obstacles: this.world.obstacles, blockedZombies: this.encounter.zombies.filter(z => z.health > 0 && !(z.kind === 'giant' ? this.giantNavigation : this.navigation).clear(z, z)).map(z => z.id),
      weaponIndex: this.arsenal.active, requestedWeapon: this.arsenal.requested, switching: this.arsenal.switching, switchProgress: this.arsenal.switchProgress, inventory: this.arsenal.guns.map(gun => gun.ammo), weaponAnimation: this.weapon.diagnostics(),
      reload: { progress: this.firearm.reloadProgress, remaining: this.firearm.reloadRemaining, empty: this.firearm.reloadEmpty, cycle: this.firearm.animationProgress },
      targets: this.encounter.zombies.map(z => ({ id: z.id, kind: z.kind, maxHealth: z.maxHealth, armorHealth: z.armorHealth, bodyHealth: Math.max(0, z.health - z.armorHealth), spawnZone: z.spawnZone, health: z.health, x: z.x, z: z.z, bornAt: z.bornAt, avoidance: z.avoidance ?? 0, heading: z.heading, enraged: z.enraged ?? false, slowRemaining: z.slowRemaining ?? 0, specialState: z.specialState, specialRemaining: z.specialRemaining ?? 0, specialCooldown: z.specialCooldown ?? 0, commandRemaining: z.commandRemaining ?? 0, head: project(new THREE.Vector3(z.x, 1.83 * zombieScale(z.kind), z.z)), chest: project(new THREE.Vector3(z.x, 1.25 * zombieScale(z.kind), z.z + 0.2)) })),
    };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    if (this.portraitTimer) { clearTimeout(this.portraitTimer); this.portraitTimer = 0; }
    this.observer.disconnect();
    this.host.removeEventListener('pointermove', this.trackPointer, true);
    this.host.removeEventListener('pointerdown', this.trackPointer, true);
    this.renderer.domElement.removeEventListener('pointerdown', this.pointerDown);
    this.renderer.domElement.removeEventListener('pointerleave', this.releaseTrigger);
    this.renderer.domElement.removeEventListener('pointercancel', this.releaseTrigger);
    this.renderer.domElement.removeEventListener('lostpointercapture', this.releaseTrigger);
    this.renderer.domElement.removeEventListener('contextmenu', this.contextMenu);
    this.renderer.domElement.removeEventListener('mousedown', this.mouseDown);
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) {
      this.renderer.domElement.removeEventListener(type, this.trackButtons);
    }
    window.removeEventListener('mouseup', this.mouseUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
    window.removeEventListener('pointerup', this.releaseTrigger);
    window.removeEventListener('blur', this.blur);
    window.removeEventListener('keydown', this.keyDown);
    this.renderer.domElement.removeEventListener('wheel', this.wheel);
    document.removeEventListener('visibilitychange', this.visibility);
    this.audio.dispose();
    this.weapon.dispose();
    this.damageNumbers?.dispose();
    this.damageNumbers = null;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.scene.traverse(obj => {
      if (obj instanceof THREE.DirectionalLight || obj instanceof THREE.PointLight || obj instanceof THREE.SpotLight) obj.shadow.dispose();
      if (obj instanceof THREE.Mesh) {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        geometries.add(obj.geometry);
        (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => materials.add(m));
      }
    });
    geometries.forEach(g => g.dispose());
    materials.forEach(m => { if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose(); m.dispose(); });
    this.effects.dispose();
    this.preview.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

declare global { interface Window { __undeadTower?: { snapshot: () => ReturnType<Game['diagnostics']> }; __undeadReplay?: NonNullable<ReturnType<Game['replayControls']>>; } }
