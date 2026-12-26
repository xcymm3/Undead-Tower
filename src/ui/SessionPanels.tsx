import { SkillIcon } from './SkillHud';
import { LocalLeaderboard } from './LocalLeaderboard';
import { SKILLS } from '../game/rogue';
import { WEAPONS } from '../game/weapons';
import type { WeaponId } from '../game/weapons';
import { sortedWeaponIds, unlockHint, weaponUnlocked, WEAPON_UNLOCK_WAVES } from '../game/progression';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CROSSHAIR_TONES, type CrosshairTone } from '../game/crosshair';
import { ZOMBIE_TYPES } from '../game/config';
import type { GameSnapshot, RunResult } from '../game/config';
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
        <p>将清空机器人图鉴、升级图鉴、武器解锁进度和成就统计，并恢复新手提示。<b>天赋和本机排行榜成绩会保留。</b></p>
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

/** 陈列台位于枪械后方，使用独立的矢量轨道，避免把武器画进背景。 */
function WeaponStand() {
  return <svg className="weapon-stand" viewBox="0 0 800 400" aria-hidden="true" fill="none">
    <g transform="translate(400,191)" stroke="#c7fcff">
      <circle r="171" strokeWidth="2" opacity=".65" />
      <circle r="181" strokeWidth="7" strokeDasharray="66 24 2 4 2 4 2 180.31" opacity=".9" />
      <circle r="158" strokeWidth="8" strokeDasharray="2 10.1" opacity=".68"/>
      <path d="M-340 40h80m-105 18h127m50-58h38M340-40h-80m105-18H238M188 0h-38" strokeWidth="3"/>
    </g>
    <ellipse cx="400" cy="357" rx="210" ry="19" fill="#181c4044"/>
    <ellipse cx="400" cy="353" rx="237" ry="27" stroke="#22efff" strokeWidth="4" strokeDasharray="390 22 25 10"/>
    <ellipse cx="400" cy="353" rx="213" ry="19" stroke="#eaffff" strokeWidth="2"/>
    <path fill="#fff" d="M132 90l6 18 17 5-17 5-6 18-6-18-17-5 17-5zM663 288l5 16 14 4-14 5-5 15-5-15-14-5 14-4z"/>
    <path fill="#ffda51" stroke="#181c40" strokeWidth="2" d="m640 61 6 19 18 5-18 6-6 18-6-18-18-6 18-5zM191 276l4 12 12 4-12 4-4 12-4-12-12-4 12-4z"/>
  </svg>;
}

function WeaponMark({ locked }: { locked: boolean }) {
  return <svg className="weapon-mark" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" fill="none">
    {locked ? <><path d="M7 10V7a5 5 0 1 1 10 0v3"/><rect x="4" y="10" width="16" height="12" rx="3" fill="currentColor"/><path d="M12 15v2" stroke="white"/></>
      : <path d="m4 12 5 5L20 6" strokeWidth="4"/>}
  </svg>;
}

export function DeploymentPanel({ mobile, tapToShoot, weapon, mode, clearedWaves = 0, onWeapon, onMode, onStart, disabled }: {
  mobile?: boolean; tapToShoot?: boolean; weapon: WeaponId; mode: DeployMode;
  clearedWaves?: number;
  onWeapon: (weapon: WeaponId) => void;
  onMode: (mode: DeployMode) => void;
  onStart: () => void; disabled: boolean;
}) {
  const gun = WEAPONS.find(item => item.id === weapon)!;
  const skill = SKILLS[gun.id];
  // 已解锁的排前面、锁着的排后面：列表顺序本身就是进度条。
  const ordered = sortedWeaponIds(clearedWaves).map(id => WEAPONS.find(item => item.id === id)!);
  const locked = ordered.filter(item => !weaponUnlocked(item.id, clearedWaves));
  return <>
    <div className="armory-content">
      <div className="armory-rack">
        <div className="armory-rack-head">
          <h2>选择武器</h2>
          <span className="armory-unlock-total">累计 {clearedWaves} 波 <b>{ordered.length - locked.length} / {ordered.length}</b></span>
        </div>
        <div className="armory-list" role="group" aria-label="选择武器">
          {ordered.map(item => {
            const open = weaponUnlocked(item.id, clearedWaves);
            return <button key={item.id} aria-label={open ? `选择${item.label}` : `${item.label}未解锁，${unlockHint(item.id, clearedWaves)}`}
              aria-pressed={weapon === item.id} disabled={!open} aria-disabled={!open}
              className={open ? '' : 'is-locked'}
              onClick={() => { if (open) onWeapon(item.id); }}>
              <img src={`./armory/${item.id}.webp`} alt="" width="100" height="50" />
              <span className="armory-gun-name">{item.label}
                {!open && <em className="armory-lock"><span>累计 </span>{WEAPON_UNLOCK_WAVES[item.id]} 波<span>解锁</span></em>}
              </span>
              {(!open || weapon === item.id) && <WeaponMark locked={!open} />}
            </button>;
          })}
        </div>
      </div>
      <div className="armory-showcase" aria-live="polite">
        <div className="armory-heading"><h2>{gun.label}</h2><span>{gun.short}</span></div>
        <div className="armory-art">
          <WeaponStand />
          <img key={gun.id} src={`./armory/${gun.id}.webp`} width="1000" height="500" alt={`${gun.label}立绘`} fetchPriority="high" />
        </div>
        <div className="armory-detail">
          <dl className="armory-specs">
            <div><dt>基础伤害</dt><dd>{gun.damage}</dd></div>
            <div><dt>弹容量</dt><dd>{gun.capacity}</dd></div>
            <div><dt>换弹时间</dt><dd>{gun.reloadDuration}<small> 秒</small></dd></div>
          </dl>
          <div className="armory-skill">
            <SkillIcon weapon={gun.id} size={46} />
            <div><h3>{skill.name}</h3><small>持续 {skill.duration} 秒 · 冷却 {skill.cooldown} 秒</small><p>{skill.detail}</p></div>
          </div>
        </div>
      </div>
    </div>
    <footer className="armory-footer">
      <span className="armory-controls">{mobile ? (tapToShoot ? '点按目标射击' : '左下滑动瞄准 · 右侧开火')
        : <><span><kbd>左键</kbd> 射击</span><span><kbd>R</kbd> 换弹</span><span><kbd>右键</kbd> 技能</span></>}</span>
      <section className="aim-assist-card" aria-label="选择模式">
        <div className="run-mode" role="radiogroup" aria-label="选择模式">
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
      <button className="comic-action armory-start" data-state={disabled ? 'loading' : 'default'} aria-busy={disabled} onClick={onStart} disabled={disabled}>
        {disabled ? '准备枪械' : '进入游戏'}
        <svg width="42" height="28" viewBox="0 0 42 28" fill="currentColor" aria-hidden="true">
          <path d="M1 1h11l10 13-10 13H1l10-13zm17 0h11l10 13-10 13H18l10-13z" />
        </svg>
      </button>
    </footer>
  </>;
}

/** 首领血条只画比例，不显示具体血量数字。 */
export function BossBar({ boss }: { boss: NonNullable<GameSnapshot['boss']> }) {
  const percent = Math.round(Math.max(0, Math.min(1, boss.ratio)) * 100);
  const name = ZOMBIE_TYPES.dancer.label;
  const phase = boss.invulnerable ? '无敌' : boss.dancing ? '召唤中' : '';
  return <div className={`boss-bar ${boss.dancing ? 'is-dancing' : ''} ${boss.invulnerable ? 'is-invulnerable' : ''}`} role="progressbar"
    aria-label={`${name}血量${phase && `（${phase}）`}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <span className="boss-bar-name">{name}{phase && ` · ${phase}`}</span>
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
 * 通关字幕先显示「你坚守到了天亮」，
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
  const culprit = breach ? `${ZOMBIE_TYPES[breach.kind].label}从${breach.side}突破哨站` : '机器人已逼近哨塔';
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
          <p>要继续守下去吗？无尽模式里机器人会一波比一波难缠。</p>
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
