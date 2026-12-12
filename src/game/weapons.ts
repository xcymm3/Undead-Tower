import data from '../../configs/weapons.json';

export const WEAPON_IDS = ['rifle', 'sniper', 'revolver', 'pistol', 'p90'] as const;
export type WeaponId = typeof WEAPON_IDS[number];
export interface WeaponDefinition {
  headMultiplier?: number;
  id: WeaponId; label: string; short: string; model: string; capacity: number; interval: number;
  reloadDuration: number; automatic: boolean; damage: number;
  length: number; rotationY: number; fireDuration: number; recoil: number;
}

type WeaponStats = Omit<WeaponDefinition, 'id'>;
const table = data.list as unknown as Record<WeaponId, WeaponStats>;

/**
 * 五把枪的基础属性都在 configs/weapons.json 的 list 下。
 * 数组顺序由 WEAPON_IDS 决定：既决定开局时的摆放顺序，也决定 HUD 的 1–5 号键。
 * 解锁门槛从低到高排，锁着的枪永远排在已解锁的后面一部分，玩家一眼能看出进度。
 */
export const WEAPONS: readonly WeaponDefinition[] = WEAPON_IDS.map(id => ({ id, ...table[id] }));
/** 开局默认选中与优先加载的枪械：步枪。 */
export const DEFAULT_WEAPON: WeaponId = 'rifle';
export const SWITCH_DURATION = data.switchDuration;
