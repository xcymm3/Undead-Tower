import { describe, expect, it } from 'vitest';
import { Scene, ShaderMaterial } from 'three';
import { createWorld } from '../../src/game/world';

/**
 * GLSL 保留字。
 *
 * 用保留字当变量名时，整段着色器编译失败，three 会静默退回默认材质：
 * 场景照常渲染，只是那一块变成了一个纯色面——水面曾经因此看起来像一条雾带，
 * 而构建、类型检查和既有测试全都不会报错。这里把它变成会失败的测试。
 */
const RESERVED = [
  'flat', 'smooth', 'noperspective', 'centroid', 'sample', 'patch', 'subroutine',
  'common', 'partition', 'active', 'resource', 'superp', 'filter', 'sizeof', 'cast',
  'namespace', 'using', 'buffer', 'shared', 'coherent', 'volatile', 'restrict',
  'readonly', 'writeonly', 'layout', 'packed', 'asm', 'class', 'union', 'enum',
  'typedef', 'template', 'this', 'goto', 'inline', 'noinline', 'public', 'static',
  'extern', 'external', 'interface', 'long', 'short', 'double', 'half', 'fixed',
  'unsigned', 'input', 'output',
];

const DECLARATION = /\b(?:const\s+)?(?:float|int|bool|vec2|vec3|vec4|ivec2|ivec3|ivec4|mat2|mat3|mat4|sampler2D|samplerCube)\s+([A-Za-z_]\w*)/g;

function collectShaders(scene: Scene) {
  const found: { name: string; material: ShaderMaterial }[] = [];
  scene.traverse(object => {
    const material = (object as { material?: unknown }).material;
    if (material instanceof ShaderMaterial && !found.some(entry => entry.material === material)) {
      found.push({ name: (object as { name?: string }).name || object.type, material });
    }
  });
  return found;
}

function reservedHits(source: string) {
  const hits: string[] = [];
  for (const match of source.matchAll(DECLARATION)) {
    if (RESERVED.includes(match[1])) hits.push(match[1]);
  }
  return hits;
}

describe('着色器安全性', () => {
  it('场景里的着色器没有把 GLSL 保留字用作变量名', () => {
    const scene = new Scene();
    createWorld(scene);
    const shaders = collectShaders(scene);
    expect(shaders.length).toBeGreaterThan(0);

    const failures: string[] = [];
    for (const { name, material } of shaders) {
      for (const stage of ['vertexShader', 'fragmentShader'] as const) {
        const source = material[stage];
        if (typeof source !== 'string' || !source.trim()) continue;
        const hits = reservedHits(source);
        if (hits.length) failures.push(`${name}.${stage}: ${[...new Set(hits)].join(', ')}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('水面材质有独立的静态着色器，且带月光与雾的 uniform', () => {
    const scene = new Scene();
    createWorld(scene);
    const water = collectShaders(scene).find(entry => 'uMoon' in entry.material.uniforms);
    expect(water).toBeDefined();
    expect(Object.keys(water!.material.uniforms).sort()).toEqual(
      ['uFogFar', 'uFogNear', 'uHorizon', 'uMoon', 'uZenith'],
    );
    // 水面必须是自写着色器：退回默认材质时这两段会出现「带亮纹但没反射」的假水。
    expect(water!.material.fragmentShader).toContain('fresnel');
    expect(water!.material.fragmentShader).toContain('uMoon');
  });
});
