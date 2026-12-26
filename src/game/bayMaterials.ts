import * as T from 'three';
import { cube } from './geometry';

type Point = [number, number, number];
type Finish = 'paving' | 'cycle' | 'platform' | 'enamel' | 'paint';

/** 给原地形着色。砖缝来自世界坐标，线宽按像素过滤，远处不会出现密集的闪烁条纹。 */
function surface(color: number, finish: Finish) {
  return new T.ShaderMaterial({
    defines: { [finish.toUpperCase()]: 1 },
    uniforms: { base: { value: new T.Color(color) } },
    toneMapped: false,
    vertexShader: `
      varying vec3 world;
      varying vec3 face;
      varying vec2 tex;
      void main() {
        vec4 pos = vec4(position, 1.);
        face = normal;
        #ifdef USE_INSTANCING
          pos = instanceMatrix * pos;
          face = normalize(mat3(instanceMatrix) * normal);
        #endif
        world = (modelMatrix * pos).xyz;
        tex = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      uniform vec3 base;
      varying vec3 world;
      varying vec3 face;
      varying vec2 tex;
      float seam(vec2 grid) {
        vec2 deriv = max(fwidth(grid), vec2(.0001));
        vec2 dist = abs(fract(grid + .5) - .5) / deriv;
        vec2 coverage = (1. - smoothstep(vec2(.23), vec2(1.16), dist)) *
          (1. - smoothstep(vec2(.04), vec2(.26), deriv));
        return max(coverage.x, coverage.y);
      }
      void main() {
        vec3 ink = vec3(.025, .019, .096);
        vec3 c = base;
        float elevation = face.y;
        if (elevation < .5) c *= face.x < -.5 ? .82 : .55;
        #if defined(PAVING) || defined(PLATFORM) || defined(CYCLE)
          #ifdef PLATFORM
            vec2 grid = (world.xz + vec2(.48, .16)) / vec2(1.05, .81);
          #else
            vec2 grid = world.xz / 2.25;
          #endif
          vec2 cell = floor(grid);
          float patchTone = fract(52.982 * fract(dot(cell, vec2(.06711,.00584))));
          float distanceFade = smoothstep(4., 64., -world.z);
          c *= .95 + .09 * patchTone + distanceFade * .14;
          c += vec3(.068, .014, .003) * (1. - smoothstep(-18., 10., world.x));
          #ifndef CYCLE
            float edge = seam(grid);
            float lip = seam(grid - vec2(.011,.016));
            c = mix(c, vec3(1.,.92,.86), lip * .32);
            c = mix(c, ink, edge * .39);
          #endif
          #ifdef PLATFORM
            c = mix(c, vec3(.062,.07,.22), .25 * step(5.36, world.z));
          #endif
        #elif defined(ENAMEL)
          // 亮面、侧面、墨线和朝光细边都取自同一个有深度的表面。
          vec2 widthPx = max(fwidth(tex), vec2(.00001));
          vec2 across = min(tex, 1. - tex) / widthPx;
          float dist = min(across.x, across.y);
          float glint = 1. - smoothstep(1.6, 3.3, min(tex.x / widthPx.x, (1. - tex.y) / widthPx.y));
          c = mix(c, vec3(1.,.90,.74), .56 * glint);
          c = mix(ink, c, smoothstep(.6,1.6,dist));
        #endif
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

/** 同一场景内的同色同材质方块可由 batchStaticBoxes 合并。 */
export function bayBoxes() {
  const materials = new Map<string, T.ShaderMaterial>();
  return (parent: T.Object3D, size: Point, position: Point, color: number, finish: Finish = 'enamel') => {
    const key = color + '/' + finish;
    let material = materials.get(key);
    if (!material) {
      material = surface(color, finish);
      materials.set(key, material);
    }
    const mesh = new T.Mesh(cube, material);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  };
}
