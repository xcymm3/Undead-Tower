import { useCallback, useEffect, useMemo, useState } from 'react';
import { queryBoard, startPlatform } from '../game/cloudBoard';
import type { BoardState } from '../game/cloudBoard';
import { LOCAL_PLAYER_ID, boardScore, mergeSelfRow, selfBoardRow, scoreParts } from '../game/boardScore';
import type { BoardRow } from '../game/boardScore';
import type { RunResult } from '../game/config';
import { WEAPONS } from '../game/weapons';
import type { WeaponId } from '../game/weapons';

/** 平台服务状态的中文说法；诊断行只用这些，避免把 noop 这类内部状态名直接甩给玩家。 */
const STATE_LABEL: Record<string, string> = {
  pending: '等待宿主',
  noop: '未建立连接',
  active: '已就绪',
};

/**
 * 全服榜：先 loading，再等身份，再查榜。身份没就绪时只能重新加载游戏，
 * 身份有效但请求失败时才给【重试】，两者不能混成同一句提示。
 */
export function CloudLeaderboard({ weapon, limit = 10, compact = false, selfResult }: { weapon: WeaponId; limit?: number; compact?: boolean; selfResult?: RunResult | null }) {
  const [state, setState] = useState<BoardState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selfId, setSelfId] = useState('');
  /** 平台下发的昵称：本局那条临时成绩也要显示玩家自己的名字，不能写成「本局」。 */
  const [selfName, setSelfName] = useState('');

  useEffect(() => {
    let cancelled = false;
    const platform = startPlatform();
    const load = async () => {
      setState({ kind: 'loading' });
      try {
        const { platform: service, state: next } = await queryBoard(weapon, limit);
        if (cancelled) return;
        setSelfId(service.getPlayerId());
        setSelfName(service.getPlayerName());
        setState(next);
      } catch {
        if (!cancelled) setState({ kind: 'error', message: '加载失败' });
      }
    };
    void load();
    // 身份迟到变 active 后面板自动重查；关闭面板时退订。
    const off = platform.on('state-change', (next: string) => { if (next === 'active' && !cancelled) void load(); });
    return () => { cancelled = true; off(); };
  }, [weapon, limit, attempt]);

  const retry = useCallback(() => setAttempt(value => value + 1), []);

  // 本局成绩：结算画面立刻把它算进榜里，不用等上传完成（也可能根本没传上去）。
  const selfRow = useMemo<BoardRow | null>(() => {
    const rogue = selfResult?.rogue;
    if (!rogue) return null;
    return selfBoardRow({
      playerId: selfId,
      playerName: selfName,
      score: boardScore({ completed: rogue.completed, kills: selfResult!.kills }),
    });
  }, [selfResult, selfId, selfName]);

  // 本局成绩先算进榜里：即使身份没就绪、全服数据读不到，结算页也至少能看到自己这一局。
  const rows = mergeSelfRow(state.kind === 'ready' ? state.items : [], selfRow, limit);
  const selfKey = selfRow?.player_id ?? selfId;
  const gunLabel = WEAPONS.find(gun => gun.id === weapon)?.label;
  const table = <div className="leaderboard-scroll"><table className={`leaderboard-table ${compact ? 'compact' : ''}`}>
    <caption className="sr-only">{gunLabel} 全服总击杀数排行榜</caption>
    <thead><tr><th scope="col">排名</th><th scope="col">玩家</th><th scope="col">通过波数</th><th scope="col">总击杀数</th></tr></thead>
    <tbody>{rows.map(item => {
      const { waves, kills } = scoreParts(item.score);
      const self = item.player_id === selfKey;
      return <tr key={`${item.player_id}-${item.rank}`} className={self ? 'current-result' : ''}>
        <td>{String(item.rank).padStart(2, '0')}</td>
        <td title={item.player_name}>{item.player_name || '指挥官'}</td>
        <td>{waves} 波</td>
        <td>{kills}</td>
      </tr>;
    })}</tbody>
  </table>
    {state.kind === 'loading' && <p className="cloud-board-loading">正在读取全服排行…其余玩家稍后补上</p>}
  </div>;

  if (state.kind === 'loading' && !selfRow) return <div className="cloud-board-status" role="status"><p>正在读取全服排行…</p></div>;
  if (state.kind === 'offline') {
    // 结算页有本局成绩：先展示自己这一行，技术诊断不往结算页里塞；主菜单的排行榜仍保留完整排查信息。
    if (selfRow) return <>{table}<p className="cloud-board-note">全服排行需在平台内查看，本局成绩已计入。</p></>;
    // 逐步缩小原因：不在宿主里 → 拿不到宿主地址（没开始监听）→ 首帧没上报 ready（宿主不会推身份）
    // → 宿主一条消息都没发 → 发了但没有身份那条 → 发了身份却被来源校验丢弃。
    const hosted = typeof window !== 'undefined' && window.parent !== window;
    const quick = state.elapsedMs > 0 && state.elapsedMs < 2000;
    const { readyReported: ready, hostMessage, hostOrigin, identityMessage, targetOrigin } = state.boot;
    const mismatch = Boolean(targetOrigin && hostOrigin && targetOrigin !== hostOrigin);
    const reason = !hosted ? ''
      : quick ? '没能确认宿主页面的地址，身份握手没有开始，全服成绩暂时读不到。'
        : !ready ? '游戏没有向宿主上报首帧就绪，宿主不会下发玩家身份，全服成绩暂时读不到。'
          : !hostMessage ? '宿主页面始终没有下发玩家身份，全服成绩暂时读不到。'
            : !identityMessage ? '宿主页面在通信，但没有下发玩家身份，全服成绩暂时读不到。'
              : '宿主下发了玩家身份，但来源校验没有通过，全服成绩暂时读不到。';
    const hint = !hosted ? ''
      : quick ? '点下面的按钮重新加载；这次读取会记住宿主地址，下一次就能正常建立连接。'
        : !ready ? '点下面的按钮重新加载会重新走一次首帧就绪上报；如果仍然如此，说明渲染循环没有走到上报。'
          : !hostMessage ? '点下面的按钮重新加载会重新换一次身份；如果仍然如此，是平台侧没有下发身份。'
            : !identityMessage ? '宿主消息里没有身份字段，通常是从编辑器预览打开而不是平台预览；换到平台预览再试一次。'
              : mismatch ? `本次记下的宿主地址是 ${targetOrigin}，身份消息却来自 ${hostOrigin}；正确来源已经存下，重新加载后即可建立连接。`
                : '身份消息缺少 api / token / app_id / player_id 中的字段，平台侧没有给出可用身份。';
    return <div className="cloud-board-status" role="status">
      {hosted
        ? <><p>{reason}</p><small>{hint}</small>
          <button className="cloud-board-action" onClick={() => location.reload()}>重新加载游戏</button></>
        : <><p>当前不是在平台里打开的，全服榜只在平台内可用。</p>
          <small>从平台打开游戏（或打包后的正式版本）才能读取全服成绩，本地直接打开读不到属正常。</small></>}
      <small className="cloud-board-diag">
        平台状态 {STATE_LABEL[state.state] ?? state.state} · 宿主 {hosted ? '已连接' : '未连接'}
        {state.elapsedMs > 0 ? ` · ${quick ? '握手 1 秒内即失败' : `${Math.round(state.elapsedMs / 1000)} 秒后超时`}` : ''}
        {hosted ? ` · 首帧就绪 ${ready ? '已上报' : '未上报'} · 宿主消息 ${identityMessage ? '含身份' : hostMessage ? '无身份' : '未收到'}` : ''}
        {hosted && mismatch ? ` · 来源 ${targetOrigin} ≠ ${hostOrigin}` : ''}
      </small>
    </div>;
  }
  if (state.kind === 'empty' && !selfRow) return <div className="cloud-board-status" role="status">
    <p>暂无成绩</p>
    <small>这张榜还没有人上榜，打完一局就会出现在这里。</small>
  </div>;
  if (state.kind === 'error') return <div className="cloud-board-status error" role="alert">
    <p>{state.message}</p>
    <button className="cloud-board-action" onClick={retry}>重试</button>
  </div>;

  return table;
}

/**
 * 左侧按枪械切换，右侧显示该武器的全服榜。
 *
 * 只有一张榜：通过波数 + 整局总击杀数，只显示真实上报过的成绩。
 * 换版前的旧成绩不会读取，也不会被换算后混进表里。
 */
export function LeaderboardBrowser({ initialWeapon = 'pistol', limit = 10 }: { initialWeapon?: WeaponId; limit?: number }) {
  const [weapon, setWeapon] = useState<WeaponId>(initialWeapon);
  return <div className="leaderboard-browser">
    <div className="leaderboard-weapons" role="group" aria-label="选择武器排行榜">
      {WEAPONS.map(gun => <button key={gun.id} type="button" aria-pressed={weapon === gun.id} onClick={() => setWeapon(gun.id)}>
        <img src={`./armory/${gun.id}.webp`} alt="" width="100" height="50" />
        <span>{gun.label}</span>
      </button>)}
    </div>
    <div className="leaderboard-board">
      <CloudLeaderboard weapon={weapon} limit={limit} />
    </div>
  </div>;
}
