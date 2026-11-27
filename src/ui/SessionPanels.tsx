import { BuildInventory } from './BuildInventory';
import { SkillIcon } from './SkillHud';
import { SKILLS } from '../game/rogue';
import { WEAPONS } from '../game/weapons';
import type { WeaponId } from '../game/weapons';
import { useEffect, useRef } from 'react';
import { ZOMBIE_TYPES } from '../game/config';
import type { Difficulty, GameSnapshot, RunResult } from '../game/config';
import { formatDuration } from '../game/leaderboard';
import type { PersonalRecord } from '../game/leaderboard';

export function PauseMenu({ onResume, onRestart, onMenu }: {
  onResume: () => void; onRestart: () => void; onMenu: () => void;
}) {
  return <section className="pause-screen" aria-labelledby="pause-title">
    <div className="pause-content">
      <h2 id="pause-title">游戏已暂停</h2>
      <button className="start-button" onClick={onResume}>继续游戏</button>
      <button className="text-button" onClick={onRestart}>重新开始坚守</button>
      <button className="text-button" onClick={onMenu}>返回主菜单</button>
    </div>
  </section>;
}

export function DeploymentPanel({ mobile, tapToShoot, weapon, onWeapon, onStart, onLeaderboard, disabled }: {
  mobile?: boolean; tapToShoot?: boolean; weapon: WeaponId; onWeapon: (weapon: WeaponId) => void;
  onStart: () => void; onLeaderboard: () => void; disabled: boolean;
}) {
  const gun = WEAPONS.find(item => item.id === weapon)!;
  const skill = SKILLS[gun.id];
  return <div className="armory">
    <header className="armory-header">
      <h1 id="game-title">深圳事变</h1>
      <span className="armory-location">深圳湾 · 滨海防线</span>
    </header>
    <div className="armory-content">
      <div className="armory-rack">
        <h2>选择武器</h2>
        <div className="armory-list" role="group" aria-label="选择武器">
          {WEAPONS.map(item => <button key={item.id} aria-label={`选择${item.label}`} aria-pressed={weapon === item.id} onClick={() => onWeapon(item.id)}>
            <img src={`./armory/${item.id}.webp`} alt="" width="100" height="50" /><span>{item.label}</span>
          </button>)}
        </div>
      </div>
      <div className="armory-showcase" aria-live="polite">
        <div className="armory-heading"><h2>{gun.label}</h2><span>{gun.short}</span></div>
        <div className="armory-art"><img key={gun.id} src={`./armory/${gun.id}.webp`} width="1000" height="500" alt={`${gun.label}立绘`} /></div>
        <div className="armory-specs"><span><b>{gun.damage}</b> 基础伤害</span><span><b>{gun.capacity}</b> 弹容量</span></div>
        <div className="armory-skill" style={{ color: skill.color }}>
          <SkillIcon weapon={gun.id} size={46} />
          <div><h3>{skill.name}</h3><p>{skill.detail}</p><small>持续 {skill.duration} 秒 · 冷却 {skill.cooldown} 秒</small></div>
        </div>
      </div>
    </div>
    <footer className="armory-footer"><button className="armory-rank" onClick={onLeaderboard}>本机排行榜</button>
      <span className="armory-controls">{mobile ? (tapToShoot ? '点按目标射击' : '左下滑动瞄准 · 右侧开火') : '左键射击 · R 换弹 · 右键技能'}</span>
      <button className="start-button armory-start" data-state={disabled ? 'loading' : 'default'} aria-busy={disabled} onClick={onStart} disabled={disabled}>{disabled ? '准备枪械' : '开始坚守'}<span aria-hidden="true">→</span></button>
    </footer>
  </div>;
}

export function LeaderboardTable({ entries, difficulty, weapon, highlightId }: { entries: RunResult[]; difficulty: Difficulty; weapon?: WeaponId; highlightId?: string }) {
  const rows = entries.filter(entry => entry.difficulty === difficulty && (!weapon || entry.rogue?.weapon === weapon));
  if (!rows.length) return <div className="empty-leaderboard"><p>暂无成绩</p></div>;
  return <div className="leaderboard-scroll"><table className="leaderboard-table"><caption className="sr-only">武器波数排行榜</caption><thead><tr><th scope="col">排名</th><th scope="col">武器</th><th scope="col">通过波数</th><th scope="col">末波击杀</th><th scope="col">日期</th></tr></thead><tbody>{rows.map((row, index) => <tr key={row.id} className={row.id === highlightId ? 'current-result' : ''}><td>{String(index + 1).padStart(2, '0')}{row.id === highlightId && <small>本次</small>}</td><td>{WEAPONS.find(gun => gun.id === row.rogue?.weapon)?.label}</td><td>{row.rogue?.completed ?? 0} 波</td><td>{row.rogue?.waveKills ?? 0}</td><td>{new Date(row.endedAt).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })}</td></tr>)}</tbody></table></div>;
}

export function BreachOverlay({ breach }: { breach: NonNullable<GameSnapshot['breach']> }) {
  return <section className="breach-review" aria-label="突破者特写">
    <div className="breach-title"><h2>防线失守</h2></div>
    <div className="breach-culprit" data-testid="breached-zombie" data-zombie-id={breach.id}>
      <span>突破者</span><strong>{ZOMBIE_TYPES[breach.kind].label}</strong><small>从{breach.side}突破哨站</small>
    </div>
  </section>;
}

export function ResultPanel({ result, entries, saved, record, breach, onRetry, onMenu }: { result: RunResult; entries: RunResult[]; saved: boolean; record: PersonalRecord | null; breach: GameSnapshot['breach']; onRetry: () => void; onMenu: () => void }) {
  const focus = useRef<HTMLHeadingElement>(null);
  useEffect(() => { focus.current?.focus({ preventScroll: true }); }, []);
  const rank = entries.filter(r => r.difficulty === result.difficulty && r.rogue?.weapon === result.rogue?.weapon).findIndex(r => r.id === result.id);
  const culprit = breach ? `${ZOMBIE_TYPES[breach.kind].label}从${breach.side}突破哨站` : '僵尸已逼近哨塔';
  return <section className="result-screen" aria-label="游戏结束"><div className="result-panel">
    <div className="result-summary"><h2 ref={focus} tabIndex={-1}>防线失守</h2><p>{culprit}</p>
      <span className="result-time-label">{WEAPONS.find(gun => gun.id === result.rogue?.weapon)?.label} · 已通过</span><strong className="result-time" data-testid="survival-result">{result.rogue?.completed ?? 0} 波</strong><p>倒在第 {result.rogue?.failedWave} 波 · 本波击杀 {result.rogue?.waveKills} / {result.rogue?.waveTotal}</p><p>有效战斗 {formatDuration(result.duration, true)}</p>
      {record && <div className={`personal-record ${record.status}`} data-testid="personal-record" role="status">
        {record.status === 'first' ? '首次纪录' : record.status === 'new' ? `新纪录 · 提高 ${record.difference} 波` : record.status === 'tied' ? '追平个人最佳' : `个人最佳 ${record.previous} 波`}
      </div>}
      {result.rogue && <BuildInventory weapon={result.rogue.weapon} levels={result.rogue.levels} />}<div className="result-stats"><span><b>{result.kills}</b> 击杀</span><span><b>{result.shots}</b> 发射</span><span><b>{result.shots ? Math.round(result.hits / result.shots * 100) : 0}%</b> 命中率</span></div><p className="record-notice" role="status">{saved ? rank >= 0 ? `已保存 · 本武器榜第 ${rank + 1} 名` : '本次未进入前 10 名' : '浏览器无法保存，本次成绩仅在当前页面保留。'}</p><button className="start-button" onClick={onRetry}>再守一次 <span aria-hidden="true">→</span></button><button className="text-button" onClick={onMenu}>返回主菜单</button></div>
    <div className="result-leaderboard"><div className="board-heading"><h3>坚守排行榜</h3><span>本武器 · 本机前 10</span></div><LeaderboardTable entries={entries} difficulty={result.difficulty} weapon={result.rogue?.weapon} highlightId={result.id} /><p className="board-footnote">同波按末波击杀、清波用时排名。</p></div>
  </div></section>;
}
