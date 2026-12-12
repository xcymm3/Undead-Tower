import { WEAPON_IDS, type WeaponId } from './weapons';

/**
 * 枪械解锁进度：按「累计通过波数」算，跨局累加、只增不减。
 *
 * 存一个总数而不是存「已解锁了哪几把」：门槛改了以后旧存档自然按新门槛重算，
 * 不需要迁移，也不会出现「解锁表里有 P90 但总波数只有 3」这种自相矛盾的状态。
 */
export const WAVES_CLEARED_KEY = 'undead-tower.waves-cleared';

/** 已经开过几局：新手前两局的第 6 波神话保底靠它判断。 */
export const RUNS_PLAYED_KEY = 'undead-tower.runs-played';
/** 旧版「是否玩过一局」标记：迁移成局数计数，老玩家至少算 1 局。 */
const LEGACY_FIRST_RUN_KEY = 'undead-tower.played-once';

export function readRunsPlayed(): number {
  try {
    const raw = localStorage.getItem(RUNS_PLAYED_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
    }
    // 旧存档只有「玩过一局」标记：按 1 局算，不给老玩家重复发新手保底。
    if (localStorage.getItem(LEGACY_FIRST_RUN_KEY) === 'true') return 1;
    return 0;
  } catch {
    return 0;
  }
}

/** 开打时把局数 +1 并落盘；存储不可用时返回新值，本局内仍然生效。 */
export function recordRunStart(previous = readRunsPlayed()): number {
  const next = Math.max(0, Math.floor(previous)) + 1;
  try { localStorage.setItem(RUNS_PLAYED_KEY, String(next)); } catch { /* 隐私模式下本局内仍然生效 */ }
  return next;
}

/** 每把枪需要的累计通关波数；步枪没有门槛。 */
export const WEAPON_UNLOCK_WAVES: Record<WeaponId, number> = {
  rifle: 0, sniper: 5, revolver: 10, pistol: 20, p90: 50,
};

const store = () => (typeof localStorage === 'undefined' ? null : localStorage);

export function readClearedWaves(): number {
  try {
    const raw = Number(store()?.getItem(WAVES_CLEARED_KEY));
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    return 0;
  }
}

/** 累加本次通过的波数并落盘；存储不可用时返回累加后的值，本局内仍然生效。 */
export function addClearedWaves(count: number, cleared = readClearedWaves()): number {
  return setClearedWaves(cleared + Math.max(0, Math.floor(count)));
}

/** 直接写入累计波数（验收脚本与重置用）。 */
export function setClearedWaves(cleared: number): number {
  const next = Math.max(0, Math.floor(cleared));
  try { store()?.setItem(WAVES_CLEARED_KEY, String(next)); } catch { /* 隐私模式下本局内仍然生效 */ }
  return next;
}

export function weaponUnlocked(weapon: WeaponId, cleared: number): boolean {
  return cleared >= WEAPON_UNLOCK_WAVES[weapon];
}

/** 已解锁的枪保持列表顺序，锁着的排在后面：解锁进度一眼可见。 */
export function sortedWeaponIds(cleared: number): WeaponId[] {
  return [...WEAPON_IDS].filter(id => weaponUnlocked(id, cleared))
    .concat(WEAPON_IDS.filter(id => !weaponUnlocked(id, cleared)));
}

/** 锁定提示的文案：还差几波。 */
export function unlockHint(weapon: WeaponId, cleared: number) {
  const required = WEAPON_UNLOCK_WAVES[weapon];
  if (cleared >= required) return '';
  return `累计通过 ${required} 波解锁 · 还差 ${required - cleared} 波`;
}

/** 设置里的「重置进度」：解锁进度一起清掉。 */
export function clearWeaponProgress() {
  try { store()?.removeItem(WAVES_CLEARED_KEY); } catch { /* 同上 */ }
}
