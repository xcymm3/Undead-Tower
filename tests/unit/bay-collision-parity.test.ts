import { describe, expect, it } from 'vitest';
import { DataTexture, PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { BreachSequence } from '../../src/game/breach';
import { CONFIG, SURVIVAL } from '../../src/game/config';
import { visiblePoint } from '../../src/game/sceneRules';
import { StaticCollision } from '../../src/game/staticCollision';
import { createWorld } from '../../src/game/world';

// 从 1aab51b 的 createWorld 读取，单位为米。仅记录寻路占地与最近交点。
const footprints: Record<string, [minX: number, maxX: number, minZ: number, maxZ: number]> = {
  'shore--1--68': [-96, -19, -68, -30],
  'shore--1--5': [-96, -19, -5, 16],
  'shore-1--68': [19, 96, -68, -30],
  'shore-1--5': [19, 96, -5, 16],
  seawall: [-96, 96, -158, -68],
  'palm--13--7': [-13.14, -12.86, -7.155, -6.845],
  'palm-14--11': [13.86, 14.14, -11.155, -10.845],
  'palm-12.4--33': [12.26, 12.54, -33.155, -32.845],
  'palm--13--40': [-13.14, -12.86, -40.155, -39.845],
  'palm--15--54': [-15.14, -14.86, -54.155, -53.845],
  'palm-23--25': [22.86, 23.14, -25.155, -24.845],
  'palm--27--23': [-27.14, -26.86, -23.155, -22.845],
  'palm-32--18': [31.86, 32.14, -18.155, -17.845],
  'palm--36--15': [-36.14, -35.86, -15.155, -14.845],
  'palm--9--63': [-9.14, -8.86, -63.155, -62.845],
  'light--8.8--10': [-8.875, -8.725, -10.085, -9.915],
  'light-10.4--20': [10.325, 10.475, -20.085, -19.915],
  'light--15.6--35': [-15.675, -15.525, -35.085, -34.915],
  'light-11--45': [10.925, 11.075, -45.085, -44.915],
  'light--9--56': [-9.075, -8.925, -56.085, -55.915],
  'light-10--61': [9.925, 10.075, -61.085, -60.915],
  'bench--13': [-13.6, -10.4, -13.425, -12.575],
  'bench--39': [-13.6, -10.4, -39.425, -38.575],
  'bench--51': [-13.6, -10.4, -51.425, -50.575],
  'planter--14--3': [-16, -12, -3.625, -2.375],
  'planter--18--13': [-20.5, -15.5, -13.625, -12.375],
  'planter--16--20': [-17.55, -14.45, -20.625, -19.375],
  'planter--23--20': [-25, -21, -20.625, -19.375],
  'planter-16--19': [14.2, 17.8, -19.625, -18.375],
  'planter-14--43': [12, 16, -43.625, -42.375],
  'planter--12--49': [-13.85, -10.15, -49.625, -48.375],
  'planter-11--58': [9.35, 12.65, -58.625, -57.375],
  station: [-17.95, -9.05, -30.275, -21.61],
  pickup: [8.31448, 12.0204, -21.701703, -16.146081],
  'barrier-near': [-4.929885, -1.070115, -12.600399, -11.399601],
  'barrier-east': [2.562083, 6.437917, -26.655859, -25.344141],
  'barrier-north': [-3.4, .4, -40.45, -39.55],
  'bay-wayfinding': [10.95, 15.25, -14.14, -13.86],
};

type Point = [number, number, number];
const player: Point = [SURVIVAL.playerX, CONFIG.camera.height, SURVIVAL.playerZ];

// 终点放在目标之后。null 表示到终点前没有遮挡。省略起点时由战斗相机发射。
const probes: [label: string, end: Point, distance: number | null, start?: Point][] = [
  ['近路障底座', [-3, .25, -12], 21.223877],
  ['近路障上半部', [-3, .75, -12], 21.294739],
  ['东路障', [4.5, .75, -26], 35.220423],
  ['北路障', [-1.5, .75, -40], 48.899843],
  ['越过近路障', [-3, 1.25, -13], null],
  ['公园指示牌正面', [13.1, 2.1, -14], 26.432870],
  ['公园指示牌背面', [13.1, 2.1, -13], 2.86, [13.1, 2.1, -17]],
  ['公园指示牌支脚', [11.4, .4, -15], .93, [11.4, .4, -13]],
  ['驿站招牌', [-13.5, 1.82, -23.3], 34.786239],
  ['驿站立柱', [-13.5, 1.82, -26], 33.588808],
  ['驿站屋檐，灯管不挡枪', [-13.5, 2.9, -22.4], 33.523235],
  ['皮卡车斗', [10.2, 1, -19], 27.485636],
  ['皮卡驾驶室', [10.2, 2.1, -19], 28.990222],
  ['皮卡车顶', [10.2, 2.6, -19], 28.892527],
  ['棕榈树干', [-13, 2, -7], 20.603261],
  ['路灯杆', [-8.8, 2, -11], .915, [-8.8, 2, -9]],
  ['长凳', [-12, .5, -13], 24.934980],
  ['花池上沿', [16, 0, -19], 2.48, [16, 3, -19]],
  ['花冠不挡枪', [16, 1.25, -21], null, [16, 1.25, -16]],
  ['步道地面', [0, -.5, -18], 24.729996],
  ['骑行道地面', [7.5, -.5, -18], 25.621467],
  ['广场地面', [15, -.5, -10], 22.489781],
  ['海岸护栏', [20, .65, -40], 1.6325, [17, .65, -40]],
  ['平台地板', [0, 1.5, 4.8], 3.585178],
  ['平台扶手', [0, 2, 3.4], 4.058463],
  ['撤离区围墙', [0, 2, 60], 14.7, [0, 2, 31]],
  ['远岸上空', [0, 4.8, -160], null],
];

function battleCamera() {
  const camera = new PerspectiveCamera(CONFIG.camera.fov, 16 / 9, .025, 220);
  camera.position.set(...player);
  camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
  camera.updateMatrixWorld();
  return camera;
}

describe('深圳湾地图碰撞基准', () => {
  const scene = new Scene();
  const { obstacles, surfaces } = createWorld(scene, { sky: new DataTexture(), props: new DataTexture() });
  scene.updateMatrixWorld(true);
  const collision = new StaticCollision(surfaces);

  it('沿用全部导航障碍的地面边界，允许顺序变化', () => {
    expect(scene.getObjectByName('bay-collision')?.visible).toBe(false);
    expect(obstacles.map(o => o.id).sort()).toEqual(Object.keys(footprints).sort());
    for (const o of obstacles) {
      const bounds = [o.minX, o.maxX, o.minZ, o.maxZ];
      bounds.forEach((value, i) => expect(value, o.id).toBeCloseTo(footprints[o.id][i], 3));
    }
  });

  it.each(probes)('%s 的战斗与回放射线返回相同的原版遮挡结果', (_, end, distance, start = player) => {
    const origin = new Vector3(...start), target = new Vector3(...end);
    // 与 StaticCollision.blocked 一样排除目标自身附近的最后 10 厘米。
    const ray = new Raycaster(origin, target.clone().sub(origin).normalize(), .025, target.distanceTo(origin) - .1);
    const live = ray.intersectObjects(surfaces, false)[0];
    const replay = collision.intersections(ray)[0];
    for (const hit of [live, replay]) {
      if (distance === null) expect(hit).toBeUndefined();
      else expect(hit?.distance).toBeCloseTo(distance, 3);
    }
    expect(collision.blocked(origin, target)).toBe(distance !== null);
  });

  it('瞄准视线越过矮路障，仍被指示牌、驿站和皮卡阻挡', () => {
    const camera = battleCamera();
    const sees = (x: number, z: number) => visiblePoint(camera, { x, z }, 1, collision.blocked);
    expect(sees(-3, -13)).toBe(true);
    expect(sees(0, -56)).toBe(true);
    expect(sees(13.1, -15)).toBe(false);
    expect(sees(-13.5, -26)).toBe(false);
    expect(sees(10.2, -19)).toBe(false);
  });

  it.each([
    [0, 1, 0, 3.1, 5.2],
    [4.8, 2.6, 2.28, 4.2, 5.96],
    [-4.8, 2.6, -2.28, 4.2, 5.96],
  ])('敌人从 (%s, %s) 突破时，失守镜头仍能避开平台和扶手', (x, z, cx, cy, cz) => {
    const sequence = new BreachSequence(), camera = battleCamera();
    sequence.begin(camera, { id: 1, kind: 'normal', x, z, health: 100, maxHealth: 100,
      armorHealth: 0, bornAt: 0, downTime: 0 }, surfaces);
    sequence.update(camera, .8);
    expect(camera.position.distanceTo(new Vector3(cx, cy, cz))).toBeLessThan(.001);
  });
});
