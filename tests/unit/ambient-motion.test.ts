import { describe, expect, it } from 'vitest';
import { BufferGeometry, DataTexture, Mesh, Raycaster, Scene, ShaderMaterial, Vector3 } from 'three';
import { createWorld } from '../../src/game/world';
import { BayProps } from '../../src/game/bayProps';

describe('漫画海湾动效', () => {
  it('只有近景图集接收时间，时间轴可随回放重置', () => {
    const scene = new Scene();
    const { ambient } = createWorld(scene, { sky: new DataTexture(), props: new DataTexture() });
    const layer = scene.getObjectByName('bay-illustrations') as Mesh<BufferGeometry, ShaderMaterial>;
    const timed = new Set<ShaderMaterial>();
    scene.traverse(object => {
      if (object instanceof Mesh && object.material instanceof ShaderMaterial &&
        'uTime' in object.material.uniforms) timed.add(object.material);
    });
    expect([...timed]).toEqual([layer.material]);
    for (const time of [0, 2.5, 0]) {
      ambient.update(time);
      expect(layer.material.uniforms.uTime.value).toBe(time);
    }
  });

  it('固定树根与花丛底部，只有传送门使用脉冲亮度，硬质掩体保持静止', () => {
    for (const kind of ['palm', 'flowers', 'portal', 'barrier', 'truck', 'aquarium', 'lamp', 'poster', 'bench'] as const) {
      const batch = new BayProps();
      batch.place(kind, 0, -12, 4, 3);
      const { geometry } = batch.build(new Scene(), new DataTexture()).props;
      const position = geometry.getAttribute('position'), motion = geometry.getAttribute('motion');
      expect(motion.count).toEqual(position.count);
      for (let i = 0; i < motion.count; i++) {
        const moves = (kind === 'palm' || kind === 'flowers') && position.getY(i) > 0;
        expect(motion.getX(i) > 0, kind).toBe(moves);
        expect(motion.getZ(i), kind).toBe(kind === 'portal' ? 1 : 0);
      }
    }
  });

  it('侧翼路面比横向广场低两厘米，避免重叠处的地砖闪烁', () => {
    const scene = new Scene();
    const { surfaces } = createWorld(scene);
    scene.updateMatrixWorld(true);
    const down = (x: number, z: number) => new Raycaster(new Vector3(x, 2, z), new Vector3(0,-1,0))
      .intersectObjects(surfaces, false).map(hit => hit.point.y);
    for (const x of [-25, 25]) {
      const levels = down(x, -21);
      expect(levels[0]).toBeCloseTo(-.01, 4);
      expect(levels.at(-1)).toBeCloseTo(-.03, 4);
      expect(down(x, -3)[0]).toBeCloseTo(-.03, 4);
    }
  });
});
