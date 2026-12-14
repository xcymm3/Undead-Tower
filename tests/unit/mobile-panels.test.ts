import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * 手机端四处面板适配的约定。这几条都是「截图里看得见、但很容易被后续样式覆盖」的性质，
 * 所以钉在源文件上，改坏了会直接失败。
 */
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('手机面板适配', () => {
  const mobile = read('src/ui/mobile-tune.css');
  const armory = read('src/ui/armory.css');
  const panels = read('src/ui/SessionPanels.tsx');
  const app = read('src/App.tsx');

  it('选枪列表统一按未解锁那种两行高度', () => {
    // 已解锁项只有一行、锁着的项两行，不统一就会一高一矮。
    expect(armory).toContain('--armory-row: 3.15rem');
    expect(armory).toContain('height: var(--armory-row)');
    expect(armory).toContain('min-height: var(--armory-row)');
    expect(mobile).toContain('--armory-row: 44px');
    expect(mobile).toContain('height: var(--armory-row)');
  });

  it('只剩普通与硬核两个模式，描述只写辅助瞄准', () => {
    expect(panels).not.toContain('<AimAssistPicker');
    const start = panels.indexOf('role="radiogroup"');
    const modes = panels.slice(start, panels.indexOf('</section>', start));
    expect(modes).toContain('普通模式');
    expect(modes).toContain('硬核模式');
    // 部署界面不再提供无尽入口（无尽只留在通关结算里）。
    expect(modes).not.toContain('无尽模式');
    // 两个模式都写明 20 波，再补一句辅助瞄准的差别。
    expect(modes).toContain('20 波 · 启用辅助瞄准');
    expect(modes).toContain('20 波 · 禁用辅助瞄准');
  });

  it('硬核模式不再有解锁门槛，任何时候都能直接选', () => {
    const at = panels.indexOf("mode === 'hardcore'");
    expect(at).toBeGreaterThan(0);
    const button = panels.slice(at, panels.indexOf('</section>', at));
    // 按钮上不能再有 disabled / aria-disabled，也不能再写解锁条件。
    expect(button).not.toContain('disabled={!clearedOnce}');
    expect(button).not.toContain('aria-disabled');
    expect(button).not.toContain('后解锁');
    expect(button).toContain('20 波 · 禁用辅助瞄准');
    // 界面也不再有「未通关就把硬核退回普通」的强制回退。
    expect(app).not.toContain("deployMode === 'hardcore'");
    expect(app).not.toContain('clearedOnce=');
  });

  it('硬核模式真的关掉辅助瞄准，普通打开', () => {
    const helper = app.slice(app.indexOf('const applyDeployMode'), app.indexOf('const startFromTitle'));
    expect(helper).toContain("mode !== 'hardcore'");
    expect(helper).toContain('setAimAssist(assist)');
    // 必须推给 Game：结算读的是 Game 的 assist.enabled，只改界面会让「硬核玩家」成就判错。
    expect(helper).toContain('game.current?.setAimAssist(assist)');
    // 两个模式都是普通 20 波，开局固定传 classic。
    expect(helper).toContain("setRunMode('classic')");
    expect(app).toContain("begin(selectedWeapon, 'classic')");
  });

  it('结算页在返回主菜单上方提供天赋入口', async () => {
    const fs = await import('node:fs');
    const source = fs.readFileSync('src/ui/SessionPanels.tsx', 'utf8');
    const talents = source.indexOf('result-talents-button');
    const menu = source.indexOf('返回主菜单');
    expect(talents, '结算页缺少天赋按钮').toBeGreaterThan(0);
    expect(menu, '结算页缺少返回主菜单按钮').toBeGreaterThan(0);
    // 天赋按钮必须排在返回主菜单之前，渲染出来才是「上面」。
    expect(talents).toBeLessThan(menu);
    expect(source).toContain('onTalents');
  });

  it('雷霆领域技能期 HUD 不再显示无限子弹', async () => {
    const fs = await import('node:fs');
    const app = fs.readFileSync('src/App.tsx', 'utf8');
    // HUD 必须读快照里的真实标志，而不是「步枪技能 active」——雷霆领域会覆盖无限弹。
    expect(app).toContain('state.rogue?.skill.infiniteAmmo === true');
    expect(app).not.toContain("state.rogue?.skill.active && weapon.id === 'rifle'");
    const game = fs.readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain("infiniteAmmo: this.skill.active && this.selectedWeapon === 'rifle' && this.levels.rifle_thunder <= 0");
  });

  it('P90 枪声不再随狂风骤雨连击升调', async () => {
    const fs = await import('node:fs');
    const game = fs.readFileSync('src/game/Game.ts', 'utf8');
    expect(game).not.toContain('stormPitch(levels.p90_storm');
    expect(game).toContain('this.audio.shot(this.firearm.definition.id);');
  });

  it('手机结束页固定满高，只有排行榜容器可滚', async () => {
    const fs = await import('node:fs');
    const css = fs.readFileSync('src/ui/mobile-tune.css', 'utf8');
    const screenAt = css.indexOf('[data-platform="mobile"] .result-screen {');
    expect(screenAt, '没有找到手机结算页根样式').toBeGreaterThan(0);
    const screenBlock = css.slice(screenAt, css.indexOf('}', screenAt));
    expect(screenBlock).toContain('height: 100%');
    expect(screenBlock).toContain('overflow: hidden');

    const boardAt = css.indexOf('[data-platform="mobile"] .result-board-scroll {');
    expect(boardAt, '没有找到排行榜独立滚动容器').toBeGreaterThan(0);
    const boardBlock = css.slice(boardAt, css.indexOf('}', boardAt));
    expect(boardBlock).toContain('overflow-y: auto');
    expect(boardBlock).toContain('flex: 1 1 auto');
    // 排行榜自己的滚动层不再套第二层滚动，滚动只发生在外层父容器。
    expect(css).toContain('height: auto; max-height: none; overflow: visible;');
  });

  it('三选一不出现滚动条', () => {
    // 面板本身不滚：卡片区自己纵向滚，底部按钮固定在面板最后一行，
    // 这样末卡可以滑到按钮上方，不会被按钮压住。
    const at = mobile.indexOf('[data-platform="mobile"] .upgrade-scroll {\n  display: grid;');
    expect(at, '没找到三选一的面板区规则').toBeGreaterThan(0);
    const block = mobile.slice(at, at + 320);
    expect(block).toContain('overflow: hidden;');
    const cardsAt = mobile.indexOf('[data-platform="mobile"] .upgrade-cards {');
    expect(cardsAt, '没找到三选一的卡片滚动区').toBeGreaterThan(0);
    expect(mobile.slice(cardsAt, cardsAt + 400)).toContain('overflow-y: auto');
    expect(mobile).toContain('.upgrade-cards::-webkit-scrollbar { width: 0; height: 0; }');
    expect(mobile).toContain('scrollbar-width: none; -ms-overflow-style: none;');
  });

  it('成就弹窗在手机上能上下滑，且不显示滚动条', () => {
    const at = mobile.indexOf('.achievements-dialog[open]');
    expect(at, '成就弹窗缺少定高布局').toBeGreaterThan(0);
    const block = mobile.slice(at, at + 1400);
    // 弹窗用 inset 撑满（不写 width/margin，避开 UA 的 max-width + margin auto），自己定高且不滚。
    expect(block).toContain('position: fixed; inset: 0; margin: 0;');
    expect(block).toContain('overflow: hidden;');
    // 高度用绝对定位的 top/bottom 定死，不依赖 flex / 百分比 / svh 单位。
    expect(block).toContain('position: absolute; left: var(--edge-left); right: var(--edge-right);');
    expect(block).toContain('top: 54px; bottom: 4px;');
    // 刻意不声明 touch-action：真机上 dialog 内的 pan-y 会让列表滚不动。
    expect(block).not.toContain('touch-action: pan-y');

    expect(block).toContain('overflow-y: auto');
    expect(block).toContain('scrollbar-width: none');
    expect(block).toContain('.achievement-list::-webkit-scrollbar { width: 0; height: 0; }');
  });
});

describe('PC 弹窗尺寸与滚动条样式', () => {
  const hud = read('src/ui/hud.css');

  it('成就弹窗与本机排行榜同宽', () => {
    const at = hud.indexOf('.game-shell .achievements-dialog[open] {');
    expect(at).toBeGreaterThan(0);
    const rule = hud.slice(at, hud.indexOf('}', at));
    expect(rule).toContain('width: min(880px, calc(100% - 32px))');
    expect(rule).toContain('max-height: calc(100svh - 32px)');
    // 宽弹窗里列表排多列，不再是单列窄缝。
    expect(hud).toContain('repeat(auto-fill, minmax(340px, 1fr))');
  });

  it('滚动条换成游戏样式，不用浏览器原生外观', () => {
    expect(hud).toContain('scrollbar-color: #d8b271 rgba(216, 178, 113, .14)');
    expect(hud).toContain('.game-shell .achievement-list::-webkit-scrollbar,');
    expect(hud).toContain('.game-shell .leaderboard-scroll::-webkit-scrollbar-thumb,');
    // 滑块是金色渐变，轨道是深色。
    const thumb = hud.slice(hud.indexOf('.game-shell .bestiary-grid::-webkit-scrollbar-thumb {'));
    // 与升级图鉴同一套暗金滑块，全站滚动条只有一种长相。
    expect(thumb).toContain('linear-gradient(180deg, #e3c184, #8a5f22)');
  });
});

describe('生命显示', () => {
  it('天赋页统一用方格，游戏内的生命条是一条连续填充', async () => {
    const fs = await import('node:fs');
    const talents = fs.readFileSync('src/ui/Talents.tsx', 'utf8');
    // 天赋页：所有条目（含生命）都用 talent-pips 方格，不再有长条特例。
    expect(talents).toContain('talent-pips');
    expect(talents).not.toContain('talent-bar');
    expect(talents).not.toContain("item.id === 'health'");
    // 游戏内：血条只渲染一条轨道，宽度按当前生命比例。
    const panel = fs.readFileSync('src/ui/HealthPanel.tsx', 'utf8');
    expect(panel).toContain('ratio * 100');
    expect(panel).not.toContain('length: pips');
  });
});

describe('暂停菜单：结束本局', () => {
  it('按钮是红色、文案为结束本局，并接到 forfeit 而不是直接回菜单', async () => {
    const fs = await import('node:fs');
    const panels = fs.readFileSync('src/ui/SessionPanels.tsx', 'utf8');
    expect(panels).toContain('onForfeit');
    expect(panels).toContain('结束本局');
    expect(panels).toContain('pause-action is-danger');
    // 按钮上不带括号说明文字，只留「结束本局」。
    expect(panels).not.toContain('<small>判定失败并计入排行榜</small>');
    expect(panels).not.toContain('>返回主菜单</button>');
    const app = fs.readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('game.current?.forfeit()');
    const game = fs.readFileSync('src/game/Game.ts', 'utf8');
    // 主动结束按失败结算：设标记 → 回到 playing → 交给 endRun 统一收尾。
    expect(game).toContain('this.abandoned = true;');
    // 主动结束跳过失败特写（没有僵尸突破，镜头会拍到空白）。
    expect(game).toContain("this.phase = 'playing';\n    this.endRun(true);");
    expect(game).toContain('if (this.abandoned) this.result.forfeited = true;');
    // 结算面板要能区分「主动结束」与「被打死」。
    expect(panels).toContain('result.forfeited');
    expect(panels).toContain('你主动结束了本局');
  });
});
