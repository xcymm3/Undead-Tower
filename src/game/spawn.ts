import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { SURVIVAL } from './config';
import type { Position, SpawnPosition } from './encounter';

export interface EdgeSpawnOptions {
  /** 射线在画面上的横向 NDC 位置；越大越靠屏幕右缘。 */
  ndcX: number;
  /** 当前相机到出生点的距离范围。 */
  depthMin: number;
  depthSpan: number;
}

interface SpawnZone { id: string; label: string; center?: Position; spread?: Position; side?: -1 | 1; edge?: EdgeSpawnOptions; }

// 六个出生区域轮换；这里只选入口，实际移动由障碍导航决定，不指定随机终点。
// 检查站前空地（x=-11）与西侧滨水广场（屏幕左缘，距玩家仅 25 米）都会把僵尸直接放到脸上，已移除。
// 东侧边缘入口在默认宽屏视角下会与“深圳湾公园”导览牌重合，因此改用更深的右侧落点。
export const SPAWN_ZONES: readonly SpawnZone[] = [
  { id: 'north-road', label: '远端公路', center: { x: 1.4, z: -58 }, spread: { x: 0.25, z: 3 } },
  { id: 'west-road', label: '公路左侧', center: { x: -5.9, z: -47 }, spread: { x: 0.3, z: 2 } },
  { id: 'east-road', label: '公路右侧', center: { x: 7.25, z: -34 }, spread: { x: 0.15, z: 1.5 } },
  { id: 'checkpoint-passage', label: '检查站通道', center: { x: -7.2, z: -34 }, spread: { x: 0.3, z: 1.5 } },
  { id: 'fence-path', label: '围栏通路', center: { x: 13.6, z: -28 }, spread: { x: 0.2, z: 2 } },
  { id: 'east-woods', label: '东侧滨水广场', side: 1, edge: { ndcX: 0.45, depthMin: 33, depthSpan: 7 } },
];

/** 不允许刷在地标体积周围；导览牌下方没有地面通行空间，僵尸出现会像卡在牌子里面。 */
export const SPAWN_EXCLUSIONS = [
  { id: 'bay-wayfinding', x: 13.1, z: -14, radius: 5.2 },
] as const;

export function clearOfSpawnExclusions(point: Position) {
  return SPAWN_EXCLUSIONS.every(zone => Math.hypot(point.x - zone.x, point.z - zone.z) >= zone.radius);
}

const DEFAULT_EDGE: EdgeSpawnOptions = { ndcX: 0.55, depthMin: 22, depthSpan: 8 };

export function spawnAtScreenEdge(camera: PerspectiveCamera, random: () => number = Math.random, side?: -1 | 1, edge: EdgeSpawnOptions = DEFAULT_EDGE) {
  const depth = edge.depthMin + random() * edge.depthSpan;
  const center = new Vector3(0, 1, SURVIVAL.playerZ - depth).project(camera);
  const ray = new Raycaster();
  const raySide = side ?? (random() < 0.5 ? -1 : 1);
  // 固定视角下保留绕树和镜头阻尼的余量，避免边缘出生后整条路径离屏。
  ray.setFromCamera(new Vector2(raySide * edge.ndcX, center.y), camera);
  const point = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -1), new Vector3());
  if (!point) {
    // 开局回望演出时相机可能抬头，屏幕边缘射线与地面平行或朝天，intersectPlane 返回 null。
    // 这里退回玩家正前方的固定边缘入口，保证刷怪链路拿到的永远是有限坐标。
    const offset = 13 + random() * 4;
    return { x: raySide * offset, z: SURVIVAL.playerZ - depth };
  }
  return { x: point.x, z: point.z };
}

/** 每轮洗牌后轮流使用各区域，防止纯随机连续遗漏正面刷新点。 */
export class SpawnDirector {
  private remaining: SpawnZone[] = [];
  private projection = new Vector3();

  constructor(private random: () => number = Math.random) {}

  reset() { this.remaining = []; }

  private inView(position: Position, camera: PerspectiveCamera) {
    this.projection.set(position.x, 1, position.z).project(camera);
    return Math.abs(this.projection.x) < 0.92 && Math.abs(this.projection.y) < 0.9 && this.projection.z < 1;
  }

  next(camera: PerspectiveCamera): SpawnPosition {
    for (let attempt = 0; attempt < SPAWN_ZONES.length; attempt++) {
      if (!this.remaining.length) {
        this.remaining = [...SPAWN_ZONES];
        for (let i = this.remaining.length - 1; i > 0; i--) {
          const j = Math.floor(this.random() * (i + 1));
          [this.remaining[i], this.remaining[j]] = [this.remaining[j], this.remaining[i]];
        }
      }
      const zone = this.remaining.pop()!;
      if (zone.side) return { ...spawnAtScreenEdge(camera, this.random, zone.side, zone.edge), spawnZone: zone.id };
      const position = {
        x: zone.center!.x + (this.random() * 2 - 1) * zone.spread!.x,
        z: zone.center!.z + (this.random() * 2 - 1) * zone.spread!.z,
      };
      // 窄窗口跳过视野外的固定区域，保留可看见的正面入口和适配屏幕的林地入口。
      if (this.inView(position, camera)) {
        return { ...position, spawnZone: zone.id };
      }
    }
    const road = SPAWN_ZONES[0];
    return { ...road.center!, spawnZone: road.id };
  }
}
