import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ComicPrologue } from '../../archive/prologue/ComicPrologue';

/**
 * 序幕的字幕与画面同步：
 * 第一幕的图解码完成前整层纯黑；之后每一幕的图与字幕在同一次渲染里落到画面上，
 * 不再有「画面已到、字幕还透明」的淡入窗口。
 */
describe('归档序幕的字幕与画面同步', () => {
  const prologue = readFileSync('archive/prologue/ComicPrologue.tsx', 'utf8');
  const css = readFileSync('archive/prologue/comic.css', 'utf8');

  it('第一幕图片就位前只渲染纯黑层，幕内容不挂载', () => {
    const markup = renderToStaticMarkup(createElement(ComicPrologue, { onEnter() {}, onExit() {} }));
    expect(markup).toContain('class="comic-prologue is-waiting"');
    expect(markup).not.toContain('comic-scene');
    expect(markup).not.toContain('<img');
    expect(css).toContain('.comic-prologue.is-waiting { background: #030506; }');
  });

  it('字幕只跟随当前幕的图片就绪状态，不再单独播出场动画', () => {
    expect(prologue).toContain('const sceneReady = painted[sceneIndex];');
    expect(prologue).toContain("className={`comic-caption ${sceneReady ? 'is-ready' : ''}`}");
    // 字幕没有自己的淡入：动画删掉后不会再有「字幕还透明」的那一段
    expect(css).not.toContain('comic-caption-in');
    expect(css).not.toContain('animation: comic-caption');
  });

  it('幕画面与字幕同帧出现，不留淡入窗口', () => {
    expect(css).not.toContain('comic-scene-in');
    expect(css).not.toContain('animation: comic-scene');
    // 字幕自身不再有透明度起手式
    expect(css).not.toContain('.comic-caption { opacity: 0');
  });

  it('舞台铺满视口，不再因 16:9 定比在四周留黑边', () => {
    expect(css).toContain('.comic-stage {');
    expect(css).not.toContain('aspect-ratio: 16 / 9');
    expect(css).not.toContain('min(100%, 177.78dvh)');
  });

  it('手机端保留剧情正文，容器半透明、字号收小', () => {
    // 矮屏那条 display:none 只该管桌面短窗口：手机用 -webkit-box 覆盖回来
    expect(css).toContain('[data-platform="mobile"] .comic-caption p {');
    expect(css).toContain('display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden;');
    // 半透明容器：够读清字，其余透出画面
    expect(css).toContain('backdrop-filter: blur(2px);');
    expect(css).toContain('[data-platform="mobile"] .comic-chapter {');
    // 竖屏整层铺满：16:9 插图 contain 居中，字幕与按钮落进上下的黑区
    expect(css).toContain('[data-platform="mobile"] .comic-stage { width: 100%; height: 100%; aspect-ratio: auto; }');
  });
});
