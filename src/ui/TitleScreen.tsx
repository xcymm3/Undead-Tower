
/** 主菜单图标：统一 24 视框的线条图标，颜色跟随按钮文字。 */
function MenuIcon({ name }: { name: 'play' | 'talents' | 'achievements' | 'rank' | 'bestiary' | 'settings' }) {
  const common = {
    width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
  };
  switch (name) {
    case 'play':
      // 实心三角：主入口最醒目
      return <svg {...common} fill="currentColor" stroke="none"><path d="M8.5 5.2 19 12 8.5 18.8z" /></svg>;
    case 'talents':
      // 三级递增：成长/加点
      return <svg {...common}><path d="M4.5 19.5v-5.5h4v5.5zM10 19.5V10h4v9.5zM15.5 19.5V4.5h4v15z" /></svg>;
    case 'achievements':
      // 奖章星
      return <svg {...common}><path d="m12 3.8 2.6 5.3 5.9.8-4.3 4.1 1.1 5.8L12 17.1l-5.3 2.7 1.1-5.8L3.5 9.9l5.9-.8z" /></svg>;
    case 'rank':
      // 奖杯：全服排行
      return <svg {...common}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 5.5H5.5V7a3 3 0 0 0 3 3M16 5.5h2.5V7a3 3 0 0 1-3 3" /><path d="M12 13v4M9 20h6" /></svg>;
    case 'bestiary':
      // 摊开的书：图鉴
      return <svg {...common}><path d="M12 6.5C10.2 5 7.6 4.5 4 5v13c3.6-.5 6.2 0 8 1.5 1.8-1.5 4.4-2 8-1.5V5c-3.6-.5-6.2 0-8 1.5z" /><path d="M12 6.5v13" /></svg>;
    default:
      // 齿轮：设置
      return <svg {...common}><circle cx="12" cy="12" r="3.2" /><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" /></svg>;
  }
}

/**
 * 开始界面（主菜单）：夜色场景上方的标题 + 四个入口。
 *
 * 只负责摆位和交互，背景是游戏自己渲染的 3D 场景。
 * 顺序按「开始游戏 → 设置 → 图鉴 → 排行榜」写在 DOM 里（PC 的竖排顺序），
 * 手机端用 CSS `order` 改成参考稿的横排顺序。
 */
export function TitleScreen({ onStart, onBestiary, onLeaderboard, onSettings, onAchievements, onTalents }: {
  onStart: () => void;
  onBestiary: () => void;
  onLeaderboard: () => void;
  onAchievements?: () => void;
  onTalents?: () => void;
  onSettings: () => void;
}) {
  return <div className="title-screen">
    <header className="title-brand">
      <h1 id="game-title">深圳<span>：</span>最后守望者</h1>
      <i className="title-rule" aria-hidden="true" />
    </header>
    <nav className="title-actions" aria-label="主菜单">
      <button type="button" className="title-action is-primary" onClick={onStart}><MenuIcon name="play" /><span>开始游戏</span></button>
      <button type="button" className="title-action is-talents" onClick={onTalents}><MenuIcon name="talents" /><span>天赋</span></button>
      <button type="button" className="title-action is-achievements" onClick={onAchievements}><MenuIcon name="achievements" /><span>成就</span></button>
      <button type="button" className="title-action is-rank" onClick={onLeaderboard}><MenuIcon name="rank" /><span>排行榜</span></button>
      <button type="button" className="title-action is-bestiary" onClick={onBestiary}><MenuIcon name="bestiary" /><span>查看图鉴</span></button>
      <button type="button" className="title-action is-settings" onClick={onSettings}><MenuIcon name="settings" /><span>游戏设置</span></button>
    </nav>
  </div>;
}
