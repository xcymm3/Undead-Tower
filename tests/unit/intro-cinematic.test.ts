import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 开局节奏：镜头开局就面向战场，字幕浮在地图上放完，随后直接进入第 1 波读秒。
 * 不再有回头看向撤离大巴的运镜，场景里也没有大巴与后方楼群。
 */
describe('开局字幕与波次读秒', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  const world = readFileSync('src/game/world.ts', 'utf8');
  const banner = readFileSync('src/ui/WaveBanner.tsx', 'utf8');
  const app = readFileSync('src/App.tsx', 'utf8');

  it('场景里不再有撤离大巴与后方楼群', () => {
    expect(world).not.toContain('evacuationBus');
    expect(world).not.toContain('backBuildings');
    // 车窗、车身这些大巴专有几何也不该残留
    expect(world).not.toContain('new THREE.CylinderGeometry(0.62, 0.62, 0.42, 14)');
    expect(world).not.toContain('group.rotation.y = -1.14;');
  });

  it('开局没有转头运镜，镜头始终面向战场', () => {
    expect(game).not.toContain('INTRO_YAW');
    expect(game).not.toContain('INTRO_LOOK_SECONDS');
    expect(game).not.toContain('INTRO_TURN_SECONDS');
    expect(game).not.toContain('private introYaw(');
    // 相机角只跟准星走，开局不会先转到背后
    expect(game).toContain('const targetYaw = this.playerActive && !this.mobile ? -this.aim.x * Game.YAW_LIMIT : 0;');
  });

  it('字幕期间冻结读秒，字幕放完才开始第 1 波读秒', () => {
    expect(game).toContain('private static readonly INTRO_CAPTION_SECONDS = 2.6;');
    expect(game).toContain("this.introRemaining = !resuming && this.encounter.mode === 'survival' ? Game.INTRO_CAPTION_SECONDS : 0;");
    // 字幕没放完就不推进倒计时
    expect(game).toContain('if (this.introRemaining > 0) {');
    expect(game).toContain('this.introRemaining = Math.max(0, this.introRemaining - delta);');
    // 字幕结束后直接进读秒，中间不再有额外停顿
    expect(game).not.toContain('introSettle');
    // 字幕判定绑在 countdown 相位上：任何跳相位都不会把字幕卡在画面上
    expect(game).toContain("return this.introRemaining > 0 && this.phase === 'countdown';");
  });

  it('字幕期间（读秒相位）就能开火', () => {
    // 开火与瞄准只要求 playerActive，而读秒相位本身就算玩家可操作：
    // 字幕期冻结的只有存活时钟和读秒推进，没有任何一处拦开火输入。
    expect(game).toContain("private get playerActive() { return this.phase === 'playing' || this.phase === 'countdown'; }");
    expect(game).toContain('    if (!this.playerActive) return;\n    if (event.button === 2) {');
    expect(game).toContain("const introHold = this.introRemaining > 0 && this.phase === 'countdown';");
  });

  it('字幕期间隐藏 HUD 与波次横幅，但保留准星', () => {
    expect(banner).toContain('export function IntroCaption(');
    expect(banner).toContain('你是最后的守望者');
    expect(banner).toContain('掩护民众撤离');
    expect(app).toContain('<IntroCaption visible={Boolean(state.introCaption)} />');
    expect(app).toContain('{playerActive && !state.introCaption && <div className="hud"');
    expect(app).toContain('{state.rogue && !state.introCaption && <WaveBanner');
    // 字幕期间已经能瞄准开火：准星跟着出现；瞄准辅助环没有敌人可辅助，仍等字幕结束
    expect(app).toContain('{playerActive && <div className={`crosshair ');
    expect(app).toContain('{playerActive && !state.introCaption && state.assist.enabled && <div className={`assist-ring ');
    // 手机端字幕期间只挂一颗开火键，其余触屏控件等字幕结束
    expect(app).toContain('<TouchHud state={state} game={game.current} tapToShoot={tapToShoot} captionOnly />');
  });

  it('字幕期间冻结存活时钟', () => {
    expect(game).toContain("const introHold = this.introRemaining > 0 && this.phase === 'countdown';");
    expect(game).toContain('this.elapsed += introHold ? 0 : delta;');
  });

  it('开局前预编译整场景的着色器', () => {
    expect(game).toContain('this.renderer.compile(this.scene, this.camera);');
    expect(game).toContain('this.loadingScreen = true;');
    expect(game).toContain('window.requestAnimationFrame(() => {');
  });

  it('首次启动和结算返回都由 ready 阶段直接显示选枪与菜单', () => {
    const ready = app.slice(app.indexOf("{state.phase === 'ready' && <section"), app.indexOf('aria-label="游戏状态"'));
    expect(ready).toContain('<ArmoryHeader');
    expect(ready).toContain('<DeploymentPanel');
    expect(app).not.toMatch(/TitleScreen|setScreen|[Pp]rologue|[Cc]omic/);
    expect(app).toContain('onMenu={() => game.current?.menu()}');
    expect(app).toContain('game.current?.settleVictory(); game.current?.menu();');
  });

  it('选枪时重置立即刷新解锁状态，暂停时不改本局武器', () => {
    expect(app).toContain("if (state.phase === 'ready') game.current?.refreshProgress();");
    expect(app).toContain('const selectedWeapon = WEAPONS[state.weaponIndex].id');
  });
});

describe('开局加载与 HUD 时机', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const css = readFileSync('src/ui/hud.css', 'utf8');
  const game = readFileSync('src/game/Game.ts', 'utf8');

  it('加载遮罩每次进入游戏都盖，且至少停留 1 秒', () => {
    expect(game).toContain('private static readonly LOADING_MIN_MS = 1000;');
    // 每次新开局（phase 回到 ready）都走遮罩；只有从暂停继续才直接回战斗
    expect(game).toContain("if (compile || this.phase === 'ready') {");
    // 遮罩还在计时时重复点「进入游戏」不会再排一次开局
    expect(game).toContain('if (this.loadingScreen) return;');
  });

  it('黑色加载界面盖住编译，编译完才淡出', () => {
    expect(css).toContain('.game-shell .loading-screen');
    expect(css).toContain('background: #000');
    expect(app).toContain('data-testid="loading-screen"');
    expect(app).toContain("state.loading ? 'is-on' : ''");
  });
});

describe('验收钩子停在字幕与读秒两帧', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');

  it('qa 钩子要等首次开局的加载帧落地再设字幕进度', () => {
    expect(game).toContain('await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));');
    expect(game).toContain('this.introRemaining = Game.INTRO_CAPTION_SECONDS - 0.4;');
  });

  it('加载遮罩要先提交到 DOM 再做同步编译', () => {
    expect(game).toContain('window.requestAnimationFrame(() => window.requestAnimationFrame(() => {');
  });
});
