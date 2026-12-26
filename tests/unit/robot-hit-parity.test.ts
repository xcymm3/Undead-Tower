import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DataTexture, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { RobotSprites } from '../../src/game/robotSprites';
import { ZombieModels } from '../../src/game/zombieAppearance';
import { fieldOfView } from '../../src/game/aim';
import { BreachSequence } from '../../src/game/breach';
import { CONFIG, ENEMY_RULES, SURVIVAL, ZOMBIE_TYPES, zombieScale, type ZombieKind } from '../../src/game/config';
import { Encounter, SUMMON_RISE_TIME, type Zombie } from '../../src/game/encounter';
import { ZombieField } from '../../src/game/zombies';

// 基准来自 edd047c 的 ZombieField，另八种机型在 60855bd 上按同组输入补测（米）。
// 比较到厘米精度，独立于外观素材、网格编号、批次顺序和着色器。
const eye = new Vector3(SURVIVAL.playerX, CONFIG.camera.height, SURVIVAL.playerZ);
const towards = (height: number, z = -11, from = eye) =>
  new Raycaster(from, new Vector3(0, height, z).sub(from).normalize(), .025, CONFIG.weapon.range);

function enemy(kind: ZombieKind, id = 1, x = 0, z = -11): Zombie {
  const { health, armor } = ZOMBIE_TYPES[kind];
  return { id, kind, x, z, health, maxHealth: health, armorHealth: armor, bornAt: 0, downTime: 0,
    walking: true, gait: 1.2, specialState: 'ready' };
}

function view(aspect = 16 / 9, yaw = 0) {
  const camera = new PerspectiveCamera(fieldOfView(CONFIG.camera.fov, aspect, aspect < 1), aspect, .025, 220);
  camera.position.copy(eye);
  camera.rotation.set(CONFIG.camera.pitch, yaw, 0, 'YXZ');
  camera.updateMatrixWorld();
  return camera;
}

describe.each([false, true])('旧版射线基准对照，启用 2D 机器人 = %s', enabled => {
  let encounter: Encounter, field: ZombieField;
  let robots: RobotSprites | undefined;
  beforeEach(() => {
    encounter = new Encounter();
    encounter.reset('survival', 'hard');
    robots = enabled ? new RobotSprites(new DataTexture(), new DataTexture(), [new DataTexture(), new DataTexture()]) : undefined;
    field = new ZombieField(new ZombieModels(robots));
  });
  afterEach(() => { field.dispose(); field.material.dispose(); });

  function check(ray: Raycaster, ...expected: [id: number, part: 'head' | 'body', distance: number][]) {
    robots?.draw(view());
    const hits = ray.intersectObject(field);
    expect(hits).toHaveLength(expected.length);
    expected.forEach(([id, part, distance], i) => {
      expect(field.decode(hits[i])).toEqual({ id, head: part === 'head' });
      expect(hits[i].distance).toBeCloseTo(distance, 2);
    });
  }

  it.each([
    ['normal', 19.917, 20.083, 18.750],
    ['cone', 19.765, 19.984, 18.599],
    ['bucket', 19.650, 19.984, 18.486],
    ['football', 19.677, 19.984, 18.512],
    ['giant', 18.893, 19.199, 17.779],
    ['wizard', 19.917, 20.042, 18.750],
    ['charger', 19.705, 19.885, 18.541],
    ['howler', 19.917, 19.974, 18.750],
    ['berserker', 19.765, 19.984, 18.599],
    ['sniper', 19.917, 20.062, 18.750],
    ['dancer', 19.118, 19.362, 18.002],
  ] as const)('%s 行进时相机和枪口射线保持原命中距离', (kind, head, body, muzzleHead) => {
    encounter.zombies = [enemy(kind)];
    const muzzle = view().localToWorld(new Vector3(.38, -.32, -1.16));
    const headY = 1.83 * zombieScale(kind), bodyY = 1.18 * zombieScale(kind);
    field.sync(encounter);
    check(towards(headY), [1, 'head', head]);
    check(towards(bodyY), [1, 'body', body]);
    check(towards(headY, -11, muzzle), [1, 'head', muzzleHead]);
    field.syncCollision(encounter);
    check(towards(headY), [1, 'head', head]);
    check(towards(bodyY), [1, 'body', body]);
    check(towards(headY, -11, muzzle), [1, 'head', muzzleHead]);
  });

  it('破甲瞬间仍能取到原护甲位置，下一帧只保留普通种的命中范围', () => {
    const target = enemy('bucket');
    encounter.zombies = [target];
    field.sync(encounter);
    check(towards(2.28), [1, 'head', 19.573]);
    expect(encounter.hit(1, true, target.armorHealth)).toMatchObject({ armorHit: 'bucket', armorBroken: true, killed: false });
    expect(target.kind).toBe('normal');
    const byHeight = field.captureArmor(1, 'bucket')
      .map(p => new Vector3().setFromMatrixPosition(p.matrix))
      .sort((a, b) => a.y - b.y);
    expect(byHeight).toHaveLength(5);
    // 用最低、中间、最高三处定位护甲，不依赖碎片遍历的顺序。
    for (const [index, x, y, z] of [[0, 0, 1.971, -10.768], [2, .018, 2.239, -10.736], [4, .034, 2.496, -10.704]]) {
      expect(byHeight[index].distanceTo(new Vector3(x, y, z))).toBeLessThan(.005);
    }
    field.sync(encounter);
    check(towards(2.28));
    check(towards(1.83), [1, 'head', 19.917]);
  });

  it('涡轮冲锋机蓄力被命中后进入硬直，头部随姿势前移', () => {
    const target = enemy('charger');
    encounter.zombies = [target];
    encounter.update(ENEMY_RULES.charger.windup / 2, () => null);
    expect(target.specialState).toBe('windup');
    field.sync(encounter);
    check(towards(1.83), [1, 'head', 20.390]);
    check(towards(1.18), [1, 'body', 20.319]);
    encounter.hit(1, false);
    expect(target.specialState).toBe('staggered');
    field.sync(encounter);
    check(towards(1.83), [1, 'head', 19.992]);
    check(towards(1.18), [1, 'body', 20.035]);
  });

  it('完整蓄力后按冲锋速度前进，命中跟随前倾姿势', () => {
    const target = enemy('charger');
    encounter.zombies = [target];
    encounter.update(ENEMY_RULES.charger.windup + .25, () => null);
    expect(target.specialState).toBe('charging');
    expect(target.z).toBeCloseTo(-9.53);
    field.sync(encounter);
    check(towards(1.83, target.z), [1, 'head', 17.911]);
    check(towards(1.18, target.z), [1, 'body', 18.102]);
  });

  it('冻结保留命中，召唤出土时头部判定随本体下移', () => {
    const target = enemy('normal');
    encounter.zombies = [target];
    encounter.freeze(1, 1);
    encounter.update(.25, () => null);
    expect(target.z).toBe(-11);
    field.sync(encounter);
    check(towards(1.83), [1, 'head', 19.946]);
    check(towards(1.18), [1, 'body', 20.101]);
    encounter.zombies = [{ ...enemy('bucket'), riseRemaining: SUMMON_RISE_TIME / 2 }];
    field.sync(encounter);
    check(towards(1.83));
    check(towards(.63), [1, 'head', 19.851]);
  });

  it('横屏偏航与竖屏扩展视野分别使用原版屏幕坐标命中侧方目标', () => {
    encounter.zombies = [enemy('charger', 1, 4)];
    field.sync(encounter);
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(.15, -.07), view(16 / 9, -.04));
    check(ray, [1, 'head', 20.096]);
    ray.setFromCamera(new Vector2(.223, -.047), view(9 / 16));
    check(ray, [1, 'body', 20.273]);
  });

  it('失守镜头推进后仍用突破者的攻击姿势判定', () => {
    const target = enemy('normal', 1, 0, 1);
    encounter.zombies = [target];
    encounter.failed = true;
    encounter.breachedId = target.id;
    const camera = view(), sequence = new BreachSequence(), ray = new Raycaster();
    sequence.begin(camera, target);
    sequence.update(camera, .8);
    field.sync(encounter, sequence.progress);
    ray.setFromCamera(new Vector2(0, .2), camera);
    check(ray, [1, 'head', 3.998]);
  });

  it('混合队列按距离返回各目标最近命中，死亡目标不挡住后排', () => {
    encounter.zombies = [enemy('dancer', 4, 0, -20), enemy('charger', 3, 0, -15),
      enemy('bucket', 2), enemy('normal', 1, 0, -7)];
    field.sync(encounter);
    const ray = new Raycaster(new Vector3(0, 1.83, 9), new Vector3(0, 0, -1));
    check(ray, [1, 'head', 15.702], [2, 'head', 19.441], [3, 'head', 23.497], [4, 'body', 28.378]);
    encounter.hit(1, true);
    field.sync(encounter);
    ray.far = 22;
    check(ray, [2, 'head', 19.441]);
  });
});
