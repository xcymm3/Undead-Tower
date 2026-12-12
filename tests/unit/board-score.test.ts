import { describe, expect, it } from 'vitest';
import { KILL_CAP, LOCAL_PLAYER_ID, boardScore, mergeSelfRow, rankBoardRows, scoreParts, selfBoardRow } from '../../src/game/boardScore';
import type { BoardRow } from '../../src/game/boardScore';

describe('结算面板里的「本局」一行', () => {
  it('名字用平台昵称，不是「本局」；身份没就绪时退成「我」', () => {
    expect(selfBoardRow({ playerId: 'p-1', playerName: '小明', score: 300042 }).player_name).toBe('小明');
    expect(selfBoardRow({ playerId: 'p-1', playerName: '  小明  ', score: 1 }).player_name).toBe('小明');
    expect(selfBoardRow({ playerName: '', score: 1 }).player_name).toBe('我');
    expect(selfBoardRow({ score: 1 }).player_name).toBe('我');
  });

  it('没有真实玩家 id 时用临时 id，排名先留给并榜阶段算', () => {
    expect(selfBoardRow({ playerName: '小明', score: 1 }).player_id).toBe(LOCAL_PLAYER_ID);
    expect(selfBoardRow({ playerId: 'p-1', score: 1 }).player_id).toBe('p-1');
    expect(selfBoardRow({ playerId: 'p-1', score: 1 }).rank).toBe(0);
  });

  it('并榜时同一个 id 只留一条：远端分数更高就用远端（含远端昵称）', () => {
    const remote: BoardRow[] = [{ player_id: 'p-1', player_name: '远端名', score: 500000, rank: 1 }];
    const local = selfBoardRow({ playerId: 'p-1', playerName: '本机名', score: 300042 });
    const merged = mergeSelfRow(remote, local, 10);
    expect(merged).toHaveLength(1);
    expect(merged[0].player_name).toBe('远端名');
    // 本机分数更高时用本机那条，昵称也跟着是本机的。
    const better = mergeSelfRow(remote, selfBoardRow({ playerId: 'p-1', playerName: '本机名', score: 900000 }), 10);
    expect(better[0].player_name).toBe('本机名');
  });
});

describe('全服榜计分：波数优先，总击杀数决胜', () => {
  it('波数进高位、击杀数进低位，解码能原样还原', () => {
    expect(boardScore({ completed: 3, kills: 42 })).toBe(300042);
    expect(scoreParts(300042)).toEqual({ waves: 3, kills: 42 });
  });

  it('击杀数上限 99999，超过不再增加', () => {
    const capped = boardScore({ completed: 7, kills: 120000 });
    expect(scoreParts(capped)).toEqual({ waves: 7, kills: KILL_CAP });
    expect(boardScore({ completed: 7, kills: KILL_CAP })).toBe(capped);
  });

  it('同波数比击杀，波数多的永远排在前面', () => {
    expect(boardScore({ completed: 2, kills: 900 })).toBeGreaterThan(boardScore({ completed: 2, kills: 899 }));
    expect(boardScore({ completed: 3, kills: 0 })).toBeGreaterThan(boardScore({ completed: 2, kills: KILL_CAP }));
  });

  it('异常输入不会算出负数或小数', () => {
    expect(boardScore({ completed: Number.NaN, kills: -5 })).toBe(0);
    expect(boardScore({ completed: 1.4, kills: 9.6 })).toBe(100010);
    expect(scoreParts(-100)).toEqual({ waves: 0, kills: 0 });
  });
});

describe('榜单只按远端真实成绩排名', () => {
  const row = (player_id: string, score: number, rank = 1): BoardRow => ({ player_id, player_name: player_id, score, rank });

  it('按分数降序重排名次，不用服务端返回的 rank', () => {
    const rows = rankBoardRows([row('a', 500095, 1), row('b', 900246, 2)], 10);
    expect(rows.map(item => [item.player_id, item.rank])).toEqual([['b', 1], ['a', 2]]);
  });

  it('截断到 limit，名次仍连续', () => {
    const rows = rankBoardRows([row('x', 100000), row('y', 200000), row('z', 300000)], 2);
    expect(rows.map(item => [item.player_id, item.rank])).toEqual([['z', 1], ['y', 2]]);
  });

  it('同分时按玩家 id 稳定排序，不会来回换位', () => {
    expect(rankBoardRows([row('b', 100), row('a', 100)], 10).map(item => item.player_id)).toEqual(['a', 'b']);
  });

  it('空榜返回空数组', () => {
    expect(rankBoardRows([], 10)).toEqual([]);
  });

  it('不会凭空多出行：旧版换算逻辑已经移除，函数只处理传入的行', () => {
    const rows = rankBoardRows([row('a', 900246)], 10);
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty('converted');
  });
});

describe('结算把本局成绩直接算进榜', () => {
  const row = (player_id: string, score: number, rank = 1): BoardRow => ({ player_id, player_name: player_id, score, rank });

  it('本局插进正确名次并重排后面的行', () => {
    const rows = mergeSelfRow([row('a', 900246), row('b', 500095)], row('me', 700120), 10);
    expect(rows.map(item => [item.player_id, item.rank])).toEqual([['a', 1], ['me', 2], ['b', 3]]);
  });

  it('远端已经是同一玩家且分数更高时用远端，不会出现两条自己', () => {
    const rows = mergeSelfRow([row('me', 900246)], row('me', 700120), 10);
    expect(rows).toHaveLength(1);
    expect(rows[0].score).toBe(900246);
  });

  it('本局比远端高时替换掉自己那条旧成绩', () => {
    const rows = mergeSelfRow([row('me', 300000), row('a', 900246)], row('me', 700120), 10);
    expect(rows.map(item => [item.player_id, item.score])).toEqual([['a', 900246], ['me', 700120]]);
  });

  it('空榜也出表：只有本局一行', () => {
    expect(mergeSelfRow([], row('me', 700120), 10)).toEqual([{ player_id: 'me', player_name: 'me', score: 700120, rank: 1 }]);
  });

  it('本局掉出前 N 名时仍挂在末尾，名次保持真实', () => {
    const rows = mergeSelfRow([row('a', 900246), row('b', 800000)], row('me', 100), 2);
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ player_id: 'me', rank: 3 });
  });

  it('没有本局成绩时原样返回', () => {
    const current = [row('a', 900246, 1)];
    expect(mergeSelfRow(current, null, 10)).toBe(current);
  });
});
