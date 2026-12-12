import type { AchievementId } from '../game/achievements';

/**
 * 成就图标：每条一枚手绘线条 SVG，统一 24×24 视框、跟随 currentColor。
 * 未解锁的成就在列表里不画图标，所以这里只负责已解锁的展示。
 */
export function AchievementIcon({ id, size = 40 }: { id: AchievementId; size?: number }) {
  const common = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (id) {
    // 深圳英雄：天际线与塔尖，底下一条地平线。
    case 'shenzhen-hero':
      return <svg {...common}>
        <path d="M2.5 19h19" />
        <path d="M4.5 19v-6.5h3V19" />
        <path d="M9.5 19V8.5l2.5-3 2.5 3V19" />
        <path d="M16.5 19v-5h3v5" />
        <path d="M12 5.5V3" />
      </svg>;
    // 成就神话：多面宝石 + 光芒。
    case 'mythic':
      return <svg {...common}>
        <path d="M12 3.5 18 9l-6 11-6-11z" />
        <path d="M6.2 9h11.6" />
        <path d="M12 3.5V20" opacity=".55" />
        <path d="M3 6.5 1.6 5M21 6.5 22.4 5" />
      </svg>;
    // 闪电之王：一道劈下来的闪电。
    case 'lightning-king':
      return <svg {...common}>
        <path d="M13.5 2.5 7.5 13h3.6l-1.1 8.5 6.6-11H12.9z" />
      </svg>;
    // 激情四射：一束激光与命中点。
    case 'laser-lover':
      return <svg {...common}>
        <path d="M2.5 12h13" />
        <path d="M15.5 12 8 7.5M15.5 12 8 16.5" opacity=".5" />
        <circle cx="18.5" cy="12" r="3" />
        <circle cx="18.5" cy="12" r="1" />
      </svg>;
    // 死神本人：镰刀。
    case 'reaper-self':
      return <svg {...common}>
        <path d="M4 20 17 5" />
        <path d="M17 5c-2.6 3.4-6.6 4.6-10 4.2 2.4 3.2 6.4 4 9.4 2.6" />
        <path d="M4 20l3.2-.8" />
      </svg>;
    // 爆炸之王：爆裂星。
    case 'blast-king':
      return <svg {...common}>
        <path d="M12 2.5 14 9l6-2.5-4 6 4 6-6-2.5-2 6.5-2-6.5-6 2.5 4-6-4-6L10 9z" />
      </svg>;
    // 冰封王座：雪花。
    case 'ice-throne':
      return <svg {...common}>
        <path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8" />
        <path d="M12 6.5 9.6 4.6M12 6.5l2.4-1.9M12 17.5l-2.4 1.9M12 17.5l2.4 1.9" />
      </svg>;
    // 你好，再见：沙漏。
    case 'hello-goodbye':
      return <svg {...common}>
        <path d="M6.5 3h11M6.5 21h11" />
        <path d="M8 3v3.2L12 12l4-5.8V3" />
        <path d="M8 21v-3.2L12 12l4 5.8V21" />
      </svg>;
    // 小试牛刀：单环准星。
    case 'kills-100':
      return <svg {...common}>
        <circle cx="12" cy="12" r="6.2" />
        <path d="M12 2.6v3.2M12 18.2v3.2M2.6 12h3.2M18.2 12h3.2" />
        <circle cx="12" cy="12" r="1.4" />
      </svg>;
    // 大展身手：双环准星。
    case 'kills-1000':
      return <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="4" />
        <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" />
      </svg>;
    // 无人可挡：骷髅。
    case 'kills-5000':
      return <svg {...common}>
        <path d="M5 11a7 7 0 1 1 14 0v3.2a2 2 0 0 1-1.2 1.8l-1.3.5V20h-9v-3.5l-1.3-.5A2 2 0 0 1 5 14.2z" />
        <circle cx="9.2" cy="11" r="1.5" />
        <circle cx="14.8" cy="11" r="1.5" />
        <path d="M10.6 16.6h2.8" />
      </svg>;
    // 榜上有名：三级领奖台 + 星。
    case 'leaderboard':
      return <svg {...common}>
        <path d="M2.5 20h19" />
        <path d="M8.5 20v-6h4v6" />
        <path d="M3.5 20v-3.5h5V20" />
        <path d="M12.5 20v-9h5v9" />
        <path d="m15 4.2.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2L12 6.4l2-.3z" />
      </svg>;
    // 武器大师：两把交叉的枪管/剑。
    case 'weapon-master':
      return <svg {...common}>
        <path d="M3.5 20.5 20.5 3.5" />
        <path d="M14.5 3.5h6v6" />
        <path d="M20.5 20.5 3.5 3.5" />
        <path d="M9.5 3.5h-6v6" />
        <circle cx="12" cy="12" r="1.6" />
      </svg>;
    // 硬核玩家：裂开的护盾。
    case 'hardcore':
      return <svg {...common}>
        <path d="M12 2.8 20 5.6v6c0 4.4-3.3 7.7-8 9.6-4.7-1.9-8-5.2-8-9.6v-6z" />
        <path d="M12 3.2v17.4" opacity=".5" />
        <path d="m9 8.6 3.4 2.4L9.6 14l2.8 3.2" />
      </svg>;
    // 纯净瞄准：眼睛 + 准星，不带技能光。
    default:
      return <svg {...common}>
        <path d="M1.8 12S5.6 5.8 12 5.8 22.2 12 22.2 12 18.4 18.2 12 18.2 1.8 12 1.8 12z" />
        <circle cx="12" cy="12" r="3" />
        <path d="M12 8.8v-2M12 17.2v-2" opacity=".6" />
      </svg>;
  }
}
