import { UPGRADES, UPGRADE_IDS, eligibleUpgrades, originalWaveCounts, waveCounts } from './rogue';
import type { UpgradeLevels } from './upgrades';
import type { WeaponId } from './weapons';
import { WEAPON_IDS } from './weapons';
import { SURVIVAL, type Difficulty, type RunResult } from './config';

// 开局护甲新比例单独记榜；旧 v1 与 armor-v2 数据保留在原键。
export const LEADERBOARD_KEY = 'undead-tower.leaderboard.armor-v3';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export interface PersonalRecord { status: 'first' | 'new' | 'tied' | 'chasing'; previous: number | null; difference: number; }

/** 在写入本次成绩前比较同难度最佳，按界面显示的十分之一秒比较。 */
export function personalRecord(result: RunResult, entries: RunResult[]): PersonalRecord {
  if (result.rogue) {
    const scores = entries.filter(r => r.id !== result.id && r.difficulty === result.difficulty && r.rogue?.version === result.rogue!.version && r.rogue?.weapon === result.rogue!.weapon).map(r => r.rogue!.completed);
    const previous = scores.length ? Math.max(...scores) : null, difference = result.rogue.completed - (previous ?? 0);
    return { status: previous === null ? 'first' : difference > 0 ? 'new' : difference === 0 ? 'tied' : 'chasing', previous, difference: Math.abs(difference) };
  }
  const previous = entries.filter(r => r.difficulty === result.difficulty && r.id !== result.id).reduce<number | null>((best, r) => best === null ? r.duration : Math.max(best, r.duration), null);
  if (previous === null) return { status: 'first', previous, difference: 0 };
  const difference = (Math.floor(result.duration * 10 + 1e-6) - Math.floor(previous * 10 + 1e-6)) / 10;
  return { status: difference > 0 ? 'new' : difference === 0 ? 'tied' : 'chasing', previous, difference: Math.abs(difference) };
}
const difficulties: Difficulty[] = ['easy', 'normal', 'hard'];

function validPickCount(weapon: WeaponId, levels: UpgradeLevels, completed: number) {
  const total = UPGRADE_IDS.reduce((sum, id) => sum + levels[id], 0);
  if (total === completed) return true;
  // 旧版每枪共 41 级，全部升满后仍能继续清波。
  const oldCaps = { damage: 5, rate: 5, magazine: 4, reload: 4, critical_chance: 5, critical_damage: 4, duration: 4, cooldown: 4 };
  return completed > 41 && total === 41 && !levels.bonus && eligibleUpgrades(weapon).every(id =>
    levels[id] === (Object.hasOwn(oldCaps, id) ? oldCaps[id as keyof typeof oldCaps] : 3));
}

function validWaveTotal(g: NonNullable<RunResult['rogue']>) {
  const counts = g.ruleset === 'waves-v3' ? waveCounts(g.failedWave) : originalWaveCounts(g.failedWave);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  if (g.waveTotal === total) return true;
  const retiredSlots = [0,0,0,0,1,2,2,3,5];
  return !g.ruleset && g.waveTotal === total + (retiredSlots[g.failedWave] ?? 0);
}

// Older score sheets stored zeroes for every weapon, including retired upgrades.
const retiredUpgradeKeys = new Set(['shotgun_choke', 'shotgun_impact']);

function isResult(value: unknown): value is RunResult {
  if (!value || typeof value !== 'object') return false;
  const r = value as RunResult;
  if (r.rogue !== undefined) {
    const g = r.rogue;
    if (!g || g.version !== 2 || !WEAPON_IDS.includes(g.weapon) || !Number.isSafeInteger(g.seed) || g.seed < 0 || g.seed > 0xffffffff
      || ![g.completed, g.failedWave, g.waveKills, g.waveTotal].every(n => Number.isSafeInteger(n) && n >= 0)
      || g.failedWave !== g.completed + 1 || !validWaveTotal(g) || g.waveKills >= g.waveTotal
      || !Number.isFinite(g.clearTime) || g.clearTime < 0 || g.clearTime > r.duration || g.waveKills > r.kills
      || !g.levels || !Object.entries(UPGRADES).every(([id, upgrade]) => { const n = g.levels[id as keyof typeof UPGRADES]; return Number.isInteger(n) && n >= 0 && (n <= upgrade.max || (!g.ruleset && 'weapon' in upgrade)); })
      || Object.entries(g.levels).some(([key, level]) => key !== 'bonus' && !Object.hasOwn(UPGRADES, key) && !(level === 0 && retiredUpgradeKeys.has(key)))
      || (g.levels.bonus !== undefined && (!g.levels.bonus || typeof g.levels.bonus !== 'object' || Array.isArray(g.levels.bonus) || Object.entries(g.levels.bonus).some(([key, bonus]) => !Object.hasOwn(UPGRADES, key) || typeof bonus !== 'number' || !Number.isSafeInteger(bonus * 2) || bonus < 0 || bonus > 2 * g.levels[key as keyof typeof UPGRADES])))
      || UPGRADE_IDS.some(id => g.levels[id] > 0 && !eligibleUpgrades(g.weapon).includes(id as keyof typeof UPGRADES))
      || !validPickCount(g.weapon, g.levels, g.completed)) return false;
  }
  return typeof r.id === 'string' && r.id.length > 0 && difficulties.includes(r.difficulty)
    && Number.isFinite(r.duration) && r.duration >= 0
    && [r.kills, r.shots, r.hits].every(n => Number.isSafeInteger(n) && n >= 0)
    && r.hits <= r.shots && (r.rogue ? r.kills <= r.hits * (r.rogue.weapon === 'sniper' ? SURVIVAL.maxZombies : 10) : r.kills <= r.hits)
    && typeof r.endedAt === 'string' && Number.isFinite(Date.parse(r.endedAt));
}

export function rankResults(entries: RunResult[]): RunResult[] {
  const unique = [...new Map(entries.filter(isResult).map(entry => [entry.id, entry])).values()];
  return difficulties.flatMap(difficulty => [undefined, ...WEAPON_IDS].flatMap(weapon => unique.filter(r => r.difficulty === difficulty && r.rogue?.weapon === weapon)
    .sort((a, b) => (a.rogue && b.rogue ? b.rogue.completed - a.rogue.completed || b.rogue.waveKills - a.rogue.waveKills || a.rogue.clearTime - b.rogue.clearTime : b.duration - a.duration || b.kills - a.kills) || a.endedAt.localeCompare(b.endedAt) || a.id.localeCompare(b.id)).slice(0, 10)));
}

/** 存储不可用时保留当前会话成绩，且明确向 UI 返回保存失败。 */
export class LeaderboardStore {
  private entries: RunResult[] = [];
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
      const raw = this.storage.getItem(this.key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      this.entries = rankResults([...this.entries, ...(Array.isArray(parsed) ? parsed.filter(isResult) : [])]);
    } catch { /* 损坏数据不会阻止游戏；下一次保存可替换损坏 JSON。 */ }
    return [...this.entries];
  }
  record(result: RunResult) {
    this.entries = rankResults([...this.read(), result]);
    try {
      if (!this.storage) throw new Error('storage unavailable');
      this.storage.setItem(this.key, JSON.stringify(this.entries));
      this.persistent = true;
    } catch { this.persistent = false; }
    return [...this.entries];
  }
}

export function formatDuration(seconds: number, precise = false) {
  const tenths = Math.floor(Math.max(0, seconds) * 10 + 1e-6);
  const minutes = Math.floor(tenths / 600);
  const rest = Math.floor(tenths / 10) % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}${precise ? `.${tenths % 10}` : ''}`;
}
