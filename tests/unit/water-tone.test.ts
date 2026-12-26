import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  BufferGeometry, DataTexture, Mesh, MirroredRepeatWrapping, Scene,
  ShaderMaterial, SRGBColorSpace, Texture,
} from 'three';
import { createWorld } from '../../src/game/world';
import { atlas } from '../../src/game/bayProps';

function pngHeader(name: string) {
  const png = readFileSync('src/assets/bay/' + name + '.png');
  expect(png.toString('ascii', 1, 4)).toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), type: png[25] };
}

describe('漫画海湾全景与图集', () => {
  it('全景保持远岸比例，布景图集有透明通道，九个裁切区都在图片内', () => {
    expect(pngHeader('sky')).toMatchObject({ width: 2098, height: 749 });
    const sheet = pngHeader('props');
    expect(sheet).toEqual({ width: 1254, height: 1254, type: 6 });
    expect(Object.values(atlas)).toHaveLength(9);
    for (const [left, top, right, bottom] of Object.values(atlas)) {
      expect(left >= 0 && top >= 0 && right <= sheet.width && bottom <= sheet.height).toBe(true);
      expect(right > left && bottom > top).toBe(true);
    }
  });

  it('海面与天顶保留不同底色并使用原画色彩空间，全景不写入深度', () => {
    const scene = new Scene();
    const sky = new Texture(), props = new Texture();
    const { surfaces } = createWorld(scene, { sky, props });
    const pano = scene.getObjectByName('bay-panorama') as Mesh<BufferGeometry, ShaderMaterial>;
    expect(pano.material.uniforms.panorama.value).toBe(sky);
    expect(sky.wrapS).toBe(MirroredRepeatWrapping);
    expect(sky.colorSpace).toBe(SRGBColorSpace);
    expect(props.colorSpace).toBe(SRGBColorSpace);
    expect(pano.frustumCulled).toBe(false);
    expect(pano.material.depthWrite).toBe(false);
    expect(pano.material.toneMapped).toBe(false);
    const { deep, zenith } = pano.material.uniforms;
    expect(deep.value.g).toBeGreaterThan(zenith.value.g * 1.5);
    expect(deep.value.b).toBeLessThan(zenith.value.b);
    for (const layer of ['bay-panorama', 'bay-illustrations', 'bay-contact-shadows']) {
      expect(surfaces).not.toContain(scene.getObjectByName(layer));
    }
  });

  it('全景与近景可以独立加载，图集就绪前用原几何显示掩体', () => {
    const scene = new Scene();
    const sky = new Texture(), props = new Texture();
    const { ambient } = createWorld(scene, { sky, props });
    const layers = ['bay-panorama', 'bay-illustrations', 'bay-contact-shadows', 'bay-collision'];
    const state = () => layers.map(name => scene.getObjectByName(name)!.visible);
    expect(state()).toEqual([false, false, false, true]);
    sky.image = new DataTexture().image;
    ambient.update(1);
    expect(state()).toEqual([true, false, false, true]);
    props.image = new DataTexture().image;
    ambient.update(2);
    expect(state()).toEqual([true, true, true, false]);
    sky.image = null;
    ambient.update(3);
    expect(state()).toEqual([false, true, true, false]);
  });

  it('退出时随着色器释放两张纹理', () => {
    const scene = new Scene();
    const sky = new Texture(), props = new Texture();
    const skyDispose = vi.spyOn(sky, 'dispose'), sheetDispose = vi.spyOn(props, 'dispose');
    createWorld(scene, { sky, props });
    for (const name of ['bay-panorama', 'bay-illustrations']) {
      const mesh = scene.getObjectByName(name) as Mesh<BufferGeometry, ShaderMaterial>;
      mesh.material.dispose();
    }
    expect(skyDispose).toHaveBeenCalledTimes(1);
    expect(sheetDispose).toHaveBeenCalledTimes(1);
  });
});
