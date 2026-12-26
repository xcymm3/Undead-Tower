import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DataTexture, PerspectiveCamera, Raycaster, Texture, Vector3 } from 'three';
import { BugBatch, BugPlane } from '../../src/game/bugBatch';
import { BugSprites } from '../../src/game/bugSprites';
import { BOSS_SUMMON_BULK, BOSS_SUMMON_SPECIAL, CONFIG, SURVIVAL, ZOMBIE_TYPES, type ZombieKind } from '../../src/game/config';
import { Encounter, type Zombie } from '../../src/game/encounter';
import { ZombieModels } from '../../src/game/zombieAppearance';
import { ZombieField } from '../../src/game/zombies';

function enemy(kind: ZombieKind, id = 0): Zombie {
  const { health, armor } = ZOMBIE_TYPES[kind];
  return { kind, id, x: 2, z: -10, health, maxHealth: health, armorHealth: armor,
    bornAt: 0, downTime: 0, heading: Math.PI, gait: 1, walking: true };
}

describe('虫群的正面与足点', () => {
  it.each([[0, 3, 9], [23, 6, -10], [-16, 2, -28], [2, 5, -10]])(
    '从 (%i, %i, %i) 看向前倾的头部，脚底仍与原落点重合', (x, y, z) => {
      const camera = new Vector3(x, y, z), head = new Vector3(2, 1.5, -9.3), foot = new Vector3(2.2, 0, -10);
      const p = new BugPlane();
      p.face(camera, head, foot);
      const normal = new Vector3().crossVectors(p.right, p.up);
      expect(normal.dot(camera.clone().sub(head).normalize())).toBeCloseTo(1, 8);
      expect(p.right.y).toBe(0);
      const projected = p.origin.clone().addScaledVector(p.right, p.footX).addScaledVector(p.up, p.footY);
      expect(projected.sub(camera).normalize().dot(foot.sub(camera).normalize())).toBeCloseTo(1, 8);
    });
});

describe('虫群显示与命中解耦', () => {
  let e: Encounter, field: ZombieField, bugs: BugSprites, camera: PerspectiveCamera;
  let rig: Texture, effects: Texture;
  beforeEach(() => {
    e = new Encounter('survival');
    rig = new DataTexture();
    effects = new DataTexture();
    bugs = new BugSprites(rig, effects);
    field = new ZombieField(new ZombieModels(bugs));
    camera = new PerspectiveCamera();
    camera.position.set(0, 3, 9);
  });
  afterEach(() => { field.dispose(); field.material.dispose(); });

  function render() {
    field.sync(e);
    bugs.draw(camera);
  }
  function batches(map: Texture) {
    const list: BugBatch[] = [];
    bugs.traverse(obj => { if (obj instanceof BugBatch && obj.material.map === map) list.push(obj); });
    return list;
  }
  const quads = (map: Texture) => batches(map).map(batch => batch.geometry.drawRange.count / 6);

  it('两张图集都可用才切换，已破甲的路障不叠加旧模型，其他怪物保留', () => {
    const image = effects.image;
    effects.image = null;
    const cone = enemy('cone', 1);
    e.zombies = [enemy('normal'), cone, enemy('dancer', 2)];
    render();
    expect(quads(rig)).toEqual([0]);
    const originalCount = field.instanceCount;
    effects.image = image;
    render();
    const mixedCount = field.instanceCount;
    expect(mixedCount).toBeLessThan(originalCount);
    expect(quads(rig)).toEqual([10]);
    e.hit(1, true, cone.armorHealth);
    render();
    expect(field.instanceCount).toBeGreaterThan(0);
    expect(field.instanceCount).toBeLessThan(mixedCount);
    expect(quads(rig)).toEqual([20]);
    expect(quads(effects)).toEqual([0]);
  });

  it('只移动相机即可转向，镜像部件正面朝外，几何不接收射线也不修改敌人', () => {
    const target = enemy('charger');
    e.zombies = [target];
    const before = { ...target };
    field.sync(e);
    for (const z of [9, -28]) {
      camera.position.z = z;
      bugs.draw(camera);
      const geometry = batches(rig)[0].geometry;
      const pos = geometry.getAttribute('position');
      const vertex = (i: number) => new Vector3().fromBufferAttribute(pos, i);
      for (let i = 0; i < geometry.drawRange.count / 6 * 4; i += 4) {
        const a = vertex(i);
        const normal = vertex(i + 1).sub(a).cross(vertex(i + 2).sub(a)).normalize();
        expect(normal.dot(camera.position.clone().sub(a).normalize())).toBeGreaterThan(.97);
      }
      const dir = new Vector3(target.x, 1.6, target.z).sub(camera.position).normalize();
      expect(new Raycaster(camera.position, dir).intersectObject(bugs)).toHaveLength(0);
    }
    expect(target).toEqual(before);
  });

  it('随步相迈步，蓄力、冲锋及打断使用不同特效，重新开局不继承闪光', () => {
    const z = enemy('charger');
    e.zombies = [z];
    render();
    const positions = () => batches(rig)[0].geometry.getAttribute('position').array.slice(0, 12);
    const foot = positions();
    z.gait = 4.5;
    render();
    expect(positions()).not.toEqual(foot);
    z.specialState = 'charging';
    render();
    expect(quads(effects)).toEqual([4]);
    z.specialState = 'windup';
    render();
    expect(quads(effects)).toEqual([3]);
    e.hit(z.id, false, 1);
    render();
    expect(z.specialState).toBe('staggered');
    expect(quads(effects)).toEqual([5]);
    e.zombies = [enemy('normal', z.id)];
    render();
    expect(quads(effects)).toEqual([0]);
    expect(batches(rig)[0].geometry.getAttribute('color').getX(0)).toBe(1);
  });

  it('抵达防线前探舌不会提前扣血，冻结时停止探身', () => {
    const z = enemy('normal');
    e.zombies = [z];
    z.x = SURVIVAL.playerX;
    z.z = SURVIVAL.playerZ - SURVIVAL.breachRadius - .05;
    const health = e.health;
    const tongueHeight = () => {
      render();
      const geometry = batches(rig)[0].geometry;
      const pos = geometry.getAttribute('position');
      const i = (geometry.drawRange.count / 6 - 1) * 4;
      const v = (n: number) => new Vector3().fromBufferAttribute(pos, i + n);
      return v(0).distanceTo(v(3));
    };
    const reaching = tongueHeight();
    e.freeze(z.id, 1);
    const stopped = tongueHeight();
    expect(reaching).toBeGreaterThan(stopped * 1.15);
    expect(e.health).toBe(health);
    expect(e.hitCount).toBe(0);
  });

  it('练习靶复活后恢复原色', () => {
    e.reset('practice', 'easy');
    const z = e.zombies[0];
    render();
    e.hit(z.id, true, z.health);
    render();
    expect(z.health).toBe(0);
    e.update(CONFIG.target.respawn + .05, () => null);
    render();
    expect(z.health).toBe(z.maxHealth);
    expect(batches(rig)[0].geometry.getAttribute('color').getX(0)).toBe(1);
  });

  it('刷满后加上整组首领召唤，同时破甲和击倒也不丢部件，清场后不残留', () => {
    const extra = BOSS_SUMMON_BULK + BOSS_SUMMON_SPECIAL;
    e.zombies = Array.from({ length: SURVIVAL.maxZombies + extra }, (_, id) => enemy('bucket', id));
    render();
    expect(quads(rig)).toEqual([SURVIVAL.maxZombies * 10, extra * 10]);
    for (const z of e.zombies) e.hit(z.id, true, z.health + z.armorHealth);
    render();
    expect(quads(effects)).toEqual([SURVIVAL.maxZombies * 11, extra * 11]);
    for (const batch of [...batches(rig), ...batches(effects)]) {
      expect(batch.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    }
    e.zombies = [];
    render();
    expect(quads(rig)).toEqual([0, 0]);
    expect(quads(effects)).toEqual([0, 0]);
  });
});
