import * as THREE from 'three';
import { robotPortrait } from './robotPortrait';
import { BESTIARY_KINDS, zombieScale, type BestiaryKind, type ZombieKind } from './config';
import { Encounter } from './encounter';
import { ZombieField } from './zombies';

/**
 * 机器人直接复用战斗立绘，其他怪物用游戏的渲染器离屏渲染到 RenderTarget，再读回像素转成 data URL。
 *
 * 早期实现会在界面里另开一个 WebGLRenderer，手机上常常拿不到第二个上下文，
 * 结果只有部分种类出图、其余退回线稿。离屏目标不需要额外上下文，
 * 也不改动画布尺寸，所以在任何机型上都能一次性把全部怪物渲染出来。
 */
const portraits = new Map<BestiaryKind, string>();
let warming = false;

/** 图鉴条目 → 实际渲染用的僵尸种类。 */
const portraitZombie = (kind: BestiaryKind): { kind: ZombieKind; berserk: boolean } => ({ kind, berserk: false });

export function clearZombiePortraits() {
  portraits.clear();
  warming = false;
}

/** 本地精灵无需等待渲染，尚未生成的模型立绘由界面用线稿占位。 */
export function zombiePortrait(kind: BestiaryKind): string | null {
  return robotPortrait(kind) ?? portraits.get(kind) ?? null;
}

export function portraitsReady() {
  return BESTIARY_KINDS.every(kind => zombiePortrait(kind) !== null);
}

/**
 * 仅为没有战斗立绘也没有缓存的怪物渲染模型。
 * 渲染目标与清屏色在结束后按原值恢复，不会打断正在进行的战斗画面。
 */
export function warmZombiePortraits(renderer: THREE.WebGLRenderer, size = 320) {
  if (warming || typeof document === 'undefined') return;
  const missing = BESTIARY_KINDS.filter(kind => zombiePortrait(kind) === null);
  if (!missing.length) return;
  warming = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, .05, 120);
  scene.add(new THREE.HemisphereLight(0xe6d6ff, 0x3a2160, 1.15));
  const key = new THREE.DirectionalLight(0xffe6b0, 2.4);
  key.position.set(2.6, 4.2, 3.6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xa878ff, 1.8);
  rim.position.set(-3.2, 2.6, -2.4); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, .5);
  fill.position.set(0, 1.2, 6); scene.add(fill);

  const encounter = new Encounter();
  encounter.reset('survival', 'hard');
  encounter.startWave([], 0);
  const field = new ZombieField();
  scene.add(field);

  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const pixels = new Uint8Array(size * size * 4);
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const context = canvas.getContext('2d');
  const previousTarget = renderer.getRenderTarget();
  const previousAlpha = renderer.getClearAlpha();
  const previousClear = renderer.getClearColor(new THREE.Color());

  try {
    for (const kind of missing) {
      const spec = portraitZombie(kind), scale = zombieScale(spec.kind);
      // heading=0 与游戏内一致：模型面向 +Z，相机在 +Z 侧看到正面。
      encounter.zombies = [{ id: 1, kind: spec.kind, berserk: spec.berserk, x: 0, z: 0, health: 1, maxHealth: 1, armorHealth: 0, bornAt: 0, downTime: 0, heading: 0 }];
      field.sync(encounter);
      // 取景要连同锥帽这类头顶装饰一起收进来，机位再退远一点，视点压到胸口高度。
      camera.position.set(0, 1.0 * scale, 6.8 * scale);
      camera.lookAt(0, .82 * scale, 0);
      camera.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
      renderer.setRenderTarget(target);
      renderer.setClearAlpha(0);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      if (!context) continue;
      // WebGL 原点在左下、2D canvas 在左上，逐行翻转后再取 data URL。
      const image = context.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        const from = (size - 1 - y) * size * 4;
        image.data.set(pixels.subarray(from, from + size * 4), y * size * 4);
      }
      context.putImageData(image, 0, 0);
      const url = canvas.toDataURL('image/png');
      if (url && url.length > 1024) portraits.set(kind, url);
    }
  } finally {
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousClear, previousAlpha);
    target.dispose();
    scene.remove(field);
    field.dispose();
    (field.material as THREE.Material).dispose();
    warming = false;
  }
}
