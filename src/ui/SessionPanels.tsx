import { BuildInventory } from './BuildInventory';
import { SkillIcon } from './SkillHud';
import { LocalLeaderboard } from './LocalLeaderboard';
import { SKILLS } from '../game/rogue';
import { WEAPONS } from '../game/weapons';
import type { WeaponId } from '../game/weapons';
import { sortedWeaponIds, unlockHint, weaponUnlocked, WEAPON_UNLOCK_WAVES } from '../game/progression';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CROSSHAIR_TONES, type CrosshairTone } from '../game/crosshair';
import type { ReactNode } from 'react';
import { ZOMBIE_TYPES } from '../game/config';
import type { GameSnapshot, RunMode, RunResult } from '../game/config';
import { TOUCH_SENSITIVITY_MAX, TOUCH_SENSITIVITY_MIN } from '../game/Game';
import type { Game } from '../game/Game';
import { formatDuration, scoresFor, type PersonalRecord, type ScoreEntry } from '../game/leaderboard';

/** 暂停菜单：继续 / 设置 / 结束本局（红色）。结束本局按失败结算并计入排行榜。 */
export function PauseMenu({ onResume, onForfeit, onSettings }: {
  onResume: () => void; onForfeit: () => void; onSettings: () => void;
}) {
  return <section className="pause-screen" aria-labelledby="pause-title">
    <div className="pause-frame">
      <span className="frame-corner tl" aria-hidden="true" /><span className="frame-corner tr" aria-hidden="true" />
      <span className="frame-corner bl" aria-hidden="true" /><span className="frame-corner br" aria-hidden="true" />
      <h2 id="pause-title">战斗暂停</h2>
      <div className="pause-menu">
        <button className="pause-action is-primary" onClick={onResume}>继续战斗</button>
        <button className="pause-action" onClick={onSettings}>设置</button>
        <button className="pause-action is-danger" onClick={onForfeit}>结束本局</button>
      </div>
    </div>
  </section>;
}

/** 设置：独立弹窗，ESC 菜单与手机端右上角按钮共用同一份内容。 */
export function SettingsDialog({ open, game, state, mobile, tapToShoot, onTapToShoot, crosshairTone, onCrosshairTone, onResetProgress, onClose }: {
  open: boolean; game: Game | null; state: GameSnapshot; mobile: boolean; tapToShoot: boolean;
  onTapToShoot: (value: boolean) => void; onCrosshairTone: (tone: CrosshairTone) => void;
  crosshairTone: CrosshairTone; onResetProgress: () => void; onClose: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { if (!open) setConfirming(false); }, [open]);
  if (!open) return null;
  return <div className="settings-modal" role="dialog" aria-modal="true" aria-label="设置">
    <div className="settings-card">
      <header className="settings-head"><h2>设置</h2><button className="icon-button" onClick={onClose} aria-label="关闭设置">✕</button></header>
      <div className="pause-settings">
        <label className="toggle-row"><span>游戏声音</span><input type="checkbox" checked={state.sound} onChange={event => game?.setSound(event.currentTarget.checked)} /><i /></label>
        <div className="volume-control"><label htmlFor="settings-volume">总音量 <b>{Math.round(state.volume * 100)}%{!state.sound && ' · 已静音'}</b></label><input id="settings-volume" type="range" min="0" max="100" step="1" value={Math.round(state.volume * 100)} onChange={event => game?.setVolume(Number(event.currentTarget.value) / 100)} /></div>
        {/* 两端各有一份灵敏度：鼠标按准星偏移缩放，手机按手指跟手程度。 */}
        {mobile ? <div className="volume-control">
          <label htmlFor="settings-touch-sensitivity">触屏灵敏度 <b>{state.touchSensitivity.toFixed(2)}×</b></label>
          <input id="settings-touch-sensitivity" type="range" min={TOUCH_SENSITIVITY_MIN} max={TOUCH_SENSITIVITY_MAX} step="0.05"
            value={state.touchSensitivity}
            onChange={event => game?.setTouchSensitivity(Number(event.currentTarget.value))} />
        </div> : <div className="volume-control">
          <label htmlFor="settings-sensitivity">鼠标灵敏度 <b>{state.sensitivity.toFixed(2)}×</b></label>
          <input id="settings-sensitivity" type="range" min="0.2" max="3" step="0.05" value={state.sensitivity}
            onChange={event => game?.setSensitivity(Number(event.currentTarget.value))} />
        </div>}
        <label className="toggle-row"><span>画面抖动</span><input type="checkbox" checked={state.shake} onChange={event => game?.setShake(event.currentTarget.checked)} /><i /></label>
        <label className="toggle-row"><span>伤害数字</span><input type="checkbox" checked={state.damageNumbers} onChange={event => game?.setDamageNumbers(event.currentTarget.checked)} /><i /></label>
        {/* 准星底色：三选一，暴击/超载的状态色仍然会盖过它。 */}
        <div className="crosshair-tone-row">
          <span>准星颜色</span>
          <div className="crosshair-tones" role="radiogroup" aria-label="准星颜色">
            {CROSSHAIR_TONES.map(tone => <button key={tone.id} type="button" role="radio"
              aria-checked={crosshairTone === tone.id}
              className={crosshairTone === tone.id ? 'is-active' : ''}
              data-tone={tone.id}
              style={{ '--tone': tone.color } as CSSProperties}
              onClick={() => onCrosshairTone(tone.id)}>{tone.label}</button>)}
          </div>
        </div>
        {mobile && <label className="toggle-row"><span>点按目标射击</span><input type="checkbox" checked={tapToShoot} onChange={event => onTapToShoot(event.currentTarget.checked)} /><i /></label>}
        <button className="pause-action settings-reset" onClick={() => setConfirming(true)}>重置进度</button>
      </div>
      {/* 手机上「完成」会被底部安全区/宿主边裁掉，关闭统一交给右上角的 ×。 */}
      {!mobile && <button className="pause-action is-primary settings-done" onClick={onClose}>完成</button>}
    </div>
    {/* 重置是清数据、不可撤销，单独弹一层确认，不再在设置卡片里展开一行 */}
    {confirming && <div className="reset-confirm" role="alertdialog" aria-modal="true" aria-labelledby="reset-confirm-title">
      <div className="reset-confirm-card">
        <h3 id="reset-confirm-title">确认重置进度？</h3>
        <p>将清空怪物图鉴、升级图鉴、武器解锁进度、新手提示和首次进入的序幕。之后开始游戏会重新播放序幕动画。<b>排行榜成绩不会受影响。</b></p>
        <div className="reset-confirm-actions">
          <button className="pause-action" autoFocus onClick={() => setConfirming(false)}>取消</button>
          <button className="pause-action is-danger" onClick={() => { onResetProgress(); setConfirming(false); }}>确认重置</button>
        </div>
      </div>
    </div>}
  </div>;
}

/** 升级图标：向上箭头 + 递增刻线，表示“图鉴里的升级内容”。 */
export function UpgradeGlyph({ size = 16 }: { size?: number }) {
  return <svg className="upgrade-glyph" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden="true">
    <path d="M12 20V5" /><path d="m6 11 6-6 6 6" /><path d="M6 21h12" opacity=".55" />
  </svg>;
}

/** 部署模式：辅助瞄准并进模式里，只留普通与硬核两种。 */
export type DeployMode = 'normal' | 'hardcore';

export function DeploymentPanel({ mobile, tapToShoot, weapon, mode, clearedWaves = 0, onWeapon, onMode, onStart, onBack, onReplay, disabled }: {
  mobile?: boolean; tapToShoot?: boolean; weapon: WeaponId; mode: DeployMode;
  clearedWaves?: number;
  onWeapon: (weapon: WeaponId) => void;
  onMode: (mode: DeployMode) => void;
  onStart: () => void; onBack: () => void; onReplay: () => void; disabled: boolean;
}) {
  const gun = WEAPONS.find(item => item.id === weapon)!;
  const skill = SKILLS[gun.id];
  // 已解锁的排前面、锁着的排后面：列表顺序本身就是进度条。
  const ordered = sortedWeaponIds(clearedWaves).map(id => WEAPONS.find(item => item.id === id)!);
  const locked = ordered.filter(item => !weaponUnlocked(item.id, clearedWaves));
  return <div className="armory">
    <div className="armory-content">
      <div className="armory-rack">
        <div className="armory-rack-head">
          <h2>选择武器</h2>
          <span className="armory-unlock-total">累计 {clearedWaves} 波 · {ordered.length - locked.length}/{ordered.length}</span>
        </div>
        <div className="armory-list" role="group" aria-label="选择武器">
          {ordered.map(item => {
            const open = weaponUnlocked(item.id, clearedWaves);
            return <button key={item.id} aria-label={open ? `选择${item.label}` : `${item.label}未解锁，${unlockHint(item.id, clearedWaves)}`}
              aria-pressed={weapon === item.id} disabled={!open} aria-disabled={!open}
              className={open ? '' : 'is-locked'}
              onClick={() => { if (open) onWeapon(item.id); }}>
              <img src={`./armory/${item.id}.webp`} alt="" width="100" height="50" decoding="async" />
              {/* 锁定提示写在枪名下面第二行：这一栏只有 23% 宽，横着放会顶出面板。 */}
              <span className="armory-gun-name">{item.label}
                {!open && <em className="armory-lock">通过 {WEAPON_UNLOCK_WAVES[item.id]} 波解锁</em>}
              </span>
            </button>;
          })}
        </div>
      </div>
      <div className="armory-showcase" aria-live="polite">
        <div className="armory-heading"><h2>{gun.label}</h2><span>{gun.short}</span></div>
        <div className="armory-art"><img key={gun.id} src={`./armory/${gun.id}.webp`} width="1000" height="500" alt={`${gun.label}立绘`} decoding="async" fetchPriority="high" /></div>
        <div className="armory-specs"><span><b>{gun.damage}</b> 基础伤害</span><span><b>{gun.capacity}</b> 弹容量</span></div>
        <div className="armory-skill" style={{ color: skill.color }}>
          <SkillIcon weapon={gun.id} size={46} />
          <div><h3>{skill.name}</h3><p>{skill.detail}</p><small>持续 {skill.duration} 秒 · 冷却 {skill.cooldown} 秒</small></div>
        </div>
      </div>
      {/* 模式与辅助瞄准合并成同一组单选：选哪个模式就定了辅助瞄准，不再让玩家配两次。 */}
      <section className="aim-assist-card" aria-labelledby="run-mode-title">
        <div className="run-mode" role="radiogroup" aria-label="选择模式">
          <h3 className="run-mode-title" id="run-mode-title">选择模式</h3>
          <button type="button" role="radio" aria-checked={mode === 'normal'} className={mode === 'normal' ? 'is-active' : ''} onClick={() => onMode('normal')}>
            <span className="run-mode-mark" aria-hidden="true" />
            <span className="run-mode-text"><strong>普通模式<em className="run-mode-badge">推荐</em></strong><span>20 波 · 启用辅助瞄准</span></span>
          </button>
          {/* 硬核不再有解锁门槛：新玩家想直接挑战也能选，描述只写它和普通的差别。 */}
          <button type="button" role="radio" aria-checked={mode === 'hardcore'} className={mode === 'hardcore' ? 'is-active' : ''}
            onClick={() => onMode('hardcore')}>
            <span className="run-mode-mark" aria-hidden="true" />
            <span className="run-mode-text"><strong>硬核模式</strong>
              <span>20 波 · 禁用辅助瞄准</span>
            </span>
          </button>
        </div>
      </section>
    </div>
    <footer className="armory-footer"><div className="armory-links">
      <button className="armory-rank armory-rank-back" onClick={onBack} aria-label="返回开始界面">‹ 返回</button>
      <button type="button" className="armory-replay" onClick={onReplay} aria-label="重放序幕剧情">重放剧情</button>
    </div>
      <span className="armory-controls">{mobile ? (tapToShoot ? '点按目标射击' : '左下滑动瞄准 · 右侧开火') : '左键射击 · R 换弹 · 右键技能'}</span>
      <button className="start-button armory-start" data-state={disabled ? 'loading' : 'default'} aria-busy={disabled} onClick={onStart} disabled={disabled}>{disabled ? '准备枪械' : '进入游戏'}<span aria-hidden="true">→</span></button>
    </footer>
  </div>;
}

/** 舞王僵尸的血条：只画比例，不显示具体血量数字。 */
export function BossBar({ boss }: { boss: NonNullable<GameSnapshot['boss']> }) {
  const percent = Math.round(Math.max(0, Math.min(1, boss.ratio)) * 100);
  return <div className={`boss-bar ${boss.dancing ? 'is-dancing' : ''} ${boss.invulnerable ? 'is-invulnerable' : ''}`} role="progressbar"
    aria-label={boss.invulnerable ? '舞王僵尸血量（技能期间无敌）' : '舞王僵尸血量'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <span className="boss-bar-name">舞王僵尸{boss.invulnerable ? ' · 无敌' : boss.dancing ? ' · 起舞' : ''}</span>
    <div className="boss-bar-track"><i style={{ width: `${percent}%` }} /></div>
  </div>;
}

export function BreachOverlay({ breach }: { breach: NonNullable<GameSnapshot['breach']> }) {
  return <section className="breach-review" aria-label="突破者特写">
    <div className="breach-title"><h2>防线失守</h2></div>
    <div className="breach-culprit" data-testid="breached-zombie" data-zombie-id={breach.id}>
      <span>突破者</span><strong>{ZOMBIE_TYPES[breach.kind].label}</strong><small>从{breach.side}突破哨站</small>
    </div>
  </section>;
}

/**
 * 通关字幕：参考序幕的做法，先用一行大字把「你坚守到了天亮」播出来，
 * 播完（或点一下）才出现「进入无尽 / 退回主菜单」的确认弹窗，两步分开。
 */
export function VictoryCaption({ onDone }: { onDone: () => void }) {
  return <section className="victory-caption" role="status" aria-live="assertive" onClick={onDone}>
    <div className="victory-caption-rule" aria-hidden="true" />
    <p className="victory-caption-line">你坚守到了天亮</p>
    <p className="victory-caption-sub">坚守，掩护更多人撤离</p>
    <button type="button" className="victory-caption-skip" onClick={event => { event.stopPropagation(); onDone(); }}>继续</button>
  </section>;
}

export function ResultPanel({ result, record, breach, scores, persistent, victoryChoice = false, onMenu, onEndless, onSettle, onTalents }: {
  result: RunResult; record: PersonalRecord | null; breach: GameSnapshot['breach'];
  scores: readonly ScoreEntry[]; persistent: boolean;
  victoryChoice?: boolean; onMenu: () => void; onEndless?: () => void; onSettle?: () => void; onTalents?: () => void;
}) {
  const focus = useRef<HTMLHeadingElement>(null);
  useEffect(() => { focus.current?.focus({ preventScroll: true }); }, []);
  const culprit = breach ? `${ZOMBIE_TYPES[breach.kind].label}从${breach.side}突破哨站` : '僵尸已逼近哨塔';
  // 普通模式打通 20 波：结算顶部换成守到天亮的字幕，不再显示突破者。
  const won = result.rogue?.won === true;
  const forfeited = result.forfeited === true;
  const weapon = result.rogue?.weapon ?? 'pistol';
  const board = scoresFor(scores, weapon);
  const rank = board.findIndex(entry => entry.id === result.id) + 1;
  return <section className={`result-screen${victoryChoice ? ' has-victory-choice' : ''}`} aria-label="游戏结束">
    <div className="result-panel">
      <div className="result-summary">
        <h2 ref={focus} tabIndex={-1}>{won ? '守到天亮' : '防线失守'}</h2>
        <p className={won ? 'result-victory-line' : undefined}>{won ? '你坚守到了天亮...' : forfeited ? '你主动结束了本局，成绩照常计入排行榜。' : culprit}</p>
        <span className="result-time-label">{WEAPONS.find(gun => gun.id === result.rogue?.weapon)?.label}</span>
        <strong className="result-time" data-testid="survival-result">{result.rogue?.completed ?? 0} 波</strong>
        <p>有效战斗 {formatDuration(result.duration, true)}</p>
        <div className="result-stats">
          <span><b>{result.kills}</b> 击杀</span>
          <span><b>{result.shots}</b> 发射</span>
          <span><b>{result.shots ? Math.round(result.hits / result.shots * 100) : 0}%</b> 命中率</span>
        </div>
        {/* 天赋点按本局击杀 1:1 结算，直接写在结算面板上。 */}
        {!victoryChoice && <p className="result-talents" data-testid="result-talents">获得天赋点 <b>+{result.kills}</b></p>}
        {victoryChoice ? <p className="result-choice-hint">先定下这一步，再看成绩。</p>
          : <>
            {onTalents && <button className="result-talents-button" onClick={onTalents}>天赋 <span aria-hidden="true">✦</span></button>}
            <button className="start-button" onClick={onMenu}>返回主菜单 <span aria-hidden="true">→</span></button>
          </>}
      </div>
      {victoryChoice && <div className="victory-dialog-backdrop">
        <div className="victory-dialog" role="dialog" aria-modal="true" aria-labelledby="victory-dialog-title">
          <h3 id="victory-dialog-title">守到天亮</h3>
          <p>要继续守下去吗？无尽模式里僵尸会一波比一波难缠。</p>
          <button className="start-button" onClick={onEndless}>进入无尽模式 <span aria-hidden="true">（难度大幅提升）</span></button>
          <button className="text-button" onClick={onSettle}>退回主菜单</button>
        </div>
      </div>}
      <div className="result-leaderboard">
        <div className="board-heading"><h3>本机排行榜</h3><span>本武器 · 前 10</span></div>
        <div className="result-board-scroll">
          <LocalLeaderboard entries={board} currentId={victoryChoice ? undefined : result.id} compact />
        </div>
        <p className="board-footnote">{victoryChoice ? '选择结算后才会记录本局成绩。' : <>
          {rank ? `本局第 ${rank} 名。` : '本局未进入本机榜。'}
          {record?.status === 'new' && '刷新了个人最高波数！'}
          {!persistent && '浏览器存储不可用，成绩仅在本次会话保留。'}
        </>}</p>
      </div>
    </div>
  </section>;
}
