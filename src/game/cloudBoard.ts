import { getPlatformService } from '../skill-modules/platform-services/platform-service.mjs';
import { createLeaderboard } from '../skill-modules/platform-services/leaderboard.mjs';
import type { PlatformService } from '../skill-modules/platform-services/platform-service.mjs';
import type { Leaderboard, QueryResult, ReportResult } from '../skill-modules/platform-services/leaderboard.mjs';
import { bootStatus, markHostMessage, setTargetOrigin } from './bootStatus';
import type { BootStatus } from './bootStatus';
import type { WeaponId } from './weapons';
import { WEAPON_IDS } from './weapons';
import type { RunResult } from './config';
import { boardScore, rankBoardRows, scoreParts } from './boardScore';
import type { BoardRow } from './boardScore';

export { boardScore, scoreParts };
export type { BoardRow };

/**
 * 每把枪一张全服榜。boardKey 在这里集中定义，configure / report / query 永远取同一个值。
 *
 * 榜单只显示真实上报的总击杀数：换版前的旧榜（`undead_tower_wave_<枪>`，编码是
 * 「波数 / 末波击杀 / 用时」）不再读取、不再合并，也不会被换算成新的击杀数混进表里。
 * 旧键的数据原样留在服务端，只是这个面板不再展示它。
 */
export const BOARD_KEYS: Record<WeaponId, string> = {
  rifle: 'sz_survival_v1_board_rifle',
  p90: 'sz_survival_v1_board_p90',
  pistol: 'sz_survival_v1_board_pistol',
  revolver: 'sz_survival_v1_board_revolver',
  sniper: 'sz_survival_v1_board_sniper',
};
/** 波数 × 100000 + 击杀数；给到 1000 波、每波满击杀也装得下。 */
const SCORE_RANGE: [number, number] = [0, 100_000_000];

let cached: { service: PlatformService; board: Leaderboard } | null = null;
/**
 * 诊断用时间戳：服务创建时刻与它第一次脱离 pending 的时刻。
 * 两者相差极小 → 拿不到父页地址，压根没开始监听；接近 20 秒 → 监听上了但父页没发身份。
 */
let createdStamp = 0;
let settledStamp = 0;

/**
 * 父页 origin：SDK 只接受 `event.source === parent && event.origin === origin` 的 runtime-init，
 * 所以这里必须给出「直接父页」的地址，给错和被拒是同一件事。
 *
 * 证据强弱排序：
 * 1. 上一次真的从父页收到消息时记下的 origin —— 逐字来自浏览器的 event.origin，没有推断成分。
 * 2. `document.referrer` —— 通常就是嵌入页（直接父页）。正式环境可能被 no-referrer 掐掉。
 * 3. `ancestorOrigins[0]` —— 这是**最外层**祖先，不是直接父页；只在父页本身又嵌在外层页面时才有差别，
 *    因此放在最后当兜底，不能优先用。
 *
 * 三者都拿不到就返回 undefined，让 SDK 按自己的规则推导（它也会先试 referrer），
 * 我们要避免比 SDK 更早给出一个可能错的地址。
 */
const ORIGIN_KEY = 'undead-tower.platform-origin';

function rememberedOrigin(): string | undefined {
  try {
    const value = sessionStorage.getItem(ORIGIN_KEY);
    return value && /^https?:\/\//.test(value) ? value : undefined;
  } catch { return undefined; }
}

function parentOrigin(): string | undefined {
  const seen = rememberedOrigin();
  if (seen) return seen;
  try {
    if (document.referrer) {
      const origin = new URL(document.referrer).origin;
      if (/^https?:\/\//.test(origin)) return origin;
    }
  } catch { /* 忽略非法 referrer */ }
  try {
    const list = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
    const first = list && list.length ? list[0] : '';
    if (first && first !== 'null' && /^https?:\/\//.test(first)) return first;
  } catch { /* 非浏览器或权限受限 */ }
  return undefined;
}

let watchingParent = false;
/** 只记录父页 origin，不参与换票：真正的身份仍然只由 platform-service 处理。 */
function watchParentOrigin() {
  if (watchingParent || typeof window === 'undefined' || window.parent === window) return;
  watchingParent = true;
  window.addEventListener('message', event => {
    if (event.source !== window.parent) return;
    const data = event.data as { type?: unknown } | null;
    markHostMessage(event.origin, typeof data?.type === 'string' ? data.type : '');
    if (!/^https?:\/\//.test(event.origin) || event.origin === location.origin) return;
    try { sessionStorage.setItem(ORIGIN_KEY, event.origin); } catch { /* 隐私模式忽略 */ }
  });
}

/** 同一页面复用一份服务与一份榜单配置；服务被释放后自动重建。 */
function current() {
  const target = parentOrigin();
  setTargetOrigin(target);
  const service = getPlatformService({ initTimeoutMs: 20000, targetOrigin: target });
  if (!cached || cached.service !== service) {
    if (!createdStamp) createdStamp = Date.now();
    settledStamp = 0;
    service.on('state-change', (next: string) => { if (next !== 'pending' && !settledStamp) settledStamp = Date.now(); });
    const board = createLeaderboard({ service });
    for (const weapon of WEAPON_IDS) {
      board.configure('desc', 'BEST', SCORE_RANGE, BOARD_KEYS[weapon], { type: 'comprehensive' });
    }
    cached = { service, board };
  }
  return cached;
}

/** 入口调用一次：挂身份监听、建榜参数就绪。不阻塞首帧与预览 ready。 */
export function startPlatform() {
  watchParentOrigin();
  const { service } = current();
  if (!service.disposed) void service.init();
  installDiagnostics();
  return service;
}

/**
 * 控制台一键诊断：排行榜连不上时先把面板里的那行字读出来；
 * 面板没打开（或想看到更底层的字段）时在控制台执行 `__boardDiag()`。
 */
function installDiagnostics() {
  if (typeof window === 'undefined') return;
  const scope = window as Window & { __boardDiag?: () => unknown };
  scope.__boardDiag = () => ({
    ...bootStatus(),
    hosted: window.parent !== window,
    referrer: document.referrer,
    platformState: cached?.service.getState() ?? 'uninitialized',
    handshakeMs: createdStamp && settledStamp ? settledStamp - createdStamp : 0,
    boardKeys: BOARD_KEYS,
  });
}

export function disposePlatform() {
  if (!cached) return;
  cached.service.dispose();
  cached = null;
}

export interface BoardReport { result: string; message: string; rank?: number; score?: number; }

/**
 * 身份可能在本局结束的同一刻才变 active：先等一段时间再放弃，
 * 否则手机上刚打完的一局会被判成「身份未就绪」而直接丢掉。
 */
function waitForIdentity(service: PlatformService, timeoutMs: number) {
  if (service.isReady()) return Promise.resolve();
  return new Promise<void>(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      off();
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    const off = service.on('state-change', (next: string) => { if (next === 'active') finish(); });
    if (service.isReady()) finish();
  });
}

export async function reportRun(result: RunResult): Promise<BoardReport> {
  const rogue = result.rogue;
  if (!rogue) return { result: 'SKIPPED', message: '没有波次成绩' };
  const { service, board } = current();
  if (!service.disposed) void service.init();
  await service.whenReady();
  await waitForIdentity(service, 15000);
  if (!service.isReady()) return { result: 'PLATFORM_UNAVAILABLE', message: '平台身份未就绪，成绩仅保留在本机' };
  // 成绩按整局累计的总击杀数上报（含失败那一波），不再是最后一波的数据。
  const send = () => board.report(boardScore({ completed: rogue.completed, kills: result.kills }), undefined, undefined, { boardKey: BOARD_KEYS[rogue.weapon] });
  let report: ReportResult = await send();
  // 身份刚就绪时首次请求偶发失败，等一拍再试一次，别让本局成绩白丢。
  if (report.result !== 'OK') {
    await new Promise(resolve => setTimeout(resolve, 800));
    if (service.isReady()) report = await send();
  }
  return { result: report.result, message: report.message, rank: report.rank, score: report.score };
}

export type BoardState =
  | { kind: 'loading' }
  | { kind: 'ready'; items: BoardRow[]; self: BoardRow | null }
  | { kind: 'empty' }
  | { kind: 'offline'; state: string; elapsedMs: number; boot: BootStatus }
  | { kind: 'error'; message: string };

/**
 * 查榜：身份不可用时返回 offline，由界面提示重新加载游戏。
 *
 * 只查一张键（每把枪的新榜，存的是「波数 + 整局总击杀数」）。换版前的旧成绩不再读取，
 * 也不再按波表现算击杀数并进表里：打开面板就是一次查询、零计算，表里的每一行都是
 * 真实上报过的数据。
 */
export async function queryBoard(weapon: WeaponId, limit = 20): Promise<{ platform: PlatformService; state: BoardState }> {
  const { service, board } = current();
  if (!service.disposed) void service.init();
  await service.whenReady();
  const elapsedMs = createdStamp && settledStamp ? settledStamp - createdStamp : 0;
  if (!service.isReady()) return { platform: service, state: { kind: 'offline', state: service.getState(), elapsedMs, boot: bootStatus() } };

  const result: QueryResult = await board.query(undefined, { boardKey: BOARD_KEYS[weapon], limit, includeSelf: true });
  if (result.result !== 'OK' && result.result !== 'BOARD_NOT_FOUND' && result.result !== 'ARCHIVED') {
    if (result.result === 'PLATFORM_UNAVAILABLE') {
      return { platform: service, state: service.isReady() ? { kind: 'error', message: '排行榜暂不可用' } : { kind: 'offline', state: service.getState(), elapsedMs, boot: bootStatus() } };
    }
    return { platform: service, state: { kind: 'error', message: result.message || '加载失败' } };
  }

  const items = rankBoardRows((result.items ?? []) as BoardRow[], limit);
  return { platform: service, state: items.length ? { kind: 'ready', items, self: items.find(row => row.player_id === service.getPlayerId()) ?? null } : { kind: 'empty' } };
}
