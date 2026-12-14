import { useState } from 'react';
import { scoresFor, type ScoreEntry } from '../game/leaderboard';
import { WEAPONS, type WeaponId } from '../game/weapons';

type BoardProps = {
  entries: readonly ScoreEntry[];
  currentId?: string;
  compact?: boolean;
};

export function LocalLeaderboard({ entries, currentId, compact = false }: BoardProps) {
  if (!entries.length) return <div className="local-board-status" role="status">
    <p>暂无成绩</p><small>完成一局后，成绩会显示在这里。</small>
  </div>;
  return <div className="leaderboard-scroll">
    <table className={compact ? 'leaderboard-table compact' : 'leaderboard-table'}>
      <caption className="sr-only">本机成绩前十名</caption>
      <thead><tr><th scope="col">排名</th><th scope="col">武器</th><th scope="col">通过波数</th><th scope="col">总击杀</th></tr></thead>
      <tbody>{entries.slice(0, 10).map((entry, index) => {
        const label = WEAPONS.find(gun => gun.id === entry.weapon)?.label ?? '历史成绩';
        return <tr key={entry.id} className={entry.id === currentId ? 'current-result' : undefined}>
          <td>{String(index + 1).padStart(2, '0')}</td>
          <td>{label}</td><td>{entry.waves} 波</td><td>{entry.kills}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export function LeaderboardBrowser({ entries }: Pick<BoardProps, 'entries'>) {
  const [weapon, setWeapon] = useState<WeaponId>();
  return <div className="leaderboard-browser">
    <div className="leaderboard-weapons" role="group" aria-label="筛选本机成绩">
      <button type="button" aria-pressed={!weapon} onClick={() => setWeapon(undefined)}>全部武器</button>
      {WEAPONS.map(gun => <button key={gun.id} type="button" aria-pressed={weapon === gun.id} onClick={() => setWeapon(gun.id)}>
        <img src={`./armory/${gun.id}.webp`} alt="" width="100" height="50" />
        <span>{gun.label}</span>
      </button>)}
    </div>
    <div className="leaderboard-board"><LocalLeaderboard entries={scoresFor(entries, weapon)} /></div>
  </div>;
}
