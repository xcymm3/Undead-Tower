import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * 成就提示条的排版与时长没有 DOM 可测环境，这里直接对源文件断言几条不能松动的约定：
 * 顶部居中、主菜单时让开标题、到点才移除、最多同时露三条。
 */
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
/** 取某条 CSS 规则的完整正文（从选择器到它的右花括号）。 */
const ruleOf = (css: string, selector: string) => {
  const start = css.indexOf(selector);
  return start < 0 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('成就提示条', () => {
  const app = read('src/App.tsx');
  const css = read('src/ui/hud.css');
  const toasts = read('src/ui/Achievements.tsx');

  it('提示条在界面顶部正中', () => {
    const rule = ruleOf(css, '.game-shell .achievement-toasts {');
    expect(rule).toContain('left: 50%');
    expect(rule).toContain('translateX(-50%)');
    expect(rule).not.toContain('right:');
  });

  it('主菜单时下移，避开压在顶部正中的大标题', () => {
    // 标题占着顶部正中，提示条要有一档独立的 top 把位置让出来。
    expect(css).toContain('.game-shell .achievement-toasts.under-title');
    expect(app).toContain("underTitle={screen === 'title'}");
  });

  it('字号足够大，PC 上能一眼看清', () => {
    const name = ruleOf(css, '.game-shell .achievement-toast-text b {');
    const size = Number(/font: 600 ([\d.]+)rem/.exec(name)?.[1] ?? 0);
    expect(size).toBeGreaterThanOrEqual(1.2);
    expect(toasts).toContain('size={36}');
  });

  it('提示条 5 秒后自动移除，移除只按自己的 key', () => {
    const timer = app.slice(app.indexOf('const startToastTimer'), app.indexOf('const grantAchievement'));
    expect(timer).toContain('}, 5000)');
    expect(timer).toContain('items.filter(item => item.key !== key)');
  });

  it('没有别的地方会把提示条提前清掉', () => {
    // 只有「加入一条」和「到点移除一条」两种写入；多出第三处就意味着有提前清空的路径。
    const writes = app.match(/setAchievementToasts\(/g) ?? [];
    expect(writes).toHaveLength(2);
  });

  it('最多同时露出三条，且露的是最新的三条', () => {
    expect(toasts).toContain('items.slice(-3)');
  });

  it('通关字幕期间不弹：容器在字幕期间收成空列表', () => {
    expect(app).toContain('items={state.victoryCaption ? [] : achievementToasts}');
  });
});

describe('成就解锁音', () => {
  const app = read('src/App.tsx');
  const game = read('src/game/Game.ts');
  const audio = read('src/game/audio.ts');
  const assets = read('configs/assets.json');

  it('只有真的新解锁才响：播放排在解锁成功之后', () => {
    const grant = app.slice(app.indexOf('const grantAchievement'), app.indexOf('}, [startToastTimer])'));
    const unlockAt = grant.indexOf('unlockAchievement(id)) return');
    const playAt = grant.indexOf('playAchievementSound');
    // 重复解锁在上面就被挡住了，所以播放位置必须晚于那道判断。
    expect(unlockAt).toBeGreaterThanOrEqual(0);
    expect(playAt).toBeGreaterThan(unlockAt);
  });

  it('预留本地音效槽，缺少素材时使用合成声', () => {
    expect(assets).toContain('"sfx_achievement"');
    expect(audio).toContain("assetUrl('sfx_achievement')");
    // 素材没解码完才允许合成兜底。
    expect(audio).toContain('if (this.achievementBuffer)');
  });

  it('技能就绪不再占用成就音，避免高频准备音把解锁那一刻淹掉', () => {
    const ready = audio.slice(audio.indexOf('skillReady() {'), audio.indexOf('achievement() {'));
    expect(ready).not.toContain('achievementBuffer');
  });

  it('连解锁一串时逐条升调，堆在一起也听得出是又一条', () => {
    expect(audio).toContain('achievementChain');
    expect(audio).toContain('source.playbackRate.value = rate');
  });

  it('界面通过 Game 转发播放，不直接碰音频对象', () => {
    expect(game).toContain('playAchievementSound()');
    expect(game).toContain('this.audio.achievement()');
  });
});

describe('成就列表的行与图标', () => {
  const css = read('src/ui/hud.css');
  const list = read('src/ui/Achievements.tsx');

  it('行高固定，已解锁与未解锁一样高', () => {
    const at = css.indexOf('.game-shell .achievement-item {');
    expect(at).toBeGreaterThan(0);
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).toContain('height: 62px');
    expect(rule).toContain('grid-template-columns: 40px');
    // 旧版把未解锁改成两列（没有图标列），现在未解锁也要有图标。
    expect(css).not.toContain('.game-shell .achievement-item.is-locked { grid-template-columns: minmax(0, 1fr) auto; }');
  });

  it('图标按每条成就的强调色上色，未解锁只压暗不隐藏', () => {
    expect(css).toContain('var(--achievement-accent');
    expect(list).toContain("'--achievement-accent': item.accent");
    expect(list).not.toContain('{done && <span className="achievement-icon"');
    // 未解锁：图标降透明度，但仍然渲染。
    expect(css).toContain('.game-shell .achievement-item.is-locked .achievement-icon { opacity: .55; }');
  });

  it('稀有成就统一排在列表最后', () => {
    // 稳定排序：普通组在前、稀有组在后，各组内部保持定义顺序。
    expect(list).toContain("Number(a.rarity === 'rare') - Number(b.rarity === 'rare')");
    expect(list).toContain('ordered.map');
  });

  it('已解锁右侧是勾，未解锁显示进度分数', () => {
    expect(list).toContain('CheckMark');
    expect(list).toContain('done ? <><CheckMark />');
    // 未解锁不再写「未解锁」，改成「当前 / 目标」，让玩家看到还差多少。
    expect(list).toContain('{current}/{goal}');
    expect(list).toContain('achievementProgress');
    expect(list).not.toContain("'未解锁'");
  });
});
