import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LeaderboardStore, scoresFor } from '../../src/game/leaderboard';
import { LeaderboardBrowser, LocalLeaderboard } from '../../src/ui/LocalLeaderboard';

const old = { id: 'legacy', waves: 8, kills: 50 };
const scores = [
  old,
  { id: 'a', weapon: 'p90', waves: 7, kills: 200 },
  { id: 'b', weapon: 'rifle', waves: 7, kills: 110 },
  { id: 'c', weapon: 'p90', waves: 6, kills: 300 },
] as const;

describe('本机排行榜', () => {
  it('总榜保留历史成绩，按武器筛选时不猜测旧数据的归属', () => {
    expect(scoresFor(scores)).toEqual(scores);
    expect(scoresFor(scores, 'p90').map(row => row.id)).toEqual(['a', 'c']);
    expect(scoresFor(scores, 'pistol')).toEqual([]);
  });
  it('兼容第三版存档，读取时不覆盖已有成绩', () => {
    const store = new LeaderboardStore({
      getItem: () => JSON.stringify({ version: 3, entries: [old] }),
      setItem: () => { throw new Error('read-only'); },
    });
    expect(store.read()).toEqual([old]);
    expect(store.persistent).toBe(true);
  });
  it('主菜单默认显示总榜，可切换五种武器', () => {
    const html = renderToStaticMarkup(createElement(LeaderboardBrowser, { entries: scores }));
    expect(html).toContain('历史成绩');
    expect(html).toContain('全部武器');
    expect(html.match(/<button/g)).toHaveLength(6);
    expect(html).not.toMatch(/全服|上传|登录/);
  });
  it('结算高亮本局，保留完整击杀数', () => {
    const html = renderToStaticMarkup(createElement(LocalLeaderboard, {
      entries: [{ ...old, kills: 150000 }], currentId: old.id, compact: true,
    }));
    expect(html).toContain('current-result');
    expect(html).toContain('150000');
  });
  it('只展示前十名', () => {
    const entries = Array.from({ length: 12 }, (_, i) => ({ ...old, id: String(i) }));
    const html = renderToStaticMarkup(createElement(LocalLeaderboard, { entries }));
    expect(html.match(/<td>/g)).toHaveLength(40);
  });
  it('空榜提示完成一局', () => {
    const html = renderToStaticMarkup(createElement(LocalLeaderboard, { entries: [] }));
    expect(html).toContain('暂无成绩');
  });
});
