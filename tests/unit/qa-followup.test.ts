import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector2, Vector3,
} from 'three';
import { GameAudio } from '../../src/game/audio';
import { stormPitch } from '../../src/game/combat';
import { Game } from '../../src/game/Game';
import { Encounter } from '../../src/game/encounter';
import { ZombieField } from '../../src/game/zombies';
import { Arsenal } from '../../src/game/arsenal';
import { CONFIG, zombieScale } from '../../src/game/config';

afterEach(() => vi.unstubAllGlobals());

/** 与 audio.test.ts 相同的最小 AudioContext 替身。 */
function fakeAudio() {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  const makeNode = () => ({
    onended: null as (() => void) | null,
    buffer: null as unknown,
    playbackRate: { value: 1 },
    gain: { value: 0, setValueAtTime(v: number) { this.value = v; }, exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() },
    frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn((target: unknown) => target), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(),
  });
  vi.stubGlobal('AudioContext', class {
    state = 'running'; currentTime = 0; sampleRate = 100; destination = {};
    createGain = makeNode; createOscillator = makeNode; createBiquadFilter = makeNode; createBufferSource = makeNode;
    createBuffer(_c: number, length: number, rate: number) {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples, duration: length / rate };
    }
    close() { return Promise.resolve(); }
  });
  return new GameAudio();
}

describe('验收补齐：音频调用参数', () => {
  it('枪声的 pitch 会被逐个记录，静音时也保留，供狂风骤雨递增校验', () => {
    const audio = fakeAudio(); audio.unlock();
    audio.clearProbes();
    audio.shot('p90', 1);
    audio.shot('p90', 1.08);
    audio.shot('p90', 1.16);
    expect(audio.diagnostics().shotPitches).toEqual([1, 1.08, 1.16]);
    // 音高递增来自真实公式，且在 2.2 倍封顶。
    const series = [0, 1, 2, 3, 8, 999].map(hits => stormPitch(1, hits));
    expect(series.every((value, i) => i === 0 || value >= series[i - 1])).toBe(true);
    expect(series[5]).toBeCloseTo(2.2);
    expect(stormPitch(0, 10)).toBe(1);
    audio.dispose();
  });

  it('咔哒声每次调用都计数，与是否真的出声无关（采集环境静音时也能核对）', () => {
    const audio = fakeAudio(); audio.unlock();
    audio.clearProbes();
    audio.click(); audio.click();
    expect(audio.diagnostics().clickCalls).toBe(2);
    audio.enabled = false;
    audio.click();
    expect(audio.diagnostics().clickCalls).toBe(3);
    expect(audio.diagnostics().clickCues).toBe(2); // 静音那次没有真正发声
    audio.dispose();
  });
});

describe('验收补齐：准星投影到真实射线命中', () => {
  it('把准星设成僵尸头部的屏幕投影后，updateAim 射线会命中这只僵尸', () => {
    const camera = new PerspectiveCamera(CONFIG.camera.fov, 1440 / 900, .025, 220);
    camera.position.set(0, CONFIG.camera.height, 9);
    camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
    const root = new Group(), muzzle = new Group();
    muzzle.position.z = -.5; root.add(muzzle); camera.add(root);
    const encounter = new Encounter(); encounter.reset('survival', 'hard');
    encounter.zombies = [{ id: 9999, kind: 'normal', health: 200000, maxHealth: 200000,
      armorHealth: 0, x: 0, z: -13, bornAt: 0, downTime: 0 }];
    const field = new ZombieField(), arsenal = new Arsenal();
    const wall = new Mesh(new BoxGeometry(1, 6, .3), new MeshBasicMaterial());
    wall.position.set(9, 3, -5); wall.updateMatrixWorld(true);
    const fixture = {
      camera, encounter, zombieField: field, arsenal, selectedWeapon: 'rifle', skill: { active: false },
      world: { surfaces: [wall] }, host: { style: { setProperty: vi.fn() }, dataset: {} as Record<string, string> },
      weapon: { root, muzzle, offhand: new Group(), animate: vi.fn(), setBarrage: vi.fn(), animateExtra: vi.fn(),
        extraLeft: new Group(), extraRight: new Group(), extraLeftMuzzle: new Group(), extraRightMuzzle: new Group() },
      width: 1440, height: 900, view: new Vector2(), aim: new Vector2(),
      aimPoint: new Vector3(), raycaster: new Raycaster(), phase: 'playing', lockedId: null as number | null,
      lockFrames: 0, recoil: 0, assistEnabled: false,
    };
    const game = Object.assign(Object.create(Game.prototype), fixture) as typeof fixture & { updateAim(): void };
    try {
      field.sync(encounter); camera.updateMatrixWorld(true);
      const head = new Vector3(0, 1.83 * zombieScale('normal'), -13);
      const ndc = head.clone().project(camera);
      game.aim.set(ndc.x, ndc.y);
      game.updateAim();
      expect(game.aimPoint.distanceTo(head)).toBeLessThan(2);
      // 从枪口沿这个方向射线，确实能打到这只僵尸（这就是连续混战能命中的原因）。
      camera.updateMatrixWorld(true);
      const origin = muzzle.getWorldPosition(new Vector3());
      const hits = new Raycaster(origin, head.clone().sub(origin).normalize(), .025, 180)
        .intersectObject(field, false);
      expect(field.decode(hits[0])?.id).toBe(9999);
      // 手写 aimPoint 会在帧循环里被 updateAim 覆盖，这是上一轮混战 0 命中的原因。
      game.aimPoint.set(500, 500, 500);
      game.updateAim();
      expect(game.aimPoint.distanceTo(head)).toBeLessThan(2);
    } finally {
      field.dispose(); (field.material as MeshBasicMaterial).dispose();
      wall.geometry.dispose(); wall.material.dispose();
    }
  });
});
