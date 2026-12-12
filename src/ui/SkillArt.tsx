import type { WeaponId } from '../game/weapons';

/**
 * 五个技能的专属战术图：各自独立的构图，不再复用升级项图标。
 * 统一 64×64 视框、细线描边 + 单色实心重点，随主题色发光。
 */
export function SkillArt({ weapon, size = 48 }: { weapon: WeaponId; size?: number }) {
  return <svg className={`skill-art skill-art-${weapon}`} width={size} height={size} viewBox="0 0 64 64" fill="none"
    stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
    {weapon === 'rifle' && <>
      <circle cx="32" cy="32" r="23" opacity=".28" />
      <path d="M32 6v8M32 50v8M6 32h8M50 32h8" opacity=".7" />
      <rect x="12" y="24" width="4" height="16" opacity=".8" />
      <rect x="48" y="24" width="4" height="16" opacity=".8" />
      <path d="M35 12 22 34h9l-4 18 15-24h-9z" fill="currentColor" stroke="none" opacity=".92" />
      <path d="M14 20l4 4M50 20l-4 4" opacity=".45" />
    </>}
    {weapon === 'p90' && <>
      <path d="M32 5v54M10 18l44 28M10 46l44-28" opacity=".85" />
      <path d="M32 5l6 7M32 5l-6 7M32 59l6-7M32 59l-6-7M10 18l9 1M10 46l9-1M54 18l-9 1M54 46l-9-1" opacity=".55" />
      <circle cx="32" cy="32" r="8" fill="currentColor" stroke="none" opacity=".8" />
      <circle cx="32" cy="32" r="13" opacity=".4" />
      <path d="M20 10l4 5M44 10l-4 5" opacity=".35" />
    </>}
    {weapon === 'pistol' && <>
      <path d="M5 22h15l4-6h11v6H22l-4 15H10z" />
      <path d="M59 22H44l-4-6H29v6h13l4 15h8z" />
      <path d="M15 22v6M49 22v6" opacity=".5" />
      <circle cx="22" cy="45" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="42" cy="45" r="2.2" fill="currentColor" stroke="none" />
      <path d="M25 38l7 8M39 38l-7 8" opacity=".65" />
      <path d="M32 8v10" opacity=".5" />
    </>}
    {weapon === 'revolver' && <>
      <circle cx="32" cy="32" r="21" opacity=".8" />
      <circle cx="32" cy="32" r="9" opacity=".55" />
      <path d="M32 5v11M32 48v11M5 32h11M48 32h11" />
      <path d="M23 32c4-7 14-7 18 0-4 7-14 7-18 0z" fill="currentColor" stroke="none" opacity=".85" />
      <circle cx="32" cy="32" r="3" fill="#0b1211" stroke="none" />
      <path d="M14 14l5 5M50 14l-5 5" opacity=".4" />
    </>}
    {weapon === 'sniper' && <>
      <path d="M6 32h38" strokeWidth="3" />
      <path d="M44 24l12 8-12 8z" fill="currentColor" stroke="none" opacity=".9" />
      <rect x="14" y="19" width="3" height="26" opacity=".8" />
      <rect x="25" y="19" width="3" height="26" opacity=".8" />
      <rect x="36" y="19" width="3" height="26" opacity=".8" />
      <path d="M6 14h7M6 50h7M54 14h-7M54 50h-7" opacity=".4" />
      <path d="M6 32l6-4M6 32l6 4" opacity=".6" />
    </>}
  </svg>;
}
