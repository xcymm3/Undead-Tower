import { describe, expect, it } from 'vitest';
import { BoxGeometry, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { SURVIVAL, ZOMBIE_KINDS, ZOMBIE_TYPES, type ZombieKind } from '../../src/game/config';
import { Encounter, SUMMON_RISE_TIME, type Zombie } from '../../src/game/encounter';
import type { ZombieAppearance } from '../../src/game/zombieAppearance';
import { pieces } from '../../src/game/zombieRig';
import { ZombieField } from '../../src/game/zombies';

function actor(id: number, x: number, kind: ZombieKind = 'normal'): Zombie {
  const { health, armor } = ZOMBIE_TYPES[kind];
  return { id, x, z: 0, kind, health, maxHealth: health, armorHealth: armor, bornAt: 0, downTime: 0 };
}

const ray = (x: number, y = 1.83) => new Raycaster(new Vector3(x, y, 10), new Vector3(0, 0, -1));

describe('敌人外观与骨骼命中', () => {
  it('替换为宽大的透明画片后，空白边缘不挡枪，墙体仍按原始命中距离遮挡敌人', () => {
    const encounter = new Encounter();
    encounter.zombies = [actor(1, 0, 'bucket')];
    // 画片故意向前突出到墙前，射线仍应命中墙后的骨骼。
    const plane = new PlaneGeometry(8, 6).translate(0, 1, 3);
    const appearance: ZombieAppearance = {
      geometries: [plane], maxParts: 1, material: new MeshBasicMaterial({ transparent: true }),
      sync(batch, e, poses) {
        const pose = poses.get(e.zombies[0].id)!;
        batch.setMatrixAt(batch.addInstance(0), pose[7]);
      },
    };
    const original = new ZombieField(), flat = new ZombieField(appearance);
    const wall = new Mesh(new BoxGeometry(4, 5, .1), new MeshBasicMaterial());
    wall.position.z = 1.5;
    wall.updateMatrixWorld();
    try {
      original.sync(encounter);
      flat.sync(encounter);
      expect(flat.instanceCount).toBe(1);
      expect(flat.sortObjects).toBe(true);
      expect(ray(1.4).intersectObject(flat)).toHaveLength(0);
      expect(ray(0).intersectObjects([flat, wall], false)[0].object).toBe(wall);
      for (const y of [1.15, 1.83, 2.21]) {
        const hit = ray(0, y).intersectObject(flat)[0];
        expect(flat.decode(hit)).toEqual({ id: 1, head: y > 1.5 });
        expect(hit.distance).toBe(ray(0, y).intersectObject(original)[0].distance);
      }
      expect(flat.captureArmor(1, 'bucket')).toEqual(original.captureArmor(1, 'bucket'));
    } finally {
      for (const field of [original, flat]) { field.dispose(); field.material.dispose(); }
      plane.dispose(); wall.geometry.dispose(); wall.material.dispose();
    }
  });

  it('出土偏移同步到可见部件与命中盒，回放跳帧按需采样且不覆盖渲染批次', () => {
    const encounter = new Encounter();
    const first = actor(7, 0), second = actor(8, 4);
    encounter.zombies = [first, second];
    const field = new ZombieField();
    try {
      first.riseRemaining = SUMMON_RISE_TIME / 2;
      field.sync(encounter);
      const before = field.getMatrixAt(0, new Matrix4());
      expect(ray(0).intersectObject(field)).toHaveLength(0);
      expect(field.decode(ray(0, .63).intersectObject(field)[0])).toEqual({ id: 7, head: true });

      first.riseRemaining = 0;
      second.x = -4;
      encounter.zombies.reverse();
      field.syncCollision(encounter);
      expect(field.decode(ray(-4).intersectObject(field)[0])).toEqual({ id: 8, head: true });
      expect(field.decode(ray(0).intersectObject(field)[0])).toEqual({ id: 7, head: true });
      expect(field.getMatrixAt(0, new Matrix4())).toEqual(before);
      field.sync(encounter);
      expect(field.getMatrixAt(0, new Matrix4()).elements[13] - before.elements[13]).toBeCloseTo(1.2);
      expect(ray(4).intersectObject(field)).toHaveLength(0);
    } finally { field.dispose(); field.material.dispose(); }
  });

  it('满员混合敌群共用一个批次，换装或清场不遗留旧实例', () => {
    const encounter = new Encounter(), field = new ZombieField();
    try {
      encounter.zombies = Array.from({ length: SURVIVAL.maxZombies }, (_, id) =>
        actor(id, id * 3, ZOMBIE_KINDS[id % ZOMBIE_KINDS.length]));
      for (const delay of [0, 1, 0]) {
        for (const z of encounter.zombies) z.slowRemaining = delay;
        field.sync(encounter);
        expect(field.instanceCount).toBe(encounter.zombies.reduce((n, z) => n + pieces(z).length, 0));
        expect(field.children).toHaveLength(0);
      }
      encounter.zombies = [];
      field.sync(encounter);
      expect(field.instanceCount).toBe(0);
      expect(ray(0).intersectObject(field)).toHaveLength(0);
    } finally { field.dispose(); field.material.dispose(); }
  });
});
