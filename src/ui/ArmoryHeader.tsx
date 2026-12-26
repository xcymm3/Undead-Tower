/** 装甲徽章与湾区的塔尖共用轮廓，在小屏上也保留可辨认的闪电。 */
function BayEmblem() {
  return <svg className="bay-emblem" viewBox="0 0 90 80" aria-hidden="true" stroke="#181c40" strokeWidth="3.5" strokeLinejoin="round">
    <path fill="#dae9ff" d="m27 17-24-4 8 15 15 4-14 1 9 11 17 1m29-27 20-5-8 15-15 4 14 1-9 11-17 1"/>
    <path fill="#ff9027" d="m45 4 28 12-3 28Q64 61 45 74 26 61 20 44l-3-28z"/>
    <path fill="#2c498f" d="m45 12 20 9-2 21q-3 10-18 23-15-13-18-23l-2-21z"/>
    <path fill="#25edff" stroke="none" d="m29 23 16-7 15 7-14-3-16 14z"/>
    <path d="M55 4 27 43h15l-6 23 28-38H49z" fill="#ffe250"/>
    <path fill="white" stroke="none" d="m35 39 16-24-6 15-4-1z"/>
  </svg>;
}

function MenuIcon({ name }: { name: 'talents' | 'achievements' | 'rank' | 'bestiary' | 'settings' }) {
  const common = {
    width: 32, height: 32, viewBox: '0 0 32 32', stroke: '#181c40', strokeWidth: 2.1,
    strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
  };
  switch (name) {
    case 'talents':
      return <svg {...common} fill="#31e6ff">
        <path d="m16 2 12 12-6 1v7l-6-4-6 4v-7l-6-1z"/>
        <path fill="#5798ff" d="m6 24 10-6 10 6v6l-10-6-10 6z"/>
        <path stroke="white" d="m12 11 4-4 3 3"/>
      </svg>;
    case 'achievements':
      return <svg {...common} fill="#ff686e">
        <path d="m9 15-4 14 6-2 3 3 3-12m5-3 5 14-6-2-3 3-3-12"/>
        <circle cx="16" cy="13" r="11" fill="#ffcb45"/>
        <path fill="#fffbd8" strokeWidth="1.5" d="m16 5 2.5 5 5.5.8-4 4 .9 5.4-4.9-2.6-5 2.6.9-5.4-4-4 5.6-.8z"/>
      </svg>;
    case 'rank':
      return <svg {...common} fill="#ffd94d">
        <path d="M8 7H2q0 11 10 11m12-11h6q0 11-10 11" fill="none" strokeWidth="3"/>
        <path d="M8 27h16v3H8zm6-9h4l2 8h-8z" fill="#ff962c"/>
        <path d="M6 4h20l-2 10c-1 9-15 9-16 0z"/>
        <path stroke="white" strokeWidth="3" d="m11 8 1 5"/>
      </svg>;
    case 'bestiary':
      return <svg {...common} fill="#a88aff">
        <path d="M3 6q6-3 13 1 7-4 13-1v20q-6-2-13 2-7-4-13-2z"/>
        <path d="M16 8v19M7 11l5 1m-5 4 5 1" fill="none"/>
        <path fill="#fff" d="m23 10 1.5 4L28 16l-3.5 2L23 22l-1.5-4-3.5-2 3.5-2z" strokeWidth="1.3"/>
      </svg>;
    case 'settings':
      return <svg {...common} fill="#99bcf3">
        <path d="M13 2h6l1 4 3 1 4-1 3 5-3 3v4l3 3-3 5-4-1-3 1-1 4h-6l-1-4-3-1-4 1-3-5 3-3v-4l-3-3 3-5 4 1 3-1z"/>
        <circle fill="white" cx="16" cy="16" r="6"/>
      </svg>;
  }
}

export function ArmoryHeader({ onBestiary, onLeaderboard, onSettings, onAchievements, onTalents }: {
  onBestiary: () => void;
  onLeaderboard: () => void;
  onAchievements: () => void;
  onTalents: () => void;
  onSettings: () => void;
}) {
  return <header className="armory-top">
    <h1 aria-label="深圳：最后守望者"><BayEmblem /><span>深圳</span><b>最后守望者</b></h1>
    <nav className="armory-nav" aria-label="主菜单">
      <button type="button" onClick={onTalents}><MenuIcon name="talents" />天赋</button>
      <button type="button" onClick={onAchievements}><MenuIcon name="achievements" />成就</button>
      <button type="button" onClick={onLeaderboard} aria-label="本机排行榜"><MenuIcon name="rank" />排行榜</button>
      <button type="button" onClick={onBestiary}><MenuIcon name="bestiary" />图鉴</button>
      <button type="button" onClick={onSettings}><MenuIcon name="settings" />设置</button>
    </nav>
  </header>;
}
