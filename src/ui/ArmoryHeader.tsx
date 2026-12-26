
/** 主菜单图标：统一 24 视框的线条图标，颜色跟随按钮文字。 */
function MenuIcon({ name }: { name: 'talents' | 'achievements' | 'rank' | 'bestiary' | 'settings' }) {
  const common = {
    width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
  };
  switch (name) {
    case 'talents':
      // 三级递增：成长/加点
      return <svg {...common}><path d="M4.5 19.5v-5.5h4v5.5zM10 19.5V10h4v9.5zM15.5 19.5V4.5h4v15z" /></svg>;
    case 'achievements':
      // 奖章星
      return <svg {...common}><path d="m12 3.8 2.6 5.3 5.9.8-4.3 4.1 1.1 5.8L12 17.1l-5.3 2.7 1.1-5.8L3.5 9.9l5.9-.8z" /></svg>;
    case 'rank':
      // 奖杯：本机排行
      return <svg {...common}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 5.5H5.5V7a3 3 0 0 0 3 3M16 5.5h2.5V7a3 3 0 0 1-3 3" /><path d="M12 13v4M9 20h6" /></svg>;
    case 'bestiary':
      // 摊开的书：图鉴
      return <svg {...common}><path d="M12 6.5C10.2 5 7.6 4.5 4 5v13c3.6-.5 6.2 0 8 1.5 1.8-1.5 4.4-2 8-1.5V5c-3.6-.5-6.2 0-8 1.5z" /><path d="M12 6.5v13" /></svg>;
    default:
      // 齿轮：设置
      return <svg {...common}><circle cx="12" cy="12" r="3.2" /><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" /></svg>;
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
    <h1>深圳<span>：</span>最后守望者</h1>
    <nav className="armory-nav" aria-label="主菜单">
      <button type="button" onClick={onTalents}><MenuIcon name="talents" />天赋</button>
      <button type="button" onClick={onAchievements}><MenuIcon name="achievements" />成就</button>
      <button type="button" onClick={onLeaderboard} aria-label="本机排行榜"><MenuIcon name="rank" />排行榜</button>
      <button type="button" onClick={onBestiary}><MenuIcon name="bestiary" />图鉴</button>
      <button type="button" onClick={onSettings}><MenuIcon name="settings" />设置</button>
    </nav>
  </header>;
}
