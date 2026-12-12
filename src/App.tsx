import { getInputPlatform } from './input/input-platform';
import { BuildInventory } from './ui/BuildInventory';
import { TouchHud } from './ui/TouchHud';
import { SkillHud } from './ui/SkillHud';
import { HealthPanel } from './ui/HealthPanel';
import { ROGUE_KEY } from './game/rogue';
import { IntroCaption, WaveBanner } from './ui/WaveBanner';
import { TitleScreen } from './ui/TitleScreen';
import { markSkillHintDone, resetSkillHint, skillHintPending } from './game/tutorial';
import { prologuePending, resetPrologue } from './game/prologue';
import { ComicPrologue } from './ui/ComicPrologue';
import { KillCounter } from './ui/KillCounter';
import { COMIC_SCENES, prefetchComicPanels } from './ui/comicPanels';
import type { HitPopup } from './game/hitPopup';
import { UpgradePanel } from './ui/UpgradePanel';
import { LeaderboardBrowser } from './ui/CloudLeaderboard';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from './ui/portal';
import { initUiStage } from './display/ui-stage';
import { Game } from './game/Game';
import { DEFAULT_WEAPON, WEAPONS } from './game/weapons';
import type { WeaponId } from './game/weapons';
import { FIXED_DIFFICULTY, ZOMBIE_KINDS } from './game/config';
import type { GameSnapshot, RunMode } from './game/config';
import { BESTIARY_KINDS } from './game/config';
import { bestiaryEntry, bestiaryType, clearBestiary, clearUpgradeDex, mergeBestiary, mergeUpgradeDex, readBestiary, readUpgradeDex } from './game/bestiary';
import { clearWeaponProgress, setClearedWaves } from './game/progression';
import { crosshairColor, readCrosshairTone, writeCrosshairTone, type CrosshairTone } from './game/crosshair';
import {
  ACHIEVEMENTS, achievementsForUpload, addLifetimeKills, clearAchievements, killMilestones, readAchievements, readLifetimeKills,
  restoreAchievementProgress, runAchievements, readLifetimeStats, snapshotAchievementProgress, unlockAchievement, type AchievementId,
} from './game/achievements';
import { AchievementsList, AchievementToasts } from './ui/Achievements';
import type { BestiaryKind, ZombieKind } from './game/config';
import { formatDuration, LeaderboardStore, personalRecord } from './game/leaderboard';
import type { PersonalRecord } from './game/leaderboard';
import { disposePlatform, reportRun, startPlatform } from './game/cloudBoard';
import type { BoardReport } from './game/cloudBoard';
import { BossBar, BreachOverlay, DeploymentPanel, PauseMenu, ResultPanel, SettingsDialog, UpgradeGlyph, VictoryCaption } from './ui/SessionPanels';
import type { DeployMode } from './ui/SessionPanels';
import { BestiaryPortrait } from './ui/BestiaryPortrait';
import { UpgradeDex } from './ui/UpgradeDex';
import { TalentsPanel } from './ui/Talents';
import { addTalentPoints, buyTalent, clearTalents, readTalents, readTalentPoints, resetTalents, spentTalentPoints, type TalentId, type TalentLevels } from './game/talents';
import { isPendingUpgrade, UPGRADE_IDS } from './game/upgrades';
import type { UpgradeId } from './game/upgrades';
import { zombiePortrait } from './game/zombiePortrait';

const touchModeKey = 'undead-tower.touch.tap-to-shoot';
const aimAssistKey = 'undead-tower.touch.aim-assist';
/** 图鉴里的僵尸排列顺序：在系统顺序基础上对调巨人与巫师。 */
const DEX_KINDS: BestiaryKind[] = (() => {
  const list: BestiaryKind[] = [...ZOMBIE_KINDS];
  const giant = list.indexOf('giant'), wizard = list.indexOf('wizard');
  if (giant >= 0 && wizard >= 0) { list[giant] = 'wizard'; list[wizard] = 'giant'; }
  return list;
})();

const initialState: GameSnapshot = { weaponsReady: false, weaponIndex: 0, requestedWeapon: 0, switching: false, reloadQueued: false, inventory: WEAPONS.map(gun => gun.capacity), phase: 'ready', mode: 'survival', runMode: 'classic', endlessUnlocked: false, victoryChoice: false, victoryCaption: false, waveHealthScale: 1, skillUses: 0, lifetimeKills: 0, clearedWaves: 0, weaponUnlocks: { rifle: true, sniper: false, revolver: false, pistol: false, p90: false }, boss: null, difficulty: FIXED_DIFFICULTY, survived: 0, alive: 0, zombieCounts: { normal: 0, cone: 0, bucket: 0, football: 0, giant: 0, wizard: 0, charger: 0, howler: 0, berserker: 0, sniper: 0, dancer: 0 }, nearest: null, spawnRate: 0, speed: 0, result: null, ammo: 30, reloading: false, shots: 0, hits: 0, kills: 0, fps: 0, yaw: 0, pitch: 0, sound: true, volume: 1, breach: null, health: 100, maxHealth: 100, hurt: 0, sensitivity: 1, touchSensitivity: 1, shake: true, damageNumbers: true, assist: { enabled: false, radiusPx: 110, maxDistance: 45 } };

function Icon({ name, size = 18 }: { name: 'tower' | 'aim' | 'sound' | 'mute' | 'settings' | 'expand' | 'pause' | 'arrow' | 'close'; size?: number }) {
  const paths = {
    tower: <><path d="M5 3h14v4H5zM7 7v7h10V7M8 14 4 22m12-8 4 8M7 18h10M10 8v3m4-3v3" /></>,
    aim: <><circle cx="12" cy="12" r="7" /><path d="M12 1v6m0 10v6M1 12h6m10 0h6" /></>,
    sound: <><path d="m11 4-6 5H2v6h3l6 5ZM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></>,
    mute: <><path d="m11 4-6 5H2v6h3l6 5ZM16 9l6 6m0-6-6 6" /></>,
    settings: <><path d="M4 5h16M4 12h16M4 19h16M8 2v6m8 1v6m-6 1v6" /></>,
    expand: <path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6" />,
    pause: <><path d="M8 5v14M16 5v14" /></>,
    arrow: <path d="M3 12h17m-6-6 6 6-6 6" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" aria-hidden="true">{paths[name]}</svg>;
}

function RifleIcon() {
  return <svg className="rifle-icon" viewBox="0 0 150 40" fill="currentColor" aria-hidden="true"><path d="M2 9h31v4h19V8h40v4h37v3h18v4h-18v2H88v5H75l-2 12H63l-3-15H49l-4 11h-8l3-14H23l-7 6H2zM66 3h17v4H66z" /></svg>;
}

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const [overlay, setOverlay] = useState<HTMLElement | null>(null);
  const game = useRef<Game | null>(null);
  const [state, setState] = useState(initialState);
  const [achievements, setAchievements] = useState<AchievementId[]>(() => readAchievements());
  const [achievementToasts, setAchievementToasts] = useState<{ key: number; id: AchievementId }[]>([]);
  const achievementDialog = useRef<HTMLDialogElement>(null);
  const talentDialog = useRef<HTMLDialogElement>(null);
  /** 新解锁的成就：落盘、更新列表，并在顶部弹 5 秒提示。 */
  /** 已经开始计时的提示 key：通关字幕期间先压住，字幕结束才起算 5 秒。 */
  const toastTimers = useRef(new Set<number>());
  const startToastTimer = useCallback((key: number) => {
    if (toastTimers.current.has(key)) return;
    toastTimers.current.add(key);
    window.setTimeout(() => {
      toastTimers.current.delete(key);
      setAchievementToasts(items => items.filter(item => item.key !== key));
    }, 5000);
  }, []);
  const grantAchievement = useCallback((id: AchievementId) => {
    if (!unlockAchievement(id)) return;
    // 只有真的新解锁才响：重复触发在上面已经被拦掉了。
    game.current?.playAchievementSound();
    setAchievements(readAchievements());
    const key = Date.now() + Math.random();
    setAchievementToasts(items => [...items, { key, id }]);
    // 通关字幕是纯电影段落：字幕期间解锁的成就先不弹，等字幕结束再出现并开始计时。
    if (!stateRef.current.victoryCaption) startToastTimer(key);
  }, [startToastTimer]);
  /** 结算回调里要读最新的瞄准方式与技能次数：用 ref 镜像 state，避免闭包拿到旧值。 */
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  /** 字幕结束：把压住的成就提示放出来并开始 5 秒计时。 */
  useEffect(() => {
    if (state.victoryCaption) return;
    for (const item of achievementToasts) startToastTimer(item.key);
  }, [state.victoryCaption, achievementToasts, startToastTimer]);
  /** 累计击杀跨过阈值就解锁对应成就。 */
  useEffect(() => {
    for (const id of killMilestones(state.lifetimeKills)) grantAchievement(id);
  }, [state.lifetimeKills, grantAchievement]);
  const [error, setError] = useState('');
  const [recoverable, setRecoverable] = useState(false);
  /** 准星初始颜色：白 / 蓝 / 绿，存本地；暴击与超载的状态色仍会盖过它。 */
  const [crosshairTone, setCrosshairTone] = useState<CrosshairTone>(() => readCrosshairTone());
  const [tapToShoot, setTapToShoot] = useState(() => {
    try { return localStorage.getItem(touchModeKey) === 'true'; } catch { return false; }
  });
  /**
   * 辅助瞄准不再是独立选项，由部署模式决定，所以初值固定为开。
   * 存储键仍然写回，供旧版本记住的偏好被下次覆盖，不再反过来影响界面。
   */
  const [aimAssist, setAimAssist] = useState(true);
  const [mark, setMark] = useState<{ key: number; critical: boolean; overcharge: boolean; head: boolean } | null>(null);
  const markTimer = useRef<number | undefined>(undefined);
  const [record, setRecord] = useState<PersonalRecord | null>(null);
  const [upload, setUpload] = useState<{ kind: 'uploading' } | { kind: 'done'; report: BoardReport } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>(DEFAULT_WEAPON);
  /** 部署界面的合并模式：辅助瞄准由它决定，不再单独选一次。 */
  const [deployMode, setDeployMode] = useState<DeployMode>('normal');
  const scoreDialog = useRef<HTMLDialogElement>(null);
  const bestiaryDialog = useRef<HTMLDialogElement>(null);
  const [bestiary, setBestiary] = useState<BestiaryKind[]>(() => readBestiary());
  const [bestiaryPick, setBestiaryPick] = useState<BestiaryKind | null>(null);
  const [upgradeDex, setUpgradeDex] = useState<UpgradeId[]>(() => readUpgradeDex());
  const [talentPoints, setTalentPoints] = useState(() => readTalentPoints());
  const [talentLevels, setTalentLevels] = useState<TalentLevels>(() => readTalents());
  const [dexTab, setDexTab] = useState<'monster' | 'upgrade'>('monster');
  /** 序幕从第几幕开始：只有验收钩子会改，正式流程总是 0。 */
  const [prologueStart, setPrologueStart] = useState(0);
  // 立绘是异步补渲染的：渲染完成后靠这个计数触发一次重渲染。
  const [, setPortraitTick] = useState(0);
  const [leaderboard] = useState(() => new LeaderboardStore(undefined, ROGUE_KEY));
  // 开始界面（title）与选枪界面（armory）共用 ready 阶段；开始游戏后才进入选枪。
  const [screen, setScreen] = useState<'title' | 'armory'>('title');
  // 首次进入：点「开始游戏」先放四幕序幕动画，看完才进选枪。老玩家直接进。
  const [prologue, setPrologue] = useState(false);
  // 新手引导：还没点过技能时在技能图标上挂箭头提示。
  const [skillHint, setSkillHint] = useState(() => skillHintPending());

  const markHit = (hit: HitPopup) => {
    window.clearTimeout(markTimer.current);
    setMark({ key: performance.now(), critical: hit.critical, overcharge: hit.overcharge === true, head: hit.head });
    markTimer.current = window.setTimeout(() => setMark(null), 340);
  };

  useEffect(() => {
    if (!host.current) return;
    const ui = initUiStage(host.current);
    setOverlay(ui.root);
    startPlatform();
    try {
      const instance = new Game(host.current, {
        onState: setState,
        onHit: markHit,
        onError: (message, recover = false) => { setError(message); setRecoverable(recover); },
        onRecover: () => { setError(''); setRecoverable(false); },
        onBestiary: kinds => setBestiary(mergeBestiary(kinds)),
        onUpgradePicked: id => setUpgradeDex(mergeUpgradeDex([id])),
        onAchievement: grantAchievement,
        onEnd: result => {
          // 天赋点按本局击杀 1:1 发放，回主菜单前就落盘。
          setTalentPoints(addTalentPoints(result.kills));
          setRecord(personalRecord(result, leaderboard.read()));
          leaderboard.record(result);
          setMark(null);
          setUpload({ kind: 'uploading' });
          void reportRun(result).then(next => {
            setUpload({ kind: 'done', report: next });
            // 榜上有名：第一次上传成功。
            for (const id of achievementsForUpload(next.result)) grantAchievement(id);
          });
          // 结算类成就：至少到第 10 波，再按是否开辅助瞄准 / 是否用过技能判定。
          const rogue = result.rogue;
          const reachedWave = Math.max(rogue?.completed ?? 0, rogue?.failedWave ?? 0);
          for (const id of runAchievements({ reachedWave, aimAssist: stateRef.current.assist.enabled, skillUses: stateRef.current.skillUses, stats: readLifetimeStats() })) grantAchievement(id);
        },
      });
      game.current = instance;
      Object.assign(globalThis, {
        __GAME_PROBE__: { snapshot: () => instance.probe() },
        // 验收句柄：视觉验收用 `qa:skills` / `qa:followup` 在真实浏览器里跑技能链路。
        // 只响应这两个 id，其余一律不接受；结果同时写到画面上。
        __qaClick: async (id: string) => {
          if (id === 'skills') await instance.qaRunSkills();
          else if (id === 'followup') await instance.qaRunFollowUp();
          else if (id === 'arena') await instance.qaEnterArena();
          else if (id === 'assist') await instance.qaRunAssist();
          // 新增特效的展示舞台：循环播放落雷、范围爆炸、黑洞吞噬与激光。
          else if (id === 'fx') await instance.qaShowSignatureFx();
          // 以暴制暴的粗激光炮光束：真常驻 + 真实射击，光束持续补发。
          else if (id === 'retaliate') await instance.qaShowRetaliateBeam();
          // P90 冰冻：几只僵尸被封进冰块。
          else if (id === 'freeze') await instance.qaShowFrostPrisons();
          // 百步穿杨的 100% 红色超载激光形态。
          else if (id === 'overload') await instance.qaShowOverloadLaser();
          // 真实对局演示：自动开火，观察爆炸/黑洞与 HUD。
          else if (id === 'play') await instance.qaPlayDemo();
          else if (id === 'intro') await instance.qaIntroCinematic();
          else if (id === 'intro-after') await instance.qaIntroSettle();
          else if (id === 'loading') await instance.qaLoadingScreen();
          // 伤害数字：三只靶子头顶循环展示普通 / 暴击 / 超载三档。
          else if (id === 'damage') await instance.qaShowDamageNumbers();
          // 落雷：金色闪电 + 技能伤害数字。
          else if (id === 'thunder') await instance.qaShowThunder();
          // 狙击激光：不按开火键自动输出。
          else if (id === 'laser') await instance.qaShowAutoLaser();
          // 直接落到选枪界面：四幕序幕要放十几秒，验收步数与单步时长都不够走完。
          else if (id === 'armory') setScreen('armory');
          // 首次进入的序幕动画：从主菜单直接拉起四幕放映层。
          else if (id === 'prologue') { setScreen('title'); setPrologueStart(0); setPrologue(true); }
          // 序幕最后一幕：验证「前六幕自动翻、最后一幕出按钮」的收尾。
          else if (id === 'prologue-last') { setScreen('title'); setPrologueStart(COMIC_SCENES.length - 1); setPrologue(true); }
          // 设置弹窗：核验「伤害数字」开关在设置里的位置与文案。
          else if (id === 'settings') setSettingsOpen(true);
          // 全服排行榜弹窗：验收榜单能放下多少行、滚动区高度是否合适。
          else if (id === 'leaderboard') openLeaderboard();
          // 左轮换弹定格：早期进弹与中段入巢各停一帧，用来核对子弹与弹巢孔位。
          else if (id === 'revolver-reload' || id === 'revolver-reload-early' || id === 'revolver-reload-late') {
            instance.setWeapon('revolver');
            await instance.qaEnterArena();
            instance.qaFreezeReload(id === 'revolver-reload-early' ? 0.3 : id === 'revolver-reload-late' ? 0.78 : 0.62);
          }
          // 图鉴里直接解锁全部怪物并停在舞王僵尸，用来核验 Boss 条目是否正常。
          else if (id === 'dex-dancer') {
            instance.warmPortraits();
            setBestiary([...BESTIARY_KINDS]);
            setBestiaryPick('dancer');
            setDexTab('monster');
            bestiaryDialog.current?.showModal();
          }
          // 停在升级三选一：文字最长的三张（最终正义 / 杀戮时刻 / 超载暴击）。
          else if (id === 'upgrade') instance.qaShowUpgrade(['revolver_justice', 'rifle_slaughter', 'rifle_overcharge']);
          else if (id === 'rifle-upgrades') instance.qaShowUpgrade(['rifle_thunder', 'rifle_double', 'rifle_endless']);
          else if (id === 'generic-cards') instance.qaShowUpgrade(['burn_soul', 'inhuman', 'sturdy']);
          // 蓄势待发普通品质数值核验：普通三卡并排看 60% / 50% / 100%。
          else if (id === 'generic-charge') instance.qaShowUpgrade(['charge_shot', 'pure_shot', 'hot_strike']);
          // 倾泻火力：真实四枪齐射姿态，停在开火瞬间供视觉验收。
          else if (id === 'barrage-rest') await instance.qaShowBarrageVolley(false);
          else if (id === 'barrage-fire') await instance.qaShowBarrageVolley();
          else if (id === 'pistol-cards') instance.qaShowUpgrade(['pistol_burn', 'pistol_warlord', 'pistol_chain']);
          // 手枪本轮改版：越战越勇（神话）与连锁反应的新文案。
          else if (id === 'pistol-rework') instance.qaShowUpgrade(['pistol_momentum', 'pistol_barrage', 'pistol_chain']);
          else if (id === 'sniper-cards') instance.qaShowUpgrade(['sniper_frenzy', 'sniper_nano', 'sniper_barrel']);
          // 百步穿杨改版：每秒判定 + 红色超载说明，单独留一组卡面便于核验。
          else if (id === 'marksman-card') instance.qaShowUpgrade(['sniper_marksman', 'sniper_laser', 'sniper_nano']);
          // 手机横屏最长的六条说明：分两组各三张，核对文字是否完整。
          else if (id === 'long-cards-1') instance.qaShowUpgrade(['rifle_thunder', 'sniper_laser', 'sniper_marksman']);
          else if (id === 'long-cards-2') instance.qaShowUpgrade(['revolver_reaper', 'sniper_retaliate', 'critical_chance']);
          else if (id === 'p90-cards') instance.qaShowUpgrade(['p90_storm', 'p90_frostfield', 'p90_deepfreeze']);
          else if (id === 'rifle-check') await instance.qaRifleCheck();
          else if (id === 'sniper-check') await instance.qaSniperCheck();
          else if (id === 'pistol-check') await instance.qaPistolCheck();
          else if (id === 'revolver-check') await instance.qaRevolverCheck();
          else if (id === 'p90-check') await instance.qaP90Check();
          else if (id === 'boss-percent-check') await instance.qaBossPercentCheck();
          else if (id === 'p90-cards-2') instance.qaShowUpgrade(['p90_spread', 'p90_chill', 'p90_wrath']);
          // 真实抽取：池子是当前武器的专属 + 通用升级，用来核验混合池与品质标签。
          else if (id === 'exclusive-upgrade') instance.qaShowExclusiveUpgrade();
          // 真实抽取狙击的三张专属，用来核验长文案在卡片里的排版。
          else if (id === 'exclusive-sniper') instance.qaShowExclusiveUpgrade('sniper');
          // 第 6 波的真实抽取：三张里必定有一张彩色神话卡。
          else if (id === 'mythic-upgrade') instance.qaShowExclusiveUpgrade('revolver', 6, true);
          // 真实第 10 波：舞王从最远入口进场，并召唤一批（种类受限）。
          else if (id === 'boss-wave') await instance.qaShowBossWave();
          // 舞王僵尸：第 10 波的 Boss 造型与顶部血条。
          else if (id === 'boss') await instance.qaShowBoss();
          // 击败舞王：其余僵尸一起倒地，胜利音效播完才进三选一。
          else if (id === 'boss-defeat') await instance.qaShowBossDefeat();
          // 通关第一步：只停在「你坚守到了天亮」字幕。
          else if (id === 'victory-caption') instance.qaShowVictoryCaption();
          // 通关第二步：直接看「进入无尽 / 退回主菜单」弹窗。
          else if (id === 'victory-dialog') instance.qaShowVictory();
          // 无尽第 30 波（Boss 波）：血量倍率与 Boss 来袭提示。
          else if (id === 'endless-boss') { instance.qaShowEndlessBossWave(); }
          // 舞王半血锁血：血条停在 50% 并变灰，同时起舞召唤。
          else if (id === 'boss-lock') await instance.qaShowBossPhaseLock();
          // 回主菜单 BGM：走一遍「结束一局 → 返回主菜单」，读音频状态。
          else if (id === 'menu-bgm') await instance.qaRunMenuBgm();
          else if (id === 'dex-metrics') {
            // 图鉴布局实测：把关键容器与一张卡片的真实尺寸打出来，避免靠猜改 CSS。
            bestiaryDialog.current?.showModal();
            setDexTab('monster');
            await new Promise(resolve => setTimeout(resolve, 400));
            const m = (label: string, selector: string) => {
              const el = document.querySelector(selector) as HTMLElement | null;
              if (!el) return `${label}：未找到`;
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              const art = el.querySelector('img, svg') as HTMLElement | null;
              const artH = art ? Math.round(art.getBoundingClientRect().height) : 0;
              return `${label}：${Math.round(r.width)}×${Math.round(r.height)} · 行高 ${cs.gridAutoRows} · 列 ${cs.gridTemplateColumns} · 字号 ${cs.fontSize} · 图高 ${artH}`;
            };
            const lines = [
              m('弹窗', '.bestiary-dialog'),
              m('布局', '.bestiary-layout'),
              m('网格', '.bestiary-grid'),
              m('卡片', '.bestiary-slot'),
              m('名称', '.bestiary-slot-name'),
            ];
            const box = document.createElement('pre');
            box.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483002;margin:0;padding:8px 10px;'
              + 'background:rgba(0,0,0,.92);color:#fff;font:11px/1.6 monospace;border:1px solid #d8b271;white-space:pre-wrap;max-width:96vw';
            box.textContent = '图鉴尺寸\n' + lines.join('\n');
            // showModal 的 dialog 在 top layer，挂在 body 上的框会被它整个盖住。
            (document.querySelector('.bestiary-dialog') ?? document.body).appendChild(box);
          }
          else if (id === 'scroll-check') {
            // 二级界面的滚动自检：逐个打开面板，量内容高度并试一次程序化滚动。
            const check = (label: string, selector: string) => {
              const el = document.querySelector(selector) as HTMLElement | null;
              if (!el) return `${label}：未找到 ${selector}`;
              const scrollable = el.scrollHeight > el.clientHeight + 1;
              el.scrollTop = 120;
              const moved = el.scrollTop > 0;
              el.scrollTop = 0;
              return `${label}：${scrollable ? '内容超出' : '内容未超出'} · 滚动${moved ? '成功' : '失败'}（${el.scrollHeight}/${el.clientHeight}）`;
            };
            const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
            const lines: string[] = [];
            // 设置放第一行：面板行数多时，判读最容易漏掉最后一行。
            setSettingsOpen(true);
            await wait(320);
            lines.push(check('设置卡片', '.settings-card'));
            setSettingsOpen(false);
            achievementDialog.current?.showModal();
            await wait(320);
            lines.push(check('成就列表', '.achievement-list'));
            achievementDialog.current?.close();
            bestiaryDialog.current?.showModal();
            await wait(320);
            lines.push(check('图鉴网格', '.bestiary-grid'));
            lines.push(check('图鉴整页', '.bestiary-layout'));
            lines.push(check('图鉴详情', '.bestiary-detail'));
            bestiaryDialog.current?.close();
            const box = document.createElement('pre');
            box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483002;margin:0;padding:10px 12px;'
              + 'background:rgba(0,0,0,.9);color:#fff;font:12px/1.7 monospace;border:1px solid #d8b271;white-space:pre-wrap;max-width:94vw';
            box.textContent = '滚动自检\n' + lines.join('\n');
            document.body.appendChild(box);
          }
          // 图鉴分组：数一下每个武器组里有几条升级。
          else if (id === 'dex-groups') {
            // 分组统计读的是 DOM：先切到「升级」页并打开弹窗，等 React 提交后再统计。
            setDexTab('upgrade');
            bestiaryDialog.current?.showModal();
            await new Promise(resolve => setTimeout(resolve, 160));
            instance.qaDexGroups();
          }
          // 结算面板：造一局失败结果，核对天赋点与按钮。
          else if (id === 'result') instance.qaShowResult();
          // 天赋自检：五项都读真实数值。
          else if (id === 'talent-check') instance.qaRunTalentChecks();
          // 爆炸伤害：对照「这一发实际伤害」与爆炸打出的伤害。
          else if (id === 'explosion-check') await instance.qaCheckExplosionFollowsShot();
          // 天赋面板：首次进入时发一笔点数，便于查看「可购买」状态。
          // 成就进度：写入 120 击杀 / 12 波，看未完成项的 x/x 显示。
          // 新增六条成就：真实触发 + 阈值解锁。
          else if (id === 'achievement-rare') instance.qaAchievementChains();
          // 无尽领域：打空气不该续时间。
          else if (id === 'endless-field') await instance.qaEndlessField();
          // 通用新升级：十条机制的数值链路 + 燃烧特效。
          else if (id === 'generic-skills') await instance.qaGenericSkills();
          // 首抽保底：第 1 波的三选一必有一张专属传奇。
          else if (id === 'first-pick') instance.qaFirstPick();
          // 新增怪物：狙击手站桩瞄准与开火火光。
          else if (id === 'sniper') await instance.qaSniper();
          else if (id === 'achievement-progress') {
            // 只补不覆盖：已有更多击杀时保持玩家真实进度。
            const kills = readLifetimeKills();
            if (kills < 120) addLifetimeKills(120 - kills, kills);
            setClearedWaves(12);
            // 同时解锁三条，方便一屏里对照「已完成的勾」与「未完成的 x/x」。
            for (const achievement of ['shenzhen-hero', 'kills-100', 'hardcore'] as const) grantAchievement(achievement);
            setAchievements(readAchievements());
            achievementDialog.current?.showModal();
          }
          else if (id === 'talents') {
            if (readTalentPoints() === 0) addTalentPoints(3000);
            setTalentPoints(readTalentPoints());
            setTalentLevels(readTalents());
            talentDialog.current?.showModal();
          }
          // 天赋重置验收：固定预置「已买几级」的存档，方便点一次重置核对回退与返还。
          else if (id === 'talents-reset') {
            clearTalents();
            addTalentPoints(1000);
            let levels: TalentLevels = readTalents();
            for (const talentId of ['health', 'health', 'critical', 'guarantee'] as const) {
              levels = buyTalent(talentId, levels)?.levels ?? levels;
            }
            setTalentLevels(readTalents());
            setTalentPoints(readTalentPoints());
            talentDialog.current?.showModal();
          }
          // 无尽第 21 波：核对波次横幅有没有带上「僵尸生命 ×1.4」。
          else if (id === 'endless-wave21') instance.qaShowEndlessBossWave(21);
          // 普通模式 20 波通关的胜利字幕。
          else if (id === 'victory') instance.qaShowVictory();
          // 模拟「重新打开游戏后从标题进选枪界面」：存档里有 12 波，面板应当直接读到。
          else if (id === 'armory-boot') {
            localStorage.setItem('undead-tower.waves-cleared', '12');
            instance.refreshProgress();
            setScreen('armory');
          }
          // 枪械解锁：0 波只有步枪可用；12 波时狙击与左轮已解锁，半自动与 P90 仍锁着。
          else if (id === 'armory-locked') { achievementDialog.current?.close(); instance.qaSetClearedWaves(0); setScreen('armory'); }
          else if (id === 'armory-partial') { achievementDialog.current?.close(); instance.qaSetClearedWaves(12); setScreen('armory'); }
          // 升级图鉴：解锁一部分用来核验「已解锁在上、未解锁在下且只写名字」。
          else if (id === 'dex-mixed') {
            instance.warmPortraits();
            setUpgradeDex(['rifle_core', 'rifle_slaughter', 'rifle_overcharge']);
            setDexTab('upgrade');
            bestiaryDialog.current?.showModal();
          }          // 已通关：选枪界面的无尽模式可用状态。
          else if (id === 'unlock-endless') { instance.qaUnlockEndless(); setScreen('armory'); }
          // 手机宽度下看同一屏：这才是三列窄卡片真正的排版条件。
          else if (id === 'upgrade-phone') { setQaPhone(true); instance.qaShowUpgrade(['revolver_justice', 'rifle_slaughter', 'rifle_overcharge']); }
          // 真实手机视口（不套 390 宽的模拟框）下看最长文案的三张卡：百步穿杨 / 超载暴击 / 激光穿透。
          else if (id === 'upgrade-long') instance.qaShowUpgrade(['sniper_marksman', 'rifle_overcharge', 'sniper_laser'],
            { sniper_marksman: 'legendary', rifle_overcharge: 'epic', sniper_laser: 'epic' });
          // 量一下当前这屏卡片有没有溢出：数字比截图可靠。
          else if (id === 'upgrade-fit') await instance.qaUpgradeFitReport();
          // 左轮两条专属：最终正义（换弹 2 秒窗口）与死神之枪（伤害 +300%、不再必暴）。
          else if (id === 'revolver-upgrade') instance.qaShowUpgrade(['revolver_justice', 'revolver_reaper'],
            { revolver_justice: 'epic', revolver_reaper: 'mythic' });
          // 通用升级卡片：三种品质各一张，核验正文只写数值变化、不写「每级 +X」。
          else if (id === 'general-upgrade') instance.qaShowUpgrade(['damage', 'rate', 'critical_chance'],
            { damage: 'common', rate: 'rare', critical_chance: 'epic' });
          // 三选一保底抽样：第 1/6/11/16 波专属保底、新手前两局的第 6 波神话保底。
          else if (id === 'guarantee') instance.qaGuarantee();
          // 成就解锁自检：逐条跑真实的触发链路，跑完把存档还原成验收前的样子。
          // 狙击激光辅瞄：单独一项，避免和技能大面板互相覆盖。
          else if (id === 'laser-assist') await instance.qaCheckLaserAssist();
          else if (id === 'achievement-check') {
            const snapshot = snapshotAchievementProgress();
            instance.qaRunAchievementChecks();
            restoreAchievementProgress(snapshot);
            setAchievements(readAchievements());
          }
          // 成就列表：先解锁三条用来对比「已解锁/未解锁」两种样式。
          else if (id === 'achievements') {
            for (const achievement of ['shenzhen-hero', 'kills-100', 'hardcore'] as const) grantAchievement(achievement);
            achievementDialog.current?.showModal();
          }
          // 局内成就提示：两条依次弹出，验证顶部提示的排版。
          else if (id === 'achievement-toast') {
            achievementDialog.current?.close();
            grantAchievement('mythic');
            window.setTimeout(() => grantAchievement('leaderboard'), 120);
            // 计时探针：直接数 DOM 里的提示条并显示点击后经过的秒数。
            // 截图间隔本身可能就超过 5 秒，光看「没了」分不清是提前消失还是真的到点。
            document.getElementById('qa-toast-probe')?.remove();
            const probe = document.createElement('div');
            probe.id = 'qa-toast-probe';
            probe.style.cssText = 'position:fixed;left:16px;top:16px;z-index:2147483001;padding:8px 12px;'
              + 'background:#05080af2;border:1px solid #dfbb72;color:#f4efdf;font:600 12px/1.6 ui-monospace,monospace;white-space:pre';
            document.body.appendChild(probe);
            const started = performance.now();
            const probeTimer = window.setInterval(() => {
              const alive = document.querySelectorAll('.achievement-toast').length;
              const elapsed = (performance.now() - started) / 1000;
              probe.textContent = `toast 存活 ${alive} 条 · 点击后已过 ${elapsed.toFixed(1)}s · 预计 5.0s 清空`;
              if (elapsed > 9) { window.clearInterval(probeTimer); probe.remove(); }
            }, 100);
          }
          // 主菜单 BGM：解锁音频并报告上下文状态、菜单曲解码与当前音源。
          else if (id === 'audio') await instance.qaAudioReport();
          // 主菜单待机性能：连续渲染 2.5 秒，读出单帧成本、帧间隔与绘制负载。
          else if (id === 'menu-perf') { setScreen('title'); await instance.qaMenuPerf(); }
          // 视觉验收：手机主菜单、PC / 手机图鉴（怪物页与升级页）。
          else if (id === 'phone-menu') { setQaPhone(true); setScreen('title'); }
          else if (id === 'dex' || id === 'dex-upgrade' || id === 'phone-dex') {
            if (id === 'phone-dex') setQaPhone(true);
            pinPhoneDialogWidth(id === 'phone-dex');
            instance.warmPortraits();
            setBestiaryPick(pick => pick ?? ZOMBIE_KINDS[0]);
            setDexTab(id === 'dex-upgrade' ? 'upgrade' : 'monster');
            bestiaryDialog.current?.showModal();
          }
          else return false;
          return true;
        },
      });
      if (import.meta.env.DEV && import.meta.env.MODE === 'replay') window.__undeadReplay = instance.replayControls();
      if (import.meta.env.DEV) window.__undeadTower = { snapshot: () => instance.diagnostics() };
    } catch (cause) {
      console.error(cause);
      setRecoverable(false);
      setError('无法启动 3D 场景。请使用支持 WebGL 2 的浏览器重新打开。');
    }
    return () => {
      window.clearTimeout(markTimer.current);
      Reflect.deleteProperty(globalThis, '__GAME_PROBE__');
      Reflect.deleteProperty(globalThis, '__qaClick');
      delete window.__undeadTower;
      delete window.__undeadReplay;
      game.current?.dispose();
      game.current = null;
      disposePlatform();
      ui.dispose();
    };
  }, [leaderboard]);

  // 首次进入的玩家：在主菜单停留期间就把四幕插画预热进缓存，点开始后不会先看到一段空黑序幕。
  useEffect(() => {
    if (prologuePending()) prefetchComicPanels();
  }, []);

  useEffect(() => {
    game.current?.setTapToShoot(tapToShoot);
  }, [tapToShoot]);
  useEffect(() => {
    game.current?.setAimAssist(aimAssist);
  }, [aimAssist]);

  useEffect(() => {
    game.current?.setWeapon(selectedWeapon);
  }, [selectedWeapon]);

  // 第一次玩：技能第一次生效就写进存储，之后不再显示箭头提示。
  useEffect(() => {
    if (!skillHint || !state.rogue?.skill.active) return;
    markSkillHintDone();
    setSkillHint(false);
  }, [skillHint, state.rogue?.skill.active]);

  // 验收用：把画面约束成手机宽度渲染。采集视口固定桌面尺寸，
  // 只有当容器真的变窄，才能看出三列窄卡片里的文字会不会冲出边框。
  const [qaPhone, setQaPhone] = useState(false);
  const mobile = getInputPlatform() === 'mobile' || qaPhone;
  const weapon = state.rogue?.stats ?? WEAPONS[state.weaponIndex];
  // 图鉴现在列全部升级（五把枪的专属 + 通用），计数也跟着全部算。
  const dexPoolIds = UPGRADE_IDS.filter(id => !isPendingUpgrade(id));
  const dexPool = dexPoolIds.length;
  const dexKnown = upgradeDex.filter(id => dexPoolIds.includes(id)).length;
  const playerActive = state.phase === 'playing' || state.phase === 'countdown';
  const ammoBars = Math.min(50, weapon.capacity);
  const pendingWeapon = state.requestedWeapon !== state.weaponIndex;

  /**
   * 容器宽度模拟（`qa:phone-*`）只把 `<main>` 收到 390px；图鉴是 `showModal()` 的
   * `<dialog>`，会进浏览器的顶层，百分比宽度仍按视口（采集时 1280）折算，截图于是变成
   * 桌面宽度的图鉴。这里按 390 视口折算 `calc(100% - 40px)` 后钉住宽度，让截图与真机同宽。
   * 只由验收句柄调用，真实入口会先清掉它。
   */
  const pinPhoneDialogWidth = (phone: boolean) => {
    const dialog = bestiaryDialog.current;
    if (!dialog) return;
    if (phone) {
      dialog.style.width = '350px';
      dialog.style.maxWidth = '350px';
    } else {
      dialog.style.removeProperty('width');
      dialog.style.removeProperty('max-width');
    }
  };

  // 开始界面与选枪界面共用这两个入口，避免两处各写一遍。
  const openBestiary = () => {
    pinPhoneDialogWidth(false);
    game.current?.warmPortraits();
    setBestiaryPick(bestiary[0] ?? ZOMBIE_KINDS[0]);
    setDexTab('monster');
    setPortraitTick(tick => tick + 1);
    bestiaryDialog.current?.showModal();
  };
  const openLeaderboard = () => scoreDialog.current?.showModal();
  /** 主菜单与结算页共用的天赋入口：先读存档，避免弹窗显示上一局的旧点数。 */
  const openTalents = () => {
    setTalentPoints(readTalentPoints());
    setTalentLevels(readTalents());
    talentDialog.current?.showModal();
  };

  /**
   * 开始界面的「开始游戏」。第一次玩先放四幕序幕动画，播完由 ComicPrologue 交回选枪界面；
   * 已经看过（或存储不可用）就直接进选枪，保持原来的流程。
   */
  /**
   * 切换部署模式：顺带把辅助瞄准定下来。
   *
   * 普通 / 无尽都开辅助瞄准，只有硬核关掉；除此之外硬核与普通完全一致（同样 20 波）。
   * 局内结算读的是 Game 的 assist.enabled，所以这里必须真的推给 Game，不能只改界面。
   */
  /** 买下一级天赋：点数与等级都来自 talents.ts，成功后立即刷新界面。 */
  const buyTalentHandler = (id: TalentId) => {
    const next = buyTalent(id, talentLevels);
    if (!next) return;
    setTalentLevels(next.levels);
    setTalentPoints(next.points);
    // 刚买的天赋要立刻进游戏：让 Game 下次开局时重读。
    game.current?.refreshTalentsFromStore();
  };

  /** 重置天赋：等级全部回 0、已花点数全额退回，游戏内加成也立刻回到基准值。 */
  const resetTalentHandler = () => {
    const next = resetTalents();
    setTalentLevels(next.levels);
    setTalentPoints(next.points);
    game.current?.refreshTalentsFromStore();
  };

  /** 右上角按钮显示的返还数：按价格表累加已买等级，和重置实际返还同一口径。 */
  const refundable = spentTalentPoints(talentLevels);

  const applyDeployMode = (mode: DeployMode) => {
    setDeployMode(mode);
    // 两个模式都是普通 20 波，差别只有辅助瞄准；无尽从通关结算里的入口进。
    game.current?.setRunMode('classic');
    const assist = mode !== 'hardcore';
    setAimAssist(assist);
    game.current?.setAimAssist(assist);
    try { localStorage.setItem(aimAssistKey, String(assist)); } catch { /* 会话内仍生效 */ }
  };

  const startFromTitle = () => {
    // 选枪界面不经过 Game.prepare()：进界面前先把存档里的进度读进来。
    game.current?.refreshProgress();
    if (!prologuePending()) { setScreen('armory'); return; }
    setMark(null);
    setPrologue(true);
  };

  return <main data-platform={mobile ? 'mobile' : 'pc'} className={`game-shell phase-${state.phase}`}
    style={qaPhone ? { width: 390, margin: '0 auto', boxShadow: '0 0 0 2px #dfbb72' } : undefined}
    onPointerDownCapture={() => game.current?.unlockAudio()}>
    <div ref={host} className="viewport" />
    {overlay && createPortal(<>
    <AchievementToasts items={state.victoryCaption ? [] : achievementToasts} underTitle={screen === 'title'} />
      {/* 字幕期间也保留准星：这一段已经可以瞄准开火，先把枪感交到玩家手里 */}
      {playerActive && <div className={`crosshair ${mark ? 'is-hit' : ''} ${mark?.critical ? 'is-crit' : ''} ${mark?.overcharge ? 'is-overcharge' : ''} ${state.reloading ? 'is-reloading' : ''}`} aria-hidden="true" style={{ '--crosshair-color': crosshairColor(crosshairTone) } as CSSProperties}><i /><i /><i /><i /><b />
        {mark && <>
          <span className="hit-mark" key={mark.key}>×</span>
          {/* 爆头与暴击可以同时发生：× 照旧，四条线单独收一下 */}
          {mark.head && <span className="head-mark" key={`head-${mark.key}`}><i /><i /><i /><i /></span>}
        </>}
      </div>}
      {playerActive && !state.introCaption && state.assist.enabled && <div className={`assist-ring ${mark?.critical ? 'is-crit' : ''}`} aria-hidden="true" style={{ width: state.assist.radiusPx * 2, height: state.assist.radiusPx * 2 }} />}
      <div className="deadeye-reticle" aria-hidden="true"><i /><i /><i /><i /><span>目标锁定</span></div>
    <div className="vignette" aria-hidden="true" />
    {playerActive && state.hurt > 0 && <div className="hurt-flash" key={state.hurt} aria-hidden="true" />}

    {state.phase === 'ready' && (screen === 'title'
      ? <TitleScreen onStart={startFromTitle} onBestiary={openBestiary} onLeaderboard={openLeaderboard} onAchievements={() => achievementDialog.current?.showModal()} onTalents={openTalents} onSettings={() => setSettingsOpen(true)} />
      : <section className="intro armory-screen" aria-labelledby="game-title">
        <DeploymentPanel mobile={mobile} tapToShoot={tapToShoot} weapon={selectedWeapon}
          mode={deployMode} clearedWaves={state.clearedWaves}
          onMode={mode => applyDeployMode(mode)}
          onWeapon={setSelectedWeapon}
          onStart={() => { setMark(null); applyDeployMode(deployMode); game.current?.begin(selectedWeapon, 'classic'); }}
          onReplay={() => { setMark(null); setPrologue(true); }}
          disabled={Boolean(error) || !state.weaponsReady} onBack={() => setScreen('title')} />
      </section>)}

    {playerActive && !state.introCaption && <div className="hud" aria-label="游戏状态">
      {mobile && <TouchHud state={state} game={game.current} tapToShoot={tapToShoot} />}
      <aside className="left-stack" aria-label="战况与击杀">
      <div className="combat-panel" aria-label="战况">
        <header className="combat-head">
          <strong data-testid="wave-number">第 {state.rogue?.wave ?? 1} 波</strong>
          <span className="combat-clock" data-testid="survival-clock">{formatDuration(state.survived)}</span>
        </header>
        {state.mode === 'survival' && <div className="combat-wave">
          <p data-testid="wave-remaining">本波剩余 <b>{state.rogue?.remaining ?? state.alive}</b> / {state.rogue?.total ?? state.alive}</p>
          <div className="combat-bar" role="progressbar" aria-label="本波清剿进度" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.round((1 - (state.rogue?.remaining ?? 0) / Math.max(1, state.rogue?.total ?? 1)) * 100)}>
            <i style={{ width: `${Math.max(0, Math.min(1, 1 - (state.rogue?.remaining ?? 0) / Math.max(1, state.rogue?.total ?? 1))) * 100}%` }} />
          </div>
        </div>}
        <ul className="combat-stats">
          <li><span>命中</span><b>{state.hits}</b></li>
          <li><span>命中率</span><b>{state.shots ? Math.round(state.hits / state.shots * 100) + '%' : '—'}</b></li>
        </ul>
        {state.nearest !== null && state.nearest < 14 && <p className="combat-alert">敌人逼近</p>}
      </div>
      {/* 总击杀从战况里提出来独立成卡：PC 挂在这列下方 */}
      {!mobile && <KillCounter kills={state.kills} onMilestone={() => game.current?.killThud()} />}
      </aside>
      {state.rogue && <><SkillHud state={state.rogue} hint={skillHint} onActivate={mobile ? () => game.current?.useTouchSkill() : undefined} /><BuildInventory weapon={state.rogue.weapon} levels={state.rogue.levels} compact /></>}
      <HealthPanel health={state.health} maxHealth={state.maxHealth} />
      <div className={`ammo-panel ${state.ammo === 0 ? 'empty' : ''}`}><div className="weapon-label"><img className="weapon-icon" src={`./armory/${weapon.id}.webp`} alt="" width="84" height="29" decoding="async" /><span data-testid="weapon-name">{weapon.label}</span></div><div className="ammo-count"><strong data-testid="ammo">{state.rogue?.skill.infiniteAmmo === true ? '∞' : String(state.ammo).padStart(2, '0')}</strong><span>/ {weapon.capacity}</span></div><div className="ammo-bars" aria-hidden="true">{Array.from({ length: ammoBars }, (_, i) => <i key={i} className={i * weapon.capacity < state.ammo * ammoBars ? 'loaded' : ''} />)}</div><span className="reload-hint">{state.switching ? '切换中…' : pendingWeapon ? `动作结束后切换 · ${WEAPONS[state.requestedWeapon].label}` : state.reloadQueued ? '准备装填…' : state.reloading ? '正在更换弹匣…' : state.rogue?.skill.infiniteAmmo === true ? '弹药超载' : state.ammo === 0 ? '弹匣已空 · 自动装填' : <><kbd>R</kbd> 换弹</>}</span></div>
    </div>}

    {/* 手机端：字幕期间已经能开火，所以先只挂一颗开火键，其余 HUD 等字幕结束 */}
    {mobile && playerActive && state.introCaption && <div className="hud is-caption" aria-label="游戏状态">
      <TouchHud state={state} game={game.current} tapToShoot={tapToShoot} captionOnly />
    </div>}

    {state.phase === 'paused' && <PauseMenu
      onResume={() => game.current?.start()}
      onForfeit={() => { setMark(null); setSettingsOpen(false); game.current?.forfeit(); }}
      onSettings={() => setSettingsOpen(true)} />}
    <SettingsDialog open={settingsOpen} game={game.current} state={state} mobile={mobile}
      tapToShoot={tapToShoot}
      onTapToShoot={value => { setTapToShoot(value); try { localStorage.setItem(touchModeKey, String(value)); } catch { /* 会话内仍生效 */ } }}
      crosshairTone={crosshairTone}
      onCrosshairTone={tone => { setCrosshairTone(tone); writeCrosshairTone(tone); }}
      onResetProgress={() => {
        // 只清图鉴、新手提示与序幕记录；排行榜成绩存在独立的 store 里，不动它。
        clearBestiary(); clearUpgradeDex(); clearWeaponProgress(); clearAchievements(); resetSkillHint(); resetPrologue();
        setBestiary([]); setUpgradeDex([]); setBestiaryPick(null); setSkillHint(true); setAchievements([]);
      }}
      onClose={() => setSettingsOpen(false)} />

    {state.phase === 'victory' && state.victoryCaption && <VictoryCaption onDone={() => game.current?.skipVictoryCaption()} />}
    {playerActive && state.boss && <BossBar boss={state.boss} />}
    <div className={`loading-screen ${state.loading ? 'is-on' : ''}`} aria-hidden={!state.loading} data-testid="loading-screen">
      <div className="loading-inner">
        <p className="loading-title">正在布防</p>
        <p className="loading-sub">装载弹药与街景…</p>
        <span className="loading-bar" aria-hidden="true" />
      </div>
    </div>
    <IntroCaption visible={Boolean(state.introCaption)} />
    {state.rogue && !state.introCaption && <WaveBanner phase={state.phase} wave={state.rogue.wave} countdown={state.rogue.countdown} healthScale={state.waveHealthScale} />}
    {state.phase === 'upgrade' && state.rogue && <UpgradePanel key={state.rogue.wave} state={state.rogue} onConfirm={id => game.current?.chooseUpgrade(id)} onReroll={() => game.current?.rerollUpgrades()} />}
    {state.phase === 'breaching' && state.breach && <BreachOverlay breach={state.breach} />}
    {((state.phase === 'failed') || (state.phase === 'victory' && !state.victoryCaption)) && state.result && <ResultPanel result={state.result} record={record} breach={state.breach} report={upload}
      victoryChoice={state.victoryChoice}
      onEndless={() => game.current?.continueEndless()}
      onSettle={() => { game.current?.settleVictory(); game.current?.menu(); setScreen('title'); }}
      onTalents={openTalents}
      onMenu={() => { setScreen('title'); game.current?.menu(); }} />}

    <dialog ref={achievementDialog} className="settings-dialog achievements-dialog" aria-labelledby="achievements-title" onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}>
      <div className="dialog-heading">
        <div><h2 id="achievements-title">成就</h2><span className="settings-intro">已解锁 {achievements.length} / {ACHIEVEMENTS.length} · 完成条件即可解锁</span></div>
        <button className="icon-button" onClick={() => achievementDialog.current?.close()} aria-label="关闭成就"><Icon name="close" /></button>
      </div>
      <AchievementsList unlocked={achievements} />
    </dialog>
    <dialog ref={talentDialog} className="settings-dialog talents-dialog" aria-labelledby="talents-title" onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}>
      <div className="dialog-heading">
        <div><h2 id="talents-title">天赋</h2><span className="settings-intro">可用天赋点 {talentPoints} · 每局按击杀 1 : 1 获得</span></div>
        <div className="talent-heading-actions">
          <button type="button" className="talent-reset" disabled={refundable === 0}
            title="清空全部天赋等级，返还已花的天赋点"
            aria-label="重置天赋"
            onClick={resetTalentHandler}>
            重置
          </button>
          <button className="icon-button" onClick={() => talentDialog.current?.close()} aria-label="关闭天赋"><Icon name="close" /></button>
        </div>
      </div>
      <TalentsPanel points={talentPoints} levels={talentLevels} onBuy={buyTalentHandler} />
    </dialog>
    <dialog ref={scoreDialog} className="settings-dialog leaderboard-dialog" aria-labelledby="leaderboard-title" onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}>
      <div className="dialog-heading"><div><h2 id="leaderboard-title">全服排行榜</h2></div><button className="icon-button" onClick={() => scoreDialog.current?.close()} aria-label="关闭排行榜"><Icon name="close" /></button></div>
      <p className="settings-intro">左侧切换枪械，右侧查看该武器的全服成绩</p><LeaderboardBrowser />
    </dialog>

    <dialog ref={bestiaryDialog} className="settings-dialog bestiary-dialog" aria-labelledby="bestiary-title" onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}>
      <div className="dialog-heading">
        <div><h2 id="bestiary-title">图鉴</h2></div>
        <button className="icon-button" onClick={() => bestiaryDialog.current?.close()} aria-label="关闭图鉴"><Icon name="close" /></button>
      </div>
      <div className="dex-tabs" role="tablist" aria-label="图鉴分类">
        <button type="button" role="tab" aria-selected={dexTab === 'monster'} className={dexTab === 'monster' ? 'is-active' : ''} onClick={() => setDexTab('monster')}>怪物 <b>{bestiary.length}/{BESTIARY_KINDS.length}</b></button>
        <button type="button" role="tab" aria-selected={dexTab === 'upgrade'} className={dexTab === 'upgrade' ? 'is-active' : ''} onClick={() => setDexTab('upgrade')}>升级 <b>{dexKnown}/{dexPool}</b><UpgradeGlyph size={14} /></button>
      </div>
      {dexTab === 'monster' ? <>
        <p className="settings-intro">已记录 {bestiary.length} / {BESTIARY_KINDS.length} 种 · 灰色剪影是还没遭遇过的</p>
      <div className="bestiary-layout">
        <div className="bestiary-grid" role="listbox" aria-label="全部僵尸">
          {/* 没遭遇过的也占位显示造型：灰色剪影，且不显示名字。 */}
          {DEX_KINDS.map(kind => {
            const known = bestiary.includes(kind);
            const active = bestiaryPick === kind;
            const portrait = zombiePortrait(kind);
            return <button key={kind} type="button" role="option" aria-selected={active}
              aria-label={known ? bestiaryEntry(kind).label : '未遭遇'}
              data-testid={`bestiary-${kind}`}
              className={`bestiary-slot ${active ? 'is-active' : ''} ${known ? '' : 'is-locked'}`}
              onClick={() => setBestiaryPick(kind)}>
              {portrait ? <img className="bestiary-portrait" src={portrait} alt="" /> : <BestiaryPortrait kind={kind} size={92} />}
              <span className="bestiary-slot-name">{known ? bestiaryEntry(kind).label : ''}</span>
            </button>;
          })}
        </div>
        <div className="bestiary-detail">
          {bestiaryPick && !bestiary.includes(bestiaryPick) ? (() => {
            const entry = bestiaryEntry(bestiaryPick), type = bestiaryType(bestiaryPick);
            const portrait = zombiePortrait(bestiaryPick);
            return <>
              <div className="bestiary-detail-head">
                <h3>？？？</h3>
                <span className="dex-badge">未遭遇</span>
                <span>第 {Math.max(1, entry.wave)} 波起登场</span>
              </div>
              <div className="bestiary-detail-art">
                {portrait ? <img className="bestiary-detail-portrait is-locked" src={portrait} alt="未遭遇" /> : <BestiaryPortrait kind={bestiaryPick} size={132} />}
              </div>
              <dl className="bestiary-detail-stats">
                <div><dt>生命</dt><dd>{entry.healthText}</dd></div>
                <div><dt>移速倍率</dt><dd>{type.speed.toFixed(2)}</dd></div>
                <div><dt>体型倍率</dt><dd>{type.scale.toFixed(2)}</dd></div>
              </dl>
              <p className="bestiary-detail-note bestiary-locked-note">遇到它之后解锁打法说明。</p>
            </>;
          })() : bestiaryPick ? (() => {
            const entry = bestiaryEntry(bestiaryPick), type = bestiaryType(bestiaryPick);
            const portrait = zombiePortrait(bestiaryPick);
            return <>
              <div className="bestiary-detail-head"><h3>{entry.label}</h3><span>第 {Math.max(1, entry.wave)} 波起登场</span></div>
              {/* 详情里给出整只怪物的立绘：缩略图太小，认不清造型。 */}
              <div className="bestiary-detail-art">
                {portrait ? <img className="bestiary-detail-portrait" src={portrait} alt={entry.label} /> : <BestiaryPortrait kind={bestiaryPick} size={132} />}
              </div>
              <dl className="bestiary-detail-stats">
                <div><dt>生命</dt><dd>{entry.healthText}</dd></div>
                <div><dt>移速倍率</dt><dd>{type.speed.toFixed(2)}</dd></div>
                <div><dt>体型倍率</dt><dd>{type.scale.toFixed(2)}</dd></div>
              </dl>
              <p className="bestiary-detail-note">{entry.note}</p>
            </>;
          })() : <p className="bestiary-empty">还没有遭遇记录。开始坚守后，遇到的僵尸会自动记录在这里。</p>}
        </div>
      </div>
      </> : <UpgradeDex upgrades={upgradeDex} weapon={state.rogue?.weapon ?? selectedWeapon} />}
    </dialog>

    {error && <div className="error-notice" role="alert"><p>{error}</p>{recoverable && <button className="text-button" onClick={() => game.current?.retryWeapons()}>重新加载枪械</button>}<button className="text-button" onClick={() => location.reload()}>刷新页面</button></div>}

    </>, overlay)}

    {/* 序幕放在 UI stage 之外：整屏铺满，不受 HUD 缩放影响。
        两行字停满时先切到选枪界面（onEnter），淡出结束再卸载遮罩（onExit）。 */}
    {prologue && <ComicPrologue
      onEnter={() => { game.current?.refreshProgress(); setScreen('armory'); }}
      startScene={prologueStart}
      onExit={() => { setPrologue(false); setPrologueStart(0); }} />}
  </main>;
}
