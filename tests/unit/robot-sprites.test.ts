import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DataTexture, PerspectiveCamera, Raycaster, Texture, Vector3 } from 'three';
import { RobotBatch, RobotPlane, fx, parts, type Frame } from '../../src/game/robotBatch';
import { RobotSprites } from '../../src/game/robotSprites';
import { cores } from '../../src/game/robotVariants';
import { robotSeries } from '../../src/game/robotPortrait';
import { BOSS_SUMMON_BULK, BOSS_SUMMON_SPECIAL, CONFIG, SURVIVAL, ZOMBIE_TYPES, type ZombieKind } from '../../src/game/config';
import { Encounter, type Zombie } from '../../src/game/encounter';
import { ZombieModels } from '../../src/game/zombieAppearance';
import { ZombieField } from '../../src/game/zombies';
import { bodyHitsFor, makePose, poseZombie } from '../../src/game/zombieRig';

function enemy(kind: ZombieKind, id = 0): Zombie {
  const { health, armor } = ZOMBIE_TYPES[kind];
  return { kind, id, x: 2, z: -10, health, maxHealth: health, armorHealth: armor,
    bornAt: 0, downTime: 0, heading: Math.PI, gait: 1, walking: true };
}

describe('机器人的正面与足点', () => {
  it.each([[0, 3, 9], [23, 6, -10], [-16, 2, -28], [2, 5, -10]])(
    '从 (%i, %i, %i) 看向前倾的头部，脚底仍与原落点重合', (x, y, z) => {
      const camera = new Vector3(x, y, z), head = new Vector3(2, 1.5, -9.3), foot = new Vector3(2.2, 0, -10);
      const p = new RobotPlane();
      p.face(camera, head, foot);
      const normal = new Vector3().crossVectors(p.right, p.up);
      expect(normal.dot(camera.clone().sub(head).normalize())).toBeCloseTo(1, 8);
      expect(p.right.y).toBe(0);
      const projected = p.origin.clone().addScaledVector(p.right, p.footX).addScaledVector(p.up, p.footY);
      expect(projected.sub(camera).normalize().dot(foot.sub(camera).normalize())).toBeCloseTo(1, 8);
    });
});

describe('机器人显示与命中解耦', () => {
  let e: Encounter, field: ZombieField, robots: RobotSprites, camera: PerspectiveCamera;
  let rig: Texture, effects: Texture, heavy: Texture, elite: Texture;
  beforeEach(() => {
    e = new Encounter('survival');
    rig = new DataTexture();
    effects = new DataTexture();
    heavy = new DataTexture();
    elite = new DataTexture();
    robots = new RobotSprites(rig, effects, [heavy, elite]);
    field = new ZombieField(new ZombieModels(robots));
    camera = new PerspectiveCamera();
    camera.position.set(0, 3, 9);
  });
  afterEach(() => { field.dispose(); field.material.dispose(); });

  function render() {
    field.sync(e);
    robots.draw(camera);
  }
  function batches(map: Texture | null) {
    const list: RobotBatch[] = [];
    robots.traverse(obj => { if (obj instanceof RobotBatch && obj.material.map === map) list.push(obj); });
    return list;
  }
  const quads = (map: Texture | null) => batches(map).map(batch => batch.geometry.drawRange.count / 6);

  function findPart(map: Texture, frame: Frame) {
    const geometry = batches(map)[0].geometry;
    const uv = geometry.getAttribute('uv');
    const [width, height] = map === heavy || map === elite ? [1086, 1448] : [1254, 1254];
    for (let i = 0; i < geometry.drawRange.count / 6 * 4; i += 4) {
      const left = Math.min(uv.getX(i), uv.getX(i + 1));
      if (Math.round(left * width) === frame[0] && Math.round((1 - uv.getY(i)) * height) === frame[3]) return i;
    }
    return -1;
  }

  it.each([
    ['normal', parts.cabin, 239, 246],
    ['bucket', parts.turret, 235, 590],
    ['charger', parts.jet, 237, 1138],
    ...Object.entries(cores).map(([kind, { frame, eye }]) => [kind as ZombieKind, frame, ...eye] as const),
  ] as const)('%s 发光传感器随原头部命中盒运动', (kind, frame, x, y) => {
    const z = enemy(kind);
    const map = { rig, heavy, elite }[robotSeries[kind]];
    e.zombies = [z];
    const head = bodyHitsFor(z).find(part => part.head && !part.armor)!;
    for (const gait of [0, 1, 2.8, 4.5]) {
      z.gait = gait;
      if (kind === 'charger') z.specialState = gait < 2 ? 'windup' : 'charging';
      render();
      const pose = makePose();
      poseZombie(z, e, pose);
      const center = new Vector3().setFromMatrixPosition(pose[head.bone].multiply(head.local));
      const pos = batches(map)[0].geometry.getAttribute('position');
      const index = findPart(map, frame);
      expect(index).toBeGreaterThanOrEqual(0);
      const v = (n: number) => new Vector3().fromBufferAttribute(pos, index + n);
      const pixel = v(0).addScaledVector(v(1).sub(v(0)), (x - frame[0]) / (frame[2] - frame[0]))
        .addScaledVector(v(3).sub(v(0)), (frame[3] - y) / (frame[3] - frame[1]));
      expect(pixel.distanceTo(center)).toBeLessThan(.02);
    }
  });

  it('图集独立加载，缺图时保留可瞄准的机体，破甲后不叠加旧模型', () => {
    const image = heavy.image;
    heavy.image = null;
    const cone = enemy('cone', 1);
    e.zombies = [enemy('normal'), cone, enemy('dancer', 2)];
    render();
    expect(quads(null)).toEqual([6]);
    expect(quads(heavy)).toEqual([0]);
    expect(quads(elite)).toEqual([5]);
    expect(field.instanceCount).toBe(0);
    expect(quads(rig)).toEqual([7]);
    heavy.image = image;
    render();
    expect(quads(heavy)).toEqual([7]);
    expect(quads(null)).toEqual([0]);
    e.hit(1, true, cone.armorHealth);
    render();
    expect(field.instanceCount).toBe(0);
    expect(quads(heavy)).toEqual([0]);
    expect(quads(rig)).toEqual([14]);
    expect(findPart(effects, fx.plate)).toBeGreaterThanOrEqual(0);
  });

  it('节拍主宰仅在半血锁定时展开护盾，普通召唤仍能受击', () => {
    const boss = e.spawnBoss({ x: 0, z: -15 }, 10);
    e.triggerBossSkill();
    render();
    expect(e.zombies).toHaveLength(1 + BOSS_SUMMON_BULK);
    expect(quads(rig)).toEqual([BOSS_SUMMON_BULK * 8]);
    expect(quads(elite)).toEqual([5]);
    expect(findPart(effects, fx.arc)).toBe(-1);
    expect(e.hit(boss.id, true, boss.maxHealth * .6)?.damage).toBe(boss.maxHealth / 2);
    render();
    expect(quads(elite)).toEqual([6]);
    expect(findPart(effects, fx.arc)).toBeGreaterThanOrEqual(0);
    expect(e.hit(boss.id, false, 100)).toBeNull();
  });

  it('轨道狙击机的开火闪光在后坐结束时消失', () => {
    const z = enemy('sniper');
    z.stationary = true;
    z.walking = false;
    z.specialState = 'windup';
    z.specialRemaining = .01;
    e.zombies = [z];
    e.update(.02, () => null);
    render();
    expect(z.specialState).toBe('ready');
    expect(findPart(effects, fx.flare)).toBeGreaterThanOrEqual(0);
    e.update(.2, () => null);
    render();
    expect(findPart(effects, fx.flare)).toBe(-1);
  });

  it.each(['wizard','howler','berserker','sniper'] as const)('%s 的专属特效响应技能状态', kind => {
    const z = enemy(kind);
    e.zombies = [z];
    render();
    expect(quads(effects)).toEqual([0]);
    if (kind === 'wizard' || kind === 'berserker') e.hit(z.id, true, z.health * .6);
    else { z.specialState = 'windup'; z.specialRemaining = .1; }
    e.elapsed += .2;
    render();
    expect(findPart(effects, kind === 'wizard' ? fx.arc : fx.flare)).toBeGreaterThanOrEqual(0);
  });

  it('只移动相机即可转向，镜像部件正面朝外，几何不接收射线也不修改敌人', () => {
    const target = enemy('charger');
    e.zombies = [target];
    const before = { ...target };
    field.sync(e);
    for (const z of [9, -28]) {
      camera.position.z = z;
      robots.draw(camera);
      const geometry = batches(rig)[0].geometry;
      const pos = geometry.getAttribute('position');
      const vertex = (i: number) => new Vector3().fromBufferAttribute(pos, i);
      for (let i = 0; i < geometry.drawRange.count / 6 * 4; i += 4) {
        const a = vertex(i);
        const normal = vertex(i + 1).sub(a).cross(vertex(i + 2).sub(a)).normalize();
        expect(normal.dot(camera.position.clone().sub(a).normalize())).toBeGreaterThan(.97);
      }
      const dir = new Vector3(target.x, 1.6, target.z).sub(camera.position).normalize();
      expect(new Raycaster(camera.position, dir).intersectObject(robots)).toHaveLength(0);
    }
    expect(target).toEqual(before);
  });

  it('双足机行走时抬膝迈步，履带机行进时履带齿滚动', () => {
    const z = enemy('normal');
    e.zombies = [z];
    render();
    const positions = () => batches(rig)[0].geometry.getAttribute('position').array.slice(0, 12);
    const foot = positions();
    z.gait = 4.5;
    render();
    expect(positions()).not.toEqual(foot);
    const tank = enemy('bucket');
    e.zombies = [tank];
    render();
    const tread = () => batches(rig)[0].geometry.getAttribute('uv').array.slice(8, 16);
    const before = tread();
    tank.gait += .4;
    render();
    expect(tread()).not.toEqual(before);
    const moving = tread();
    tank.walking = false;
    e.elapsed += 1;
    render();
    expect(tread()).toEqual(moving);
    e.hit(tank.id, true, tank.armorHealth);
    render();
    expect(findPart(rig, parts.cabin)).toBeGreaterThanOrEqual(0);
    expect(findPart(rig, parts.turret)).toBe(-1);
    expect(findPart(effects, fx.plate)).toBeGreaterThanOrEqual(0);
    expect(robots.armorDiagnostics()).toMatchObject({ active: 1, released: 1 });
    e.elapsed += .6;
    render();
    expect(quads(effects)).toEqual([0]);
    expect(robots.armorDiagnostics()).toMatchObject({ active: 0, released: 1 });
    robots.resetArmorStats();
    expect(robots.armorDiagnostics().released).toBe(0);
  });

  it('涡轮冲锋机蓄力闪光，冲刺扬尘，打断后熄火放电，新一局不继承特效', () => {
    const z = enemy('charger');
    e.zombies = [z];
    z.specialState = 'charging';
    render();
    expect(findPart(effects, fx.dust)).toBeGreaterThanOrEqual(0);
    expect(findPart(effects, fx.flame)).toBeGreaterThanOrEqual(0);
    z.specialState = 'windup';
    render();
    expect(findPart(effects, fx.flare)).toBeGreaterThanOrEqual(0);
    expect(findPart(effects, fx.dust)).toBe(-1);
    e.hit(z.id, false, 1);
    render();
    expect(z.specialState).toBe('staggered');
    expect(findPart(effects, fx.arc)).toBeGreaterThanOrEqual(0);
    expect(findPart(effects, fx.flame)).toBe(-1);
    expect(findPart(effects, fx.flare)).toBe(-1);
    e.zombies = [enemy('normal', z.id)];
    render();
    expect(quads(effects)).toEqual([0]);
    expect(batches(rig)[0].geometry.getAttribute('color').getX(0)).toBe(1);
  });

  it('抵达防线前挥拳不会提前扣血，冻结时停止出拳', () => {
    const z = enemy('normal');
    e.zombies = [z];
    z.x = SURVIVAL.playerX;
    z.z = SURVIVAL.playerZ - SURVIVAL.breachRadius - .05;
    const health = e.health;
    const fistWidth = () => {
      render();
      const geometry = batches(rig)[0].geometry;
      const pos = geometry.getAttribute('position');
      const i = (geometry.drawRange.count / 6 - 1) * 4;
      const v = (n: number) => new Vector3().fromBufferAttribute(pos, i + n);
      return v(0).distanceTo(v(1));
    };
    const reaching = fistWidth();
    e.freeze(z.id, 1);
    const stopped = fistWidth();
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
    expect(quads(rig)).toEqual([SURVIVAL.maxZombies * 8, extra * 8]);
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
