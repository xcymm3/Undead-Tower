import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { COMIC_SCENES } from '../../archive/prologue/comicPanels';
import { AUTO_ADVANCE_MS, PROLOGUE_OUT_MS, SCENE_FADE_MS } from '../../archive/prologue/comicTimeline';
import assets from '../../archive/prologue/assets.json';

/**
 * 序幕的节奏：前七幕每 3.5 秒自动翻页，最后一幕停够同样时间后出现「进入哨站」按钮。
 */
describe('归档序幕的播放顺序与素材完整性', () => {
  const prologue = readFileSync('archive/prologue/ComicPrologue.tsx', 'utf8');
  const panels = readFileSync('archive/prologue/comicPanels.ts', 'utf8');
  const css = readFileSync('archive/prologue/comic.css', 'utf8');

  it('每一幕停够 3.5 秒自动翻到下一幕', () => {
    expect(AUTO_ADVANCE_MS).toBe(3500);
    expect(prologue).toContain('}, AUTO_ADVANCE_MS);');
    expect(prologue).toContain('setSceneIndex(sceneIndex + 1);');
    // 图没就绪不计时：先把这一幅放出来，再开始算停留
    expect(prologue).toContain('if (!sceneReady) return;');
  });

  it('翻幕不是硬切：先压到全黑再换图，字幕与画面同帧', () => {
    expect(SCENE_FADE_MS).toBe(240);
    expect(prologue).toContain('setFading(true);');
    expect(prologue).toContain('setSceneIndex(sceneIndex + 1);');
    // 换图发生在淡出结束之后（同一个 setTimeout 里），不是立刻替换
    expect(prologue).toContain('}, SCENE_FADE_MS));');
    expect(css).toContain('.comic-fade {');
    expect(css).toContain('.comic-prologue.is-fading .comic-fade { opacity: 1; }');
    expect(css).toContain('transition: opacity 240ms ease-in-out;');
  });

  it('最后一幕不自动跳，改为出现「进入哨站」按钮', () => {
    expect(prologue).toContain('if (lastScene) { setDoneFor(sceneIndex); return; }');
    expect(prologue).toContain('const buttonDue = lastScene && doneFor === sceneIndex;');
    expect(prologue).toContain('{buttonDue && <button');
    // 前七幕没有可点的翻页按钮，玩家不需要操作
    expect(prologue).not.toContain('const advance = () => {');
    expect(PROLOGUE_OUT_MS).toBe(420);
  });

  it('八幕文案：只显示第几幕与描述，不再有标题', () => {
    for (const chapter of ['第一幕', '第二幕', '第三幕', '第四幕', '第五幕', '第六幕', '第七幕', '第八幕']) {
      expect(panels).toContain(`chapter: '${chapter}'`);
    }
    expect(panels).not.toContain('title:');
    expect(prologue).not.toContain('<h2>');
    expect(css).not.toContain('.comic-caption h2');
  });

  it('八幕依次加载本地 WebP 图片，每张小于 200 KB', () => {
    expect(COMIC_SCENES).toHaveLength(8);
    expect(new Set(COMIC_SCENES.map(scene => scene.src)).size).toBe(8);
    expect(Object.keys(assets)).toHaveLength(8);
    const images = readdirSync('archive/prologue/comic').filter(name => name.endsWith('.webp'));
    expect(images).toHaveLength(8);
    for (const [index, scene] of COMIC_SCENES.entries()) {
      const name = String(index + 1).padStart(2, '0') + '.webp';
      expect(scene.key).toBe('comic_panel_' + (index + 1));
      expect(assets[scene.key]).toBe('./comic/' + name);
      expect(scene.src).toContain('/comic/' + name);
      const bytes = readFileSync('archive/prologue/' + assets[scene.key]);
      expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
      expect(bytes.readUInt32LE(4) + 8).toBe(bytes.length);
      expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
      expect(bytes.length).toBeLessThan(200000);
    }
  });

  it('剧情文字固定左下角，末幕按钮在右下角', () => {
    expect(css).toContain('left: clamp(18px, 4.2%, 54px); bottom: clamp(18px, 8.5%, 62px);');
    expect(css).toContain('right: clamp(12px, 3.2%, 36px); bottom: clamp(12px, 5.2%, 38px);');
  });

  it('画面只有一层大图：不做 transform 动画，占位层只在缺图时可见', () => {
    // 默认铺满四边（cover），竖屏保持完整画幅（contain）
    expect(css).toContain('object-fit: cover; object-position: center;');
    expect(css).toContain('[data-platform="mobile"] .comic-scene img { object-fit: contain; }');
    // 整屏大图不做缩放动画：合成层被截断时会只画出顶部一条。
    expect(css).not.toContain('comic-pull');
    expect(css).not.toContain('will-change');
    expect(css).not.toContain('mix-blend-mode');
    // 放映层绝对铺满，不靠百分比高度撑开。
    expect(css).toContain('position: absolute; inset: 0;');
    // 图片正常时占位层是纯黑：contain 的上下留黑不会露出斜纹与章节字样。
    expect(css).toContain('.comic-scene.has-image .comic-scene-fallback { background: #030506; }');
  });

  it('渲染用的图片解码完成后才显示，避免半张图', () => {
    expect(prologue).toContain('image.decode()');
    expect(prologue).toContain('markShown(index)');
    expect(prologue).toContain("className={shown[index] ? 'is-loaded' : ''}");
  });
});
