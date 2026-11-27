import { getInputPlatform } from './input/input-platform';
import { BuildInventory } from './ui/BuildInventory';
import { TouchHud } from './ui/TouchHud';
import { SkillHud } from './ui/SkillHud';
import { ROGUE_KEY, waveIntel } from './game/rogue';
import { hitFeedbackText, type HitFeedback } from './game/hitFeedback';
import { UpgradePanel } from './ui/UpgradePanel';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { initUiStage } from './display/ui-stage';
import { Game } from './game/Game';
import { WEAPONS } from './game/weapons';
import type { WeaponId } from './game/weapons';
import { FIXED_DIFFICULTY } from './game/config';
import type { GameSnapshot } from './game/config';
import { formatDuration, LeaderboardStore, personalRecord } from './game/leaderboard';
import type { PersonalRecord } from './game/leaderboard';
import { BreachOverlay, DeploymentPanel, LeaderboardTable, PauseMenu, ResultPanel } from './ui/SessionPanels';

const touchModeKey = 'undead-tower.touch.tap-to-shoot';
const initialState: GameSnapshot = { weaponsReady: false, weaponIndex: 0, requestedWeapon: 0, switching: false, reloadQueued: false, inventory: WEAPONS.map(gun => gun.capacity), phase: 'ready', mode: 'survival', difficulty: FIXED_DIFFICULTY, survived: 0, alive: 0, zombieCounts: { normal: 0, cone: 0, bucket: 0, football: 0, giant: 0, wizard: 0, charger: 0, howler: 0, berserker: 0 }, nearest: null, spawnRate: 0, speed: 0, result: null, ammo: 30, reloading: false, shots: 0, hits: 0, kills: 0, fps: 0, yaw: 0, pitch: 0, sound: true, volume: 1, breach: null, pixelated: false };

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
  const dialog = useRef<HTMLDialogElement>(null);
  const resumeAfterSettings = useRef(false);
  const [state, setState] = useState(initialState);
  const [error, setError] = useState('');
  const [tapToShoot, setTapToShoot] = useState(() => {
    try { return localStorage.getItem(touchModeKey) === 'true'; } catch { return false; }
  });
  const [settings, setSettings] = useState(false);
  const [feedback, setFeedback] = useState<(HitFeedback & { key: number }) | null>(null);
  const [record, setRecord] = useState<PersonalRecord | null>(null);
  const hitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [fullscreen, setFullscreen] = useState(false);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('pistol');
  const [boardWeapon, setBoardWeapon] = useState<WeaponId>('pistol');
  const scoreDialog = useRef<HTMLDialogElement>(null);
  const [leaderboard] = useState(() => new LeaderboardStore(undefined, ROGUE_KEY));
  const [entries, setEntries] = useState(() => leaderboard.read());
  const [saved, setSaved] = useState(leaderboard.persistent);

  useEffect(() => {
    if (!host.current) return;
    const ui = initUiStage(host.current);
    setOverlay(ui.root);
    try {
      const instance = new Game(host.current, {
        onState: setState,
        onHit: hit => {
          clearTimeout(hitTimer.current);
          setFeedback({ ...hit, key: performance.now() });
          hitTimer.current = setTimeout(() => setFeedback(null), 520);
        },
        onError: setError,
        onEnd: result => { setRecord(personalRecord(result, leaderboard.read())); setEntries(leaderboard.record(result)); setSaved(leaderboard.persistent); setFeedback(null); },
      });
      game.current = instance;
      Object.assign(globalThis, { __GAME_PROBE__: { snapshot: () => instance.probe() } });
      if (import.meta.env.DEV && import.meta.env.MODE === 'replay') window.__undeadReplay = instance.replayControls();
      if (import.meta.env.DEV) window.__undeadTower = { snapshot: () => instance.diagnostics() };
    } catch (cause) {
      console.error(cause);
      setError('无法启动 3D 场景。请使用支持 WebGL 2 的浏览器重新打开。');
    }
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      clearTimeout(hitTimer.current);
      document.removeEventListener('fullscreenchange', onFullscreen);
      Reflect.deleteProperty(globalThis, '__GAME_PROBE__');
      delete window.__undeadTower;
      delete window.__undeadReplay;
      game.current?.dispose();
      game.current = null;
      ui.dispose();
    };
  }, [leaderboard]);

  useEffect(() => {
    game.current?.setTapToShoot(tapToShoot);
  }, [tapToShoot]);

  const openSettings = () => {
    resumeAfterSettings.current = state.phase === 'playing' || state.phase === 'countdown';
    game.current?.pause();
    setSettings(true);
    dialog.current?.showModal();
  };
  const closeSettings = () => {
    dialog.current?.close();
    setSettings(false);
    if (resumeAfterSettings.current) game.current?.start();
  };
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setError('当前窗口不支持全屏，请在独立浏览器中打开游戏。'); }
  };

  const mobile = getInputPlatform() === 'mobile';
  const weapon = state.rogue?.stats ?? WEAPONS[state.weaponIndex];
  const playerActive = state.phase === 'playing' || state.phase === 'countdown';
  const ammoBars = Math.min(50, weapon.capacity);
  const pendingWeapon = state.requestedWeapon !== state.weaponIndex;

  return <main data-platform={mobile ? 'mobile' : 'pc'} className={`game-shell phase-${state.phase}`}>
    <div ref={host} className={`viewport ${state.pixelated ? 'pixelated' : ''}`} />
    {overlay && createPortal(<>
      {playerActive && <div className={`crosshair ${feedback ? 'is-hit' : ''} ${state.reloading ? 'is-reloading' : ''}`} aria-hidden="true"><i /><i /><i /><i /><b />{feedback && <span className="hit-mark" key={feedback.key}>×</span>}</div>}
      <div className="deadeye-reticle" aria-hidden="true"><i /><i /><i /><i /><span>目标锁定</span></div>
    <div className="vignette" aria-hidden="true" />

    {(playerActive || state.phase === 'ready') && <header className="topbar">
      <div className="top-actions">
        <button className="icon-button sound-button" onClick={() => game.current?.setSound(!state.sound)} aria-label={state.sound ? '关闭声音' : '开启声音'} title={state.sound ? '关闭声音 · M' : '开启声音 · M'}><Icon name={state.sound ? 'sound' : 'mute'} /></button>
        {(!mobile || document.fullscreenEnabled) && <button className="icon-button" onClick={toggleFullscreen} aria-label={fullscreen ? '退出全屏' : '进入全屏'} title="切换全屏"><Icon name="expand" /></button>}
        <button className="icon-button" onClick={openSettings} aria-label="游戏设置" title="游戏设置"><Icon name="settings" /></button>
        {playerActive && <button className="icon-button" onClick={() => game.current?.pause()} aria-label="暂停游戏" title="暂停 · Esc"><Icon name="pause" /></button>}
      </div>
    </header>}

    {state.phase === 'ready' && <section className="intro armory-screen" aria-labelledby="game-title">
      <DeploymentPanel mobile={mobile} tapToShoot={tapToShoot} weapon={selectedWeapon} onWeapon={setSelectedWeapon} onStart={() => { setFeedback(null); game.current?.begin(selectedWeapon); }} disabled={Boolean(error) || !state.weaponsReady} onLeaderboard={() => { setEntries(leaderboard.read()); scoreDialog.current?.showModal(); }} />
    </section>}

    {playerActive && <div className="hud" aria-label="游戏状态">
      {mobile && <TouchHud state={state} game={game.current} tapToShoot={tapToShoot} />}
      <aside className="objective"><div className="objective-score">
        <span><b>{state.kills}</b> 击杀</span><span><b>{state.hits}</b> 命中</span>
        <span><b>{state.shots ? Math.round(state.hits / state.shots * 100) + '%' : '—'}</b> 命中率</span>
      </div></aside>
      {state.mode === 'survival' && <>
        <div className="survival-clock"><strong data-testid="wave-number">第 {state.rogue?.wave ?? 1} 波</strong><small data-testid="survival-clock">{formatDuration(state.survived)}</small></div>
        <aside className="horde-status"><p data-testid="wave-remaining">本波剩余 <b>{state.rogue?.remaining ?? state.alive}</b> / {state.rogue?.total ?? state.alive}</p></aside>
        {state.nearest !== null && state.nearest < 14 && <div className="proximity danger">敌人逼近</div>}
      </>}
      {state.rogue && <><SkillHud state={state.rogue} /><BuildInventory weapon={state.rogue.weapon} levels={state.rogue.levels} compact /></>}
      {feedback && playerActive && <div className={`hit-feedback ${feedback.head || feedback.critical ? 'headshot' : ''}`} data-critical={feedback.critical} key={feedback.key}>{hitFeedbackText(feedback).label}<small>{hitFeedbackText(feedback).detail}</small></div>}
      <div className={`ammo-panel ${state.ammo === 0 ? 'empty' : ''}`}><div className="weapon-label"><RifleIcon /><span data-testid="weapon-name">{weapon.label}</span></div><div className="ammo-count"><strong data-testid="ammo">{state.rogue?.skill.active && weapon.id === 'rifle' ? '∞' : String(state.ammo).padStart(2, '0')}</strong><span>/ {weapon.capacity}</span></div><div className="ammo-bars" aria-hidden="true">{Array.from({ length: ammoBars }, (_, i) => <i key={i} className={i * weapon.capacity < state.ammo * ammoBars ? 'loaded' : ''} />)}</div><span className="reload-hint">{state.switching ? '切换中…' : pendingWeapon ? `动作结束后切换 · ${WEAPONS[state.requestedWeapon].label}` : state.reloadQueued ? '准备装填…' : state.reloading ? '正在更换弹匣…' : weapon.id === 'rifle' && state.rogue?.skill.active ? '弹药超载' : state.ammo === 0 ? '弹匣已空 · 自动装填' : <><kbd>R</kbd> 换弹</>}</span></div>
      {state.reloading && <div className="reload-progress" role="status"><span>装填中</span><i /></div>}
    </div>}

    {state.phase === 'paused' && !settings && <PauseMenu
      onResume={() => game.current?.start()}
      onRestart={() => { setFeedback(null); game.current?.reset(); }}
      onMenu={() => { setFeedback(null); game.current?.menu(); }} />}

    {state.phase === 'countdown' && <section className="wave-countdown" role="status"><span>准备迎战 · 第 {state.rogue?.wave} 波</span><strong>{state.rogue?.countdown}</strong>{waveIntel(state.rogue?.wave ?? 1).map(tip => <p className="enemy-intel" key={tip}>{tip}</p>)}</section>}
    {state.phase === 'upgrade' && state.rogue && <UpgradePanel key={state.rogue.wave} state={state.rogue} onConfirm={id => game.current?.chooseUpgrade(id)} />}
    {state.phase === 'breaching' && state.breach && <BreachOverlay breach={state.breach} />}
    {state.phase === 'failed' && state.result && <ResultPanel result={state.result} entries={entries} saved={saved} record={record} breach={state.breach} onRetry={() => game.current?.reset()} onMenu={() => game.current?.menu()} />}

    <dialog ref={scoreDialog} className="settings-dialog leaderboard-dialog" aria-labelledby="leaderboard-title" onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}>
      <div className="dialog-heading"><div><h2 id="leaderboard-title">坚守排行榜</h2></div><button className="icon-button" onClick={() => scoreDialog.current?.close()} aria-label="关闭排行榜"><Icon name="close" /></button></div>
      <p className="settings-intro">每把武器的本机前 10 名</p><label className="leaderboard-filter">武器 <select value={boardWeapon} onChange={event => setBoardWeapon(event.target.value as WeaponId)}>{WEAPONS.map(gun => <option key={gun.id} value={gun.id}>{gun.label}</option>)}</select></label><LeaderboardTable entries={entries} difficulty={FIXED_DIFFICULTY} weapon={boardWeapon} />
    </dialog>

    <dialog ref={dialog} className="settings-dialog" aria-labelledby="settings-title" onCancel={event => { event.preventDefault(); event.stopPropagation(); closeSettings(); }} onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}>
      <div className="dialog-heading"><div><h2 id="settings-title">哨站设置</h2></div><button className="icon-button" onClick={closeSettings} autoFocus aria-label="关闭设置"><Icon name="close" /></button></div>
      <label className="toggle-row"><span>游戏声音</span><input type="checkbox" checked={state.sound} onChange={event => game.current?.setSound(event.target.checked)} /><i /></label>
      <div className="volume-control"><label htmlFor="volume">总音量 <b>{Math.round(state.volume * 100)}%{!state.sound && ' · 已静音'}</b></label><input id="volume" type="range" min="0" max="100" step="1" value={Math.round(state.volume * 100)} onChange={event => game.current?.setVolume(Number(event.target.value) / 100)} /></div>
      <label className="toggle-row"><span>像素画面</span><input type="checkbox" checked={state.pixelated} onChange={event => game.current?.setPixelated(event.target.checked)} /><i /></label>
      {mobile && <label className="toggle-row"><span>点按目标射击</span><input type="checkbox" checked={tapToShoot} onChange={event => {
        const enabled = event.currentTarget.checked;
        setTapToShoot(enabled);
        try { localStorage.setItem(touchModeKey, String(enabled)); } catch { /* Session preference still applies. */ }
      }} /><i /></label>}
      {mobile && document.fullscreenEnabled && <button className="text-button" onClick={toggleFullscreen}>{fullscreen ? '退出全屏' : '进入全屏'}</button>}
      <button className="start-button dialog-done" data-state="success" aria-label="返回哨站" onClick={closeSettings}>完成 <Icon name="arrow" /></button>
    </dialog>

    {error && <div className="error-notice" role="alert"><p>{error}</p><button className="text-button" onClick={() => location.reload()}>重新加载</button></div>}

    </>, overlay)}
  </main>;
}
