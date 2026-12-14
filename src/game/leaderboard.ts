import type { RunResult } from './config';
import { WEAPON_IDS, type WeaponId } from './weapons';

// 沿用旧存档键。没有武器字段的旧成绩保留在总榜。
export const LEADERBOARD_KEY = 'undead-tower.leaderboard.armor-v3';
/** 新存档的外壳版本；数组里只有 ScoreEntry。 */
const FORMAT_VERSION = 4;
/**
 * 保留条数。本机榜用来记「自己的最好成绩」，不是全量历史；
 * 旧版按「难度 × 武器」分成十几组各留 10 条，上限取 200 才能把旧存档整份接住，
 * 又不至于让 localStorage 无限长。
 */
export const MAX_ENTRIES = 200;

export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;

export interface ScoreEntry { id: string; waves: number; kills: number; weapon?: WeaponId; }

export function scoresFor(entries: readonly ScoreEntry[], weapon?: WeaponId) {
  return weapon ? entries.filter(entry => entry.weapon === weapon) : entries;
}

export interface PersonalRecord { status: 'first' | 'new' | 'tied' | 'chasing'; previous: number | null; difference: number; }

const wavesOf = (result: RunResult) => Math.max(0, Math.floor(result.rogue?.completed ?? 0));
const killsOf = (result: RunResult) => Math.max(0, Math.floor(result.kills));

/**
 * 新格式的一条成绩。类型与取值都要过一遍：存档是可以被手改的，
 * 但这里只挡住「进不了排序」的数据，不参与任何玩法校验。
 */
function isEntry(value: unknown): value is ScoreEntry {
  const entry = value as Partial<ScoreEntry> | null;
  return Boolean(entry)
    && typeof entry!.id === 'string' && entry!.id.length > 0
    && Number.isSafeInteger(entry!.waves) && (entry!.waves as number) >= 0
    && Number.isSafeInteger(entry!.kills) && (entry!.kills as number) >= 0;
}

/**
 * 旧格式的一条成绩（整份 RunResult）。
 *
 * 旧记录保留仍可识别的武器，升级与波表不参与判定，
 * 所以旧成绩里出现过哪些升级、等级有没有超出当前上限，都不再决定这条成绩是否有效。
 * 没有波次的历史成绩（旧生存计时榜）不属于波数榜，读不出来就跳过。
 */
function fromLegacyResult(value: unknown): ScoreEntry | null {
  if (!value || typeof value !== 'object') return null;
  const result = value as { id?: unknown; kills?: unknown; rogue?: { completed?: unknown; weapon?: unknown } };
  const waves = result.rogue?.completed;
  if (typeof result.id !== 'string' || !result.id) return null;
  if (!Number.isSafeInteger(waves) || (waves as number) < 0) return null;
  if (!Number.isSafeInteger(result.kills) || (result.kills as number) < 0) return null;
  const weapon = WEAPON_IDS.find(id => id === result.rogue?.weapon);
  return { id: result.id, waves: waves as number, kills: result.kills as number, weapon };
}

/**
 * 解析存档，同时认两种形态：
 * - `{ version, entries: [...] }`：新格式；
 * - `[...]`：旧格式（整份结算数组），逐条抽出波数与击杀。
 *
 * `migrate` 表示这份数据是旧格式且确实抽出了成绩：调用方据此把它就地压成新格式，
 * 让旧文件里残留的升级表在下一次读取时就消失。
 * 单条坏数据只会被跳过，不会让整份存档作废。
 */
function parse(raw: string | null): { entries: ScoreEntry[]; migrate: boolean } {
  if (!raw) return { entries: [], migrate: false };
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return { entries: [], migrate: false }; }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const entries = (data as { entries?: unknown }).entries;
    return { entries: Array.isArray(entries) ? entries.filter(isEntry) : [], migrate: false };
  }
  if (!Array.isArray(data)) return { entries: [], migrate: false };
  const entries = data.map(item => isEntry(item) ? item : fromLegacyResult(item))
    .filter((entry): entry is ScoreEntry => entry !== null);
  return { entries, migrate: entries.length > 0 };
}

/**
 * 同一局重复结算只保留最好的一次：波数优先，其次总击杀。
 * 名次相同时按 id 排，保证重新读取的顺序稳定。
 */
export function rankEntries(entries: readonly ScoreEntry[]): ScoreEntry[] {
  const best = new Map<string, ScoreEntry>();
  for (const entry of entries) {
    if (!isEntry(entry)) continue;
    const previous = best.get(entry.id);
    if (!previous || entry.waves > previous.waves || (entry.waves === previous.waves && entry.kills > previous.kills)) {
      best.set(entry.id, entry);
    }
  }
  return [...best.values()]
    .sort((a, b) => b.waves - a.waves || b.kills - a.kills || a.id.localeCompare(b.id))
    .slice(0, MAX_ENTRIES);
}

/** 写入本次成绩前的对比：比自己以前最好的一次多打了几波。 */
export function personalRecord(result: RunResult, entries: readonly ScoreEntry[]): PersonalRecord {
  const waves = wavesOf(result);
  const previous = entries
    .filter(entry => entry.id !== result.id)
    .reduce<number | null>((best, entry) => best === null ? entry.waves : Math.max(best, entry.waves), null);
  if (previous === null) return { status: 'first', previous, difference: 0 };
  const difference = waves - previous;
  return { status: difference > 0 ? 'new' : difference === 0 ? 'tied' : 'chasing', previous, difference: Math.abs(difference) };
}

/** 存储不可用时保留当前会话成绩，且明确向 UI 返回保存失败。 */
export class LeaderboardStore {
  private entries: ScoreEntry[] = [];
  private storage?: StoragePort;
  persistent = true;

  constructor(storage?: StoragePort, private key = LEADERBOARD_KEY) {
    try { this.storage = storage ?? window.localStorage; }
    catch { this.persistent = false; }
    this.read();
  }
  read() {
    if (!this.storage) { this.persistent = false; return [...this.entries]; }
    try {
      const stored = parse(this.storage.getItem(this.key));
      this.entries = rankEntries([...this.entries, ...stored.entries]);
      // 旧数组在第一次读到时就压成新格式：写失败也不影响本次读取到的成绩。
      if (stored.migrate) this.save();
    } catch { /* 拿不到存储时保留内存里的成绩，下一次保存会再试。 */ }
    return [...this.entries];
  }
  /** 落盘只在有存储且条目合法时发生；写失败由 persistent 明确报告给 UI。 */
  private save() {
    try {
      if (!this.storage) throw new Error('storage unavailable');
      this.storage.setItem(this.key, JSON.stringify({ version: FORMAT_VERSION, entries: this.entries }));
      this.persistent = true;
    } catch { this.persistent = false; }
  }
  record(result: RunResult) {
    this.entries = rankEntries([...this.read(), { id: result.id, waves: wavesOf(result), kills: killsOf(result), weapon: result.rogue?.weapon }]);
    this.save();
    return [...this.entries];
  }
}

export function formatDuration(seconds: number, precise = false) {
  const tenths = Math.floor(Math.max(0, seconds) * 10 + 1e-6);
  const minutes = Math.floor(tenths / 600);
  const rest = Math.floor(tenths / 10) % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}${precise ? `.${tenths % 10}` : ''}`;
}
