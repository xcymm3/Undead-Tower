import * as THREE from 'three';

export interface BayArt {
  sky: THREE.Texture;
  props: THREE.Texture;
}

export function loadBayArt(): BayArt {
  // 规则模拟和无 WebGL 的测试不需要 DOM，也不用读图片。
  if (typeof document === 'undefined' || !document.createElementNS) {
    return { sky: new THREE.Texture(), props: new THREE.Texture() };
  }
  const loader = new THREE.TextureLoader();
  return {
    sky: loader.load(new URL('../assets/bay/sky.png', import.meta.url).href),
    props: loader.load(new URL('../assets/bay/props.png', import.meta.url).href),
  };
}

/**
 * 画面中的远岸和水面共用一张连续的漫画全景。用世界视线采样，转向时地标跟随
 * 世界而非屏幕。上仰和竖屏时延伸天顶；超宽屏和侧向失守镜头在远端折返。
 */
export function addBaySkyline(scene: THREE.Scene, texture: THREE.Texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.MirroredRepeatWrapping;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      panorama: { value: texture },
      zenith: { value: new THREE.Color(0x3477f6) },
      deep: { value: new THREE.Color(0x12aacd) },
    },
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec3 sight;
      void main() {
        sight = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform sampler2D panorama;
      uniform vec3 zenith, deep;
      varying vec3 sight;
      void main() {
        vec3 d = normalize(sight);
        // 将原画投影回开局的画平面（俯角 .105 弧度）。中央等比，只有两翼压缩。
        float forward = max(.001, abs(d.z) * .99449 - d.y * .10481);
        vec2 frame = vec2(d.x, d.y * .99449 + abs(d.z) * .10481) / forward;
        float ax = abs(frame.x);
        float wing = max(ax - .68, 0.);
        float shift = min(ax, .68) * .54 + .19 * wing + .028 * (1. - exp(-12.5 * wing));
        float u = .5 + sign(frame.x) * shift;
        // 原画 2098 x 749，远岸吃水线距顶部 484px。
        float v = 1. - 484. / 749. + (frame.y - .193) * 1.51;
        vec3 art = texture2D(panorama, vec2(u, v)).rgb;
        vec3 top = mix(zenith, vec3(.025,.075,.51), smoothstep(1., 2.2, v));
        // 超宽屏左翼借用另一侧的云海，避免在边缘重复行星和春茧。
        if (u < -.045) {
          vec2 edgeUV = vec2(.80 + (shift - .56) * 1.2, v);
          art = mix(art, texture2D(panorama, edgeUV).rgb, smoothstep(.545, .61, shift));
        }
        art = mix(art, top, smoothstep(.97, 1.17, v));
        art = mix(deep, art, smoothstep(-.14, .02, v));
        gl_FragColor = vec4(art, 1.);
        #include <colorspace_fragment>
      }`,
  });
  material.addEventListener('dispose', () => texture.dispose());
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  sky.name = 'bay-panorama';
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  sky.raycast = () => {};
  sky.visible = !!texture.image;
  scene.add(sky);
  return sky;
}
