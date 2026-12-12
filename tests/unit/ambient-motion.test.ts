import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ShaderMaterial, Scene } from 'three';
import { createWorld } from '../../src/game/world';

/** 收集场景里所有带 uTime 的着色器材质（棕榈叶、天空、楼群窗灯、驿站霓虹灯管）。水面已静态；同一份材质挂在多个网格上时只算一次。 */
function timedMaterials(scene: Scene) {
  const found: ShaderMaterial[] = [];
  scene.traverse(object => {
    const material = (object as { material?: unknown }).material;
    if (material instanceof ShaderMaterial && 'uTime' in material.uniforms && !found.includes(material)) found.push(material);
  });
  return found;
}

describe('主界面背景动效', () => {
  it('树、天空、楼群窗灯与驿站光晕共用一个时间轴，update 会把时间写进每个着色器', () => {
    const scene = new Scene();
    const world = createWorld(scene);
    const materials = timedMaterials(scene);
    // 棕榈叶、天空、楼群窗灯、滨海驿站光晕各一份；水面与路灯光池已改成静态。
    expect(materials.length).toBe(4);

    world.ambient.update(0);
    expect(materials.every(material => material.uniforms.uTime.value === 0)).toBe(true);

    world.ambient.update(2.5);
    expect(materials.every(material => material.uniforms.uTime.value === 2.5)).toBe(true);
  });

  it('路灯地面光斑不随时间闪烁，窗灯也去掉高频抖动', () => {
    const world = readFileSync('src/game/world.ts', 'utf8');
    const skyline = readFileSync('src/game/baySkyline.ts', 'utf8');
    expect(world).not.toContain('float flicker=');
    expect(world).toContain('gl_FragColor=vec4(.86,.50,.22,.34*k*k);');
    expect(skyline).toContain('float shimmer=.94+.06*sin');
    expect(skyline).not.toContain('5.+vSeed*9.');
  });

  it('水面不进时间轴，两侧翼地面不再与上层地面共面', () => {
    const world = readFileSync('src/game/world.ts', 'utf8');
    const skyline = readFileSync('src/game/baySkyline.ts', 'utf8');
    // 侧翼地面下沉 2cm，重叠区由上层地面明确盖住，低视角不会逐帧翻转深度。
    expect(world).toContain('[side * 32, -.53, -12]');
    expect(world).toContain('box(scene,[38,1,84],[0,-.51,-26],0x838b91);');
    // 水面着色器里没有任何时间相位，也不需要 uTime。
    expect(skyline).toContain('水面刻意不进时间轴');
    expect(skyline).not.toContain('uTime: { value: 0 }');
  });

  it('楼群窗灯带逐窗种子，同一扇窗整体亮暗，不会碎成六个亮度', () => {
    const scene = new Scene();
    createWorld(scene);
    let seeds: ReturnType<ShaderMaterial['getAttribute']> | undefined;
    scene.traverse(object => {
      const material = (object as { material?: unknown }).material;
      if (seeds || !(material instanceof ShaderMaterial)) return;
      if (!material.vertexShader.includes('seed')) return;
      seeds = (object as unknown as { geometry: { getAttribute(name: string): ReturnType<ShaderMaterial['getAttribute']> } }).geometry.getAttribute('seed');
    });
    expect(seeds).toBeDefined();
    expect(seeds!.count).toBeGreaterThan(0);
    expect(seeds!.getX(0)).toBe(seeds!.getX(1));
    expect(seeds!.getX(0)).toBe(seeds!.getX(5));
  });
});
