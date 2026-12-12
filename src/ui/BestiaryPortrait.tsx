import type { BestiaryKind } from '../game/config';

/** 方块僵尸头像：用矢量绘制，避免为每种敌人额外加载贴图。 */
const LOOK: Record<BestiaryKind, { skin: string; shirt: string; accent: string }> = {
  normal: { skin: '#6f8f5a', shirt: '#3a4a63', accent: '#415c3c' },
  cone: { skin: '#6f8f5a', shirt: '#3a4a63', accent: '#d9863c' },
  bucket: { skin: '#6f8f5a', shirt: '#3a4a63', accent: '#96a0a6' },
  football: { skin: '#6f8f5a', shirt: '#6d2f33', accent: '#c8b48c' },
  giant: { skin: '#5d7a4c', shirt: '#2f3f52', accent: '#8a6f4a' },
  wizard: { skin: '#6f8f5a', shirt: '#453a63', accent: '#9b6fd0' },
  charger: { skin: '#7a8f52', shirt: '#4a3a2f', accent: '#d14b3a' },
  howler: { skin: '#5f8f74', shirt: '#2f4a4a', accent: '#5fc7c0' },
  sniper: { skin: '#6a7f5c', shirt: '#2b3530', accent: '#8fd0a8' },
  berserker: { skin: '#8f5a4a', shirt: '#3a2a2a', accent: '#e0573a' },
  dancer: { skin: '#6f8f5a', shirt: '#7b3fd4', accent: '#0b0b0d' },
};

function Decoration({ kind, accent, skin }: { kind: BestiaryKind; accent: string; skin: string }) {
  if (kind === 'cone') return <polygon points="32,2 18,22 46,22" fill={accent} stroke="#2b1a10" strokeWidth="1.5" />;
  if (kind === 'bucket') return <><rect x="13" y="6" width="38" height="16" rx="2" fill={accent} stroke="#3b4246" strokeWidth="1.5" /><rect x="13" y="14" width="38" height="3" fill="#5c666b" /></>;
  if (kind === 'football') return <><path d="M10 24a22 14 0 0 1 44 0" fill={accent} stroke="#3a2a18" strokeWidth="1.5" /><rect x="12" y="22" width="40" height="4" fill="#8a7a56" /><path d="M30 26h8v8h-8z" fill="#6d5a3a" /></>;
  if (kind === 'wizard') return <><polygon points="32,-2 16,20 48,20" fill={accent} stroke="#2c1f45" strokeWidth="1.5" /><rect x="14" y="20" width="36" height="5" fill="#3a2d5c" /></>;
  if (kind === 'giant') return <><rect x="2" y="34" width="12" height="22" rx="3" fill="#5a6470" stroke="#2b3138" strokeWidth="1.5" /><rect x="50" y="34" width="12" height="22" rx="3" fill="#5a6470" stroke="#2b3138" strokeWidth="1.5" /></>;
  if (kind === 'charger') return <><path d="M8 12 20 18" stroke={accent} strokeWidth="3" /><path d="M56 12 44 18" stroke={accent} strokeWidth="3" /></>;
  if (kind === 'howler') return <><polygon points="52,30 64,20 64,44" fill={accent} stroke="#1f3a3a" strokeWidth="1.5" /><circle cx="52" cy="32" r="4" fill="#1f3a3a" /></>;
  if (kind === 'berserker') return <><path d="M14 10 24 16M50 10 40 16" stroke={accent} strokeWidth="3" /><rect x="10" y="40" width="44" height="4" fill={accent} opacity=".7" /></>;
  // 舞王僵尸：黑头发 + 墨镜，眼镜片压在头像原有的眼睛上。
  if (kind === 'dancer') return <>
    <rect x="7" y="3" width="50" height="10" rx="3" fill={accent} />
    <rect x="13" y="20" width="38" height="9" rx="2" fill="#0b0b0d" />
    <rect x="16" y="21" width="12" height="3" fill="#5a5a68" opacity=".85" />
  </>;
  return <rect x="10" y="44" width="44" height="6" fill={skin} opacity=".35" />;
}

export function BestiaryPortrait({ kind, size = 72 }: { kind: BestiaryKind; size?: number }) {
  const look = LOOK[kind];
  return <svg className="bestiary-portrait" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={kind}>
    <rect x="10" y="10" width="44" height="42" rx="5" fill={look.skin} stroke="#22301f" strokeWidth="1.5" />
    <rect x="18" y="24" width="9" height="8" fill="#1b2320" />
    <rect x="37" y="24" width="9" height="8" fill="#1b2320" />
    <path d="M24 40h16l-4 6h-8z" fill="#3a2a2a" />
    <rect x="12" y="50" width="40" height="12" rx="3" fill={look.shirt} />
    <rect x="26" y="50" width="12" height="12" fill={look.accent} opacity=".8" />
    <Decoration kind={kind} accent={look.accent} skin={look.skin} />
  </svg>;
}
