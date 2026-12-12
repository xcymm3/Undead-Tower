import { useEffect, useRef, useState } from 'react';
import { BOSS_WAVE_INTERVAL, HELL_WAVE } from '../game/config';
import type { GamePhase } from '../game/config';
import { waveIntel } from '../game/rogue';

/** 倒计时结束后保留横幅做淡出的时长，与 hud.css 里的 transition 对齐。 */
const FADE_MS = 560;

/**
 * 波次横幅：屏幕正中的「准备迎战」+ 倒计时数字，本波有新僵尸时在下方单独一块提示。
 *
 * 倒计时归零时 phase 会立刻切到 playing，所以横幅不能只在 countdown 阶段渲染：
 * 先把 is-leaving 挂上淡出，等过渡结束再卸载，玩家才看得到淡出而不是瞬间消失。
 */
export function WaveBanner({ phase, wave, countdown, healthScale = 1 }: { phase: GamePhase; wave: number; countdown: number; healthScale?: number }) {
  const [visible, setVisible] = useState(phase === 'countdown');
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (phase === 'countdown') {
      setVisible(true);
      setLeaving(false);
      return;
    }
    if (!visible) return;
    setLeaving(true);
    timer.current = window.setTimeout(() => { setVisible(false); setLeaving(false); }, FADE_MS);
  }, [phase, visible]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!visible) return null;

  // 血量倍率仍然生效，但不再播报：无尽后期的数字会大到失去意义，只留波次本身。
  const boss = wave % BOSS_WAVE_INTERVAL === 0;
  const hell = healthScale > 1 || wave >= HELL_WAVE;
  const tips = waveIntel(wave);
  const title = `准备迎战 · 第 ${wave} 波`;
  // 倒计时归零后仍显示最后一个数字，避免淡出时数字跳成 0。
  const number = Math.max(1, countdown);

  return <section className={`wave-countdown ${hell ? 'is-hell' : ''} ${leaving ? 'is-leaving' : ''}`} role="status">
    <span className="wave-countdown-title">{title}</span>
    {boss && <p className="wave-boss-alert" data-testid="boss-incoming">
      {/* Boss 血量只按波数算，不吃每波 ×1.4 的倍率，这里不能再挂僵尸生命倍率。 */}
      Boss 来袭 · 舞王僵尸
    </p>}
    <strong key={number} className="countdown-number">{number}</strong>
    {tips.length > 0 && <div className="wave-intel">
      <span className="wave-intel-label">新敌人</span>
      {tips.map(tip => <p className="enemy-intel" key={tip}>{tip}</p>)}
    </div>}
  </section>;
}

/**
 * 开局字幕：像波次横幅一样直接浮在地图背景上（没有黑底）。
 * 镜头开局就停在正前方，字幕一放完立刻进入第 1 波的读秒。
 */
export function IntroCaption({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return <div className="intro-caption" role="status" data-testid="intro-caption">
    <p className="intro-caption-line">你是最后的守望者</p>
    <p className="intro-caption-sub">掩护民众撤离</p>
  </div>;
}
