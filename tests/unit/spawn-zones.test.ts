import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Scene } from 'three';
import { SPAWN_ZONES, SpawnDirector, clearOfSpawnExclusions, spawnAtScreenEdge } from '../../src/game/spawn';
import { SURVIVAL } from '../../src/game/config';
import { Encounter } from '../../src/game/encounter';
import { Navigation } from '../../src/game/navigation';
import { spawnEnemy } from '../../src/game/sceneRules';
import { seededRandom } from '../../src/game/geometry';
import { createWorld } from '../../src/game/world';

const player = { x: 0, z: SURVIVAL.playerZ };
const distanceToPlayer = (point: { x: number; z: number }) => Math.hypot(point.x - player.x, point.z - player.z);

describe('刷怪点与玩家的距离', () => {
  it('左侧不再有贴近玩家的固定入口', () => {
    for (const zone of SPAWN_ZONES) {
      if (zone.side) continue;
      if (zone.center!.x >= 0) continue;
      // 检查站前空地（30 米）与西侧滨水广场（25 米）都已移除，剩下的左侧入口都在 40 米开外。
      expect(distanceToPlayer(zone.center!)).toBeGreaterThan(40);
    }
  });

  it('屏幕边缘入口只保留右侧，左侧不再动态生成', () => {
    for (const zone of SPAWN_ZONES) {
      if (zone.side) expect(zone.side).toBe(1);
    }
  });

  it('屏幕边缘入口本身仍落在视野外，不会贴脸刷新', () => {
    const camera = new PerspectiveCamera(61, 1440 / 900, 0.025, 220);
    camera.position.set(0, 4.8, 9);
    camera.rotation.set(-0.105, 0, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    for (const side of [-1, 1] as const) {
      for (const roll of [0, 0.5, 0.999]) {
        expect(distanceToPlayer(spawnAtScreenEdge(camera, () => roll, side))).toBeGreaterThan(20);
      }
    }
  });

  it('相机抬头时屏幕边缘入口不会因射线与地面平行而崩溃', () => {
    const camera = new PerspectiveCamera(61, 1440 / 900, 0.025, 220);
    camera.position.set(0, 4.8, 9);
    camera.rotation.set(0.7, 0, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    for (const roll of [0, 0.5, 0.999]) {
      const point = spawnAtScreenEdge(camera, () => roll, 1);
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.z)).toBe(true);
      expect(distanceToPlayer(point)).toBeGreaterThan(20);
    }
  });

  it('刷怪落点不会压在深圳湾公园导览牌上', () => {
    const nav = new Navigation(createWorld(new Scene()).obstacles);
    const encounter = new Encounter();
    const acceptedZones = new Set<string>();
    expect(clearOfSpawnExclusions({ x: 13.1, z: -13.85 })).toBe(false);
    for (const aspect of [1827 / 1099, 320 / 844]) for (const yaw of [-0.05, 0, 0.05]) {
      const camera = new PerspectiveCamera(61, aspect, 0.025, 220);
      camera.position.set(0, 4.8, 9);
      camera.rotation.set(-0.105, yaw, 0, 'YXZ');
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      const director = new SpawnDirector(seededRandom(0x51ee7 + Math.round(yaw * 1000)));
      for (let i = 0; i < 24; i++) {
        const point = spawnEnemy('bucket', encounter, camera, director, nav, nav);
        if (point) {
          acceptedZones.add(point.spawnZone!);
          expect(clearOfSpawnExclusions(point)).toBe(true);
        }
      }
    }
    expect(acceptedZones.has('east-woods')).toBe(true);
  });
});
