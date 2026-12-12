/**
 * 全服榜的分数编码。
 *
 * 云端每个玩家只存一个数字，而界面要显示「通过波数」和「总击杀数」两列，
 * 所以把两个量放进同一个整数：高位是已通过波数，低位是总击杀数。
 * 同一波数下击杀多的排前面，与玩家看到的列一致。
 *
 * 击杀数上限 99999：到位后不再增长（再多也只是同一档），避免低位溢出进高位改掉波数。
 * 改动这里一定要同步换 BOARD_KEYS 版本，否则旧成绩会被按新规则解码成错的数字。
 */
export const KILL_CAP = 99999;

/** 波数每升一档占用 100000，低位留给 0..99999 的击杀数。 */
const WAVE_UNIT = 100000;

export interface ScoreInput {
  completed: number;
  kills: number;
}

export function boardScore({ completed, kills }: ScoreInput): number {
  const waves = Math.max(0, Math.round(Number.isFinite(completed) ? completed : 0));
  const capped = Math.min(KILL_CAP, Math.max(0, Math.round(Number.isFinite(kills) ? kills : 0)));
  return waves * WAVE_UNIT + capped;
}

export function scoreParts(score: number): { waves: number; kills: number } {
  const total = Math.max(0, Math.round(Number.isFinite(score) ? score : 0));
  return { waves: Math.floor(total / WAVE_UNIT), kills: total % WAVE_UNIT };
}

export interface BoardRow {
  player_id: string;
  player_name: string;
  score: number;
  rank: number;
}

/**
 * 榜单一律只显示远端真实上报的成绩：按分数降序、重排名次、截断到 limit。
 *
 * 名次由这里现算，不直接用服务端返回的 rank —— 截断到 limit 之后名次必须与表里
 * 删掉的行一致，否则会出现「第 1 名下面跟着第 3 名」。
 */
export function rankBoardRows(rows: BoardRow[], limit: number): BoardRow[] {
  return [...rows]
    .sort((a, b) => b.score - a.score || a.player_id.localeCompare(b.player_id))
    .slice(0, Math.max(1, limit))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

/** 本局还没上传成功时用的临时玩家 id：只要不和真实 id 撞车就行。 */
export const LOCAL_PLAYER_ID = '__this_run__';

/**
 * 结算面板里「本局」那一行：名字用平台下发的昵称，不写「本局」。
 * 身份还没就绪时昵称是空的，先写「我」；身份一到，面板会用同一个 id 重算这一行。
 */
export function selfBoardRow({ playerId, playerName, score }: { playerId?: string; playerName?: string; score: number }): BoardRow {
  return {
    player_id: playerId || LOCAL_PLAYER_ID,
    player_name: playerName?.trim() || '我',
    score,
    rank: 0,
  };
}

/**
 * 把「本局」成绩并进榜。
 *
 * 结算画面必须立刻看到这一局：上传是异步的，身份没就绪时还可能根本没传上去。
 * 同一玩家优先保留分数更高的那一条（远端已经刷到更高分时用远端），
 * 本局掉出前 N 名时仍然挂在末尾，让玩家看得到自己的名次。
 */
export function mergeSelfRow(current: BoardRow[], self: BoardRow | null, limit: number): BoardRow[] {
  if (!self) return current;
  const existing = current.find(row => row.player_id === self.player_id);
  const best = existing && existing.score >= self.score ? existing : self;
  const ranked = [...current.filter(row => row.player_id !== self.player_id), best]
    .sort((a, b) => b.score - a.score || a.player_id.localeCompare(b.player_id))
    .map((row, index) => ({ ...row, rank: index + 1 }));
  const top = ranked.slice(0, Math.max(1, limit));
  return top.some(row => row.player_id === best.player_id) ? top : [...top, ranked.find(row => row.player_id === best.player_id)!];
}
