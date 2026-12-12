import type { UpgradeId } from '../game/upgrades';

// Original field-manual pictograms: every upgrade has a distinct silhouette.
const paths: Record<UpgradeId, string> = {
  damage: 'M19 7h10l3 9v28H16V16zM20 17h8M24 22l-5 9h6l-2 8 8-12h-6z',
  rate: 'M10 13h21v8H20v14h-7V21h-3zM24 25c11 0 12 13 1 15M37 10l7 7-7 7M37 29l7 7-7 7',
  magazine: 'M15 8h22v8l-5 28H11l4-28zM18 21h12M17 28h12M16 35h12',
  reload: 'M13 16a17 17 0 0 1 28 5M41 11v10H31M39 36a17 17 0 0 1-28-5M11 41V31h10M24 17h5v18h-5z',
  critical_chance: 'M9 9h34v34H9zM16 16h4v4h-4zM32 32h4v4h-4zM16 36l20-20M26 5v8M5 26h8M39 26h8M26 39v8',
  critical_damage: 'M29 5L15 24h10l-4 23 17-26H27zM9 9l7 7M43 9l-7 7M7 29h8M37 35l8 7',
  duration: 'M15 8h22M15 44h22M18 8v10l16 16v10M34 8v10L18 34v10M21 39h10M21 13h10',
  cooldown: 'M26 8a18 18 0 1 1-17 12M8 8v12h12M26 15v12l8 5M32 5h9',
  charge_shot: 'M14 20h18l4-8 6 4-4 8h6l-14 20h-9l4-14h-9zM38 34l6 6M8 40h6M8 12h6',
  burn_soul: 'M26 5c8 10 12 14 12 22a12 12 0 0 1-24 0c0-8 4-12 12-22zM22 30c0 4 2 7 4 7s4-3 4-7-4-7-4-7-4 3-4 7z',
  pure_shot: 'M26 8a18 18 0 1 1-18 18M26 8v10M26 8h10M8 26h8M14 20l4 6-4 6M32 20l4 6-4 6M26 34v8',
  hot_strike: 'M26 6c9 11 14 16 14 25a14 14 0 0 1-28 0c0-9 5-14 14-25zM20 34c0 4 2 7 6 7s6-3 6-7-6-9-6-9-6 5-6 9zM8 14l7 5M44 14l-7 5',
  sturdy: 'M26 7a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM12 46V28c0-6 6-9 14-9s14 3 14 9v18M18 24l-6-8M34 24l6-8',
  vigor_shot: 'M26 44V12M26 12l-9 12M26 12l9 12M12 40h28M8 20l4 4-4 4M44 20l-4 4 4 4',
  bloodlust: 'M26 5c8 12 12 16 12 24a12 12 0 0 1-24 0c0-8 4-12 12-24zM20 30c0 3 2 6 6 6s6-3 6-6',
  undying: 'M26 6c12 0 20 9 20 20s-8 20-20 20-20-9-20-20S14 6 26 6zM26 18v14M26 38h.1M8 26H2M50 26h-6',
  inhuman: 'M26 4l16 8v14c0 12-8 20-16 24-8-4-16-12-16-24V12zM18 22h16M26 14v16M22 30h8',
  burn_all: 'M26 4c9 11 14 16 14 25a14 14 0 0 1-28 0c0-9 5-14 14-25zM20 32c0 4 2 7 6 7s6-3 6-7-6-9-6-9-6 5-6 9zM6 12l6 5M46 12l-6 5M10 44l6-5M42 44l-6-5',
  rifle_rhythm: 'M8 20h28l9 6-9 6H8zM31 20v12M12 16h12M12 36h12M6 26h16',
  rifle_thunder: 'M9 22a17 17 0 0 1 34 0M7 30h38M20 30l-4 10h8l-3 9 11-15h-7l4-10z',
  rifle_double: 'M18 4L8 24h8l-3 14 12-18h-7l4-16zM40 10L32 26h7l-3 12 10-16h-6l4-12z',
  rifle_endless: 'M9 12h9v28H9zM34 12h9v28h-9zM29 7L19 27h9l-5 18 13-24H25z',
  rifle_slaughter: 'M9 12h9v28H9zM34 12h9v28h-9zM29 7L19 27h9l-5 18 13-24H25z',
  rifle_core: 'M8 20h28l9 6-9 6H8zM31 20v12M12 16h12M12 36h12M6 26h16',
  rifle_overcharge: 'M9 12h9v28H9zM34 12h9v28h-9zM29 7L19 27h9l-5 18 13-24H25z',
  p90_storm: 'M8 12h28v7H8zM12 23h28v7H12zM16 34h28v7H16zM37 10l8 5-8 5',
  p90_frostfield: 'M26 5v42M8 15l36 22M8 37l36-22M20 9l6 6 6-6M20 43l6-6 6 6M10 22l8-2-2-8M36 40l-2-8 8-2M10 30l8 2-2 8M36 12l-2 8 8 2',
  p90_deepfreeze: 'M26 5v42M8 15l36 22M8 37l36-22M20 9l6 6 6-6M20 43l6-6 6 6M10 22l8-2-2-8M36 40l-2-8 8-2M10 30l8 2-2 8M36 12l-2 8 8 2',
  p90_spread: 'M26 25m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M26 6v8M26 36v8M12 14l6 6M34 32l6 6M40 14l-6 6M18 32l-6 6M6 25h8M38 25h8',
  p90_chill: 'M26 6v40M10 16l32 20M10 36l32-20M20 10l6 6 6-6M20 42l6-6 6 6M12 19l8 2M40 33l-8-2M12 33l8-2M40 19l-8 2',
  p90_bolt: 'M8 12h28v7H8zM12 23h28v7H12zM16 34h28v7H16zM37 10l8 5-8 5',
  p90_wrath: 'M26 5v42M8 15l36 22M8 37l36-22M20 9l6 6 6-6M20 43l6-6 6 6M10 22l8-2-2-8M36 40l-2-8 8-2M10 30l8 2-2 8M36 12l-2 8 8 2',
  pistol_warlord: 'M26 4l4 10 10-4-4 10 10 4-10 4 4 10-10-4-4 10-4-10-10 4 4-10-10-4 10-4-4-10 10 4zM22 26h8v14h-8z',
  pistol_burn: 'M26 5c8 10 12 14 12 22a12 12 0 0 1-24 0c0-8 4-12 12-22zM22 30c0 4 2 7 4 7s4-3 4-7-4-7-4-7-4 3-4 7zM6 12l6 4M46 12l-6 4M6 40l6-4M46 40l-6-4',
  pistol_chain: 'M14 18a8 8 0 0 1 8-8h4M38 34a8 8 0 0 1-8 8h-4M12 26h28M20 14l-6 6 6 6M32 38l6-6-6-6M8 26l4-4M44 26l-4 4',
  pistol_barrage: 'M5 14h16v8h-6v17H8V22H5zM47 14H31v8h6v17h7V22h3zM23 26h6M26 22v8',
  pistol_momentum: 'M10 13h21v8H20v14h-7V21h-3zM24 25c11 0 12 13 1 15M37 10l7 7-7 7M37 29l7 7-7 7',
  pistol_armsrace: 'M10 25h14l4-10h14v9H31l-6 15H13zM35 5v9M30 9h10M12 29h6M18 43h6',
  pistol_luck: 'M15 8h22v8l-5 28H11l4-28zM18 21h12M17 28h12M16 35h12',
  revolver_reaper: 'M6 19v-9h9M37 10h9v9M46 33v9h-9M15 42H6v-9M28 14L18 28h9l-3 11 12-17h-9z',
  revolver_blackhole: 'M26 6a20 20 0 1 1-19 14M8 8v10h10M26 16a10 10 0 1 0 10 10M26 26h14M20 32c0 4 4 6 7 5',
  revolver_whitehole: 'M26 46a20 20 0 1 1 19-14M44 44V34H34M26 36a10 10 0 1 0-10-10M26 26H12M32 20c0-4-4-6-7-5',
  revolver_giant: 'M18 10a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM8 46V32c0-6 4-8 10-8s10 2 10 8v14M38 12a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM30 46V34c0-4 3-6 8-6s8 2 8 6v12M32 26l4 4M36 26l-4 4',
  revolver_lock: 'M6 19v-9h9M37 10h9v9M46 33v9h-9M15 42H6v-9M28 14L18 28h9l-3 11 12-17h-9z',
  revolver_draw: 'M26 7l16 9v20l-16 9-16-9V16zM21 15h10v7H21zM16 28h7v8h-7zM29 28h7v8h-7z',
  revolver_justice: 'M10 12h6v28h-6M23 12h6v28h-6M36 12h6v28h-6M5 26h42l-6-6M47 26l-6 6',
  sniper_retaliate: 'M7 23h27l11 3-11 3H7zM12 18h21v16H12zM17 12h11M22 8v10M6 38h29',
  sniper_laser: 'M6 26h40M12 20v12M20 16v20M28 18v16M36 22v8M44 24v4',
  sniper_nano: 'M10 10h32v32H10zM10 21h32M10 31h32M21 10v32M31 10v32M14 14l24 24M38 14L14 38',
  sniper_marksman: 'M26 8v8M26 36v8M8 26h8M36 26h8M26 26m-14 0a14 14 0 1 0 28 0a14 14 0 1 0-28 0M26 26m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M34 18l10-10',
  sniper_endless: 'M10 12h6v28h-6M23 12h6v28h-6M36 12h6v28h-6M5 26h42l-6-6M47 26l-6 6',
  sniper_barrel: 'M7 23h27l11 3-11 3H7zM12 18h21v16H12zM17 12h11M22 8v10M6 38h29',
  sniper_frenzy: 'M29 5L15 24h10l-4 23 17-26H27zM9 9l7 7M43 9l-7 7M7 29h8M37 35l8 7',
};

/**
 * 升级项图标：与技能图标同源的圆形发光徽记——金色细边、宝石底、中心线描图。
 * 颜色继承调用方的 currentColor（三选一卡片里就是品质色）。
 */
export function UpgradeIcon({ id, size = 48 }: { id: UpgradeId; size?: number }) {
  return <span className="upgrade-badge" style={{ width: size, height: size }} aria-hidden="true">
    <span className="upgrade-badge-aura" />
    <svg className="upgrade-icon" data-upgrade-icon={id} width={Math.round(size * 0.56)} height={Math.round(size * 0.56)}
      viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter"><path d={paths[id]} /></svg>
  </span>;
}
