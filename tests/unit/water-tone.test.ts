import { describe, expect, it } from 'vitest';
import { Scene, ShaderMaterial } from 'three';
import { createWorld } from '../../src/game/world';

/**
 * 水面必须和天空分得开。
 *
 * 这条曾经出过四个问题，肉眼都很难一次说清：
 * 1. 着色器用了 GLSL 保留字 `flat` 当变量名，整段编译失败，水面走 three 默认材质；
 * 2. 修好编译后，掠过水面的视线反射的正是地平线天光，算出来的水色与天色几乎相同
 *    （水 rgb(37,60,89) / 天空 rgb(35,57,85)），水面直接消失在天里，怎么叠波纹都像一块板；
 * 3. 两米多高的远岸暗堤把水带压到十几像素，宽幅暖色斜条又把剩下的像素染成棕木色；
 * 4. 波纹按世界 z 布频时，掠射角下一个像素跨几十米，正弦混叠成等距浅色横条，
 *    时间相位再快也像同一张静止木纹。
 *
 * 所以这里不看截图，直接算：水面在最亮的远端也必须明显暗于天空，必须能读出明暗起伏，
 * 世界纵深只留低频大涌浪，可见浪线走屏幕空间；波峰、灯影与碎光都是静态空间纹理，不挂时间轴。
 */
function waterMaterial(scene: Scene) {
  let found: ShaderMaterial | undefined;
  scene.traverse(object => {
    const material = (object as { material?: unknown }).material;
    if (!found && material instanceof ShaderMaterial && 'uMoon' in material.uniforms) found = material;
  });
  if (!found) throw new Error('未找到水面材质');
  return found;
}

const toLinear = (v: number) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: number[]) => .2126 * r + .7152 * g + .0722 * b;

describe('水面与天空的明暗关系', () => {
  it('远端水面仍明显暗于地平线天空，不会与天空融成一片', () => {
    const scene = new Scene();
    createWorld(scene);
    const material = waterMaterial(scene);
    const source = material.fragmentShader;

    // 从着色器源码里取出反射上限与天空系数：它们就是「水比天暗」的两个支点。
    const fresnel = /mix\(\s*\.(\d+),\s*\.(\d+)\s*,\s*smoothstep/.exec(source);
    const horizonFactor = /uHorizon\s*\*\s*\.(\d+)/.exec(source);
    expect(fresnel, '未找到菲涅尔上下限，水面色调公式可能已被改写').not.toBeNull();
    expect(horizonFactor, '未找到天空反射系数，水面色调公式可能已被改写').not.toBeNull();

    const cap = Number(`.${fresnel![2]}`);
    const floor = Number(`.${fresnel![1]}`);
    const factor = Number(`.${horizonFactor![1]}`);
    expect(cap).toBeLessThan(.7);
    expect(floor).toBeLessThan(cap);

    const horizon = material.uniforms.uHorizon.value as { r: number; g: number; b: number };
    const sky = [horizon.r, horizon.g, horizon.b];
    // 水底色也从着色器里读：写死副本会和着色器悄悄分家，正是这类测试最容易失效的地方。
    const deepMatch = /vec3\s+deep\s*=\s*vec3\(\s*\.(\d+),\s*\.(\d+),\s*\.(\d+)\s*\)/.exec(source);
    expect(deepMatch, '未找到水底色，公式可能已被改写').not.toBeNull();
    const deep = [deepMatch![1], deepMatch![2], deepMatch![3]].map(digits => Number(`.${digits}`));
    const brightest = deep.map((d, i) => d + (sky[i] * factor - d) * cap);

    // 水最亮的地方也要比天空暗 15% 以上，否则在 20 像素高的水带上分不出来。
    expect(luminance(brightest)).toBeLessThan(luminance(sky) * .85);
    // 近端到远端本身还要有足够的落差，否则整条带子是同一个颜色。
    const nearest = deep.map((d, i) => d + (sky[i] * factor - d) * floor);
    expect(luminance(brightest)).toBeGreaterThan(luminance(nearest) * 1.5);
  });

  it('水面带回涌浪亮度调制、对岸灯火与月亮碎光，三层缺一不可', () => {
    const scene = new Scene();
    createWorld(scene);
    const source = waterMaterial(scene).fragmentShader;

    // 涌浪直接调亮度：掠射角下法线扰动几乎不改变入射角，只有亮度调制能被看出来。
    expect(source).toMatch(/color\s*\*=\s*\.\d+\s*\+\s*\.\d+\s*\*\s*\(band/);
    // 对岸灯火用暖色加法项叠在暗水上，条纹必须是非负的（正弦直接加会往暗水里扣光）。
    expect(source).toMatch(/streak\s*=\s*pow\(/);
    expect(source).toMatch(/color\s*\+=\s*vec3\(\.\d+,\s*\.\d+,\s*\.\d+\)\s*\*\s*streak/);
    // 月亮方位决定碎光路的位置。
    expect(source).toContain('uMoon');
    expect(source).toMatch(/path\s*\*\s*shimmer/);
  });

  it('世界纵深只剩大涌浪，细浪按屏幕尺度布相，不会在掠射角退化成噪点', () => {
    const scene = new Scene();
    createWorld(scene);
    const source = waterMaterial(scene).fragmentShader;
    // 地平线附近一个像素跨几十米，世界 z 频率必须远低于 Nyquist；
    // 细节改用 gl_FragCoord，否则会混叠成静止的等距横条。
    const frequencies = [...source.matchAll(/p\.z\s*\*\s*\.(\d+)/g)].map(match => Number(`.${match[1]}`));
    expect(frequencies.length).toBeGreaterThan(0);
    for (const frequency of frequencies) expect(frequency).toBeLessThan(.1);
    expect(source).toContain('float row = gl_FragCoord.y;');
    expect(source).toMatch(/row \* \.\d+/);
    // 任何随时间平移的相位都会让掠射角下的窄亮线反复扫过同一像素，两侧就持续闪烁。
    expect(source).not.toMatch(/\bt\s*\*/);
  });

  it('水面细浪、灯影与月光碎光全部静态，不含时间相位', () => {
    const scene = new Scene();
    createWorld(scene);
    const source = waterMaterial(scene).fragmentShader;

    // 碎光格必须是静态种子：逐帧重掷会让每个像素闪烁，整条水带像在噪点跳动。
    expect(source).not.toContain('+ t * 1.70');
    // 时间相位全部移除：输出只由 p 与 gl_FragCoord 决定，隔多久重绘都是同一张图。
    expect(source).not.toMatch(/\bt\s*\*/);
    expect(source).not.toContain('uTime');
    expect(source).toMatch(/float crest = pow\(/);
    expect(source).toMatch(/float crest2 = pow\(/);

    // 灯影是纵向窄光柱与波浪短划的乘积：两个方向都收窄，短划是固定的空间纹理。
    expect(source).toMatch(/float column = pow\(/);
    expect(source).toMatch(/float broken = pow\(/);
    expect(source).toMatch(/streak = pow\(column \* broken/);
    expect(source).toMatch(/ripple = max\(.*fleck/);
    const warm = /color\s*\+=\s*vec3\(\.(\d+),\s*\.\d+,\s*\.\d+\)\s*\*\s*streak/.exec(source);
    expect(warm, '未找到灯火倒影的暖色加法项').not.toBeNull();
    expect(Number(`.${warm![1]}`)).toBeLessThan(.1);

    // 月光碎光路保持按月亮方位收敛，亮度也跟着波峰起伏。
    expect(source).toMatch(/glitter = pow\(/);
    expect(source).toMatch(/path \* shimmer/);
  });
});
