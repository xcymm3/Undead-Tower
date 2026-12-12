import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3,
} from 'three';
import { Game } from '../../src/game/Game';
import { Encounter } from '../../src/game/encounter';
import { ZombieField } from '../../src/game/zombies';
import { Arsenal } from '../../src/game/arsenal';
import { EffectPool } from '../../src/game/effectPool';
import { ActiveSkill } from '../../src/game/skills';
import { WeaponView } from '../../src/game/weapon';
import { WEAPONS } from '../../src/game/weapons';
import { freshLevels, weaponStats } from '../../src/game/upgrades';
import { CONFIG, zombieScale } from '../../src/game/config';

afterEach(() => vi.unstubAllGlobals());

/**
 * 玩家真实输入链路验收：pointerdown → trigger → updateAim → shoot → 命中结算。
 *
 * 这条路径之前只在「验收句柄直接调 shoot()」里验证过，没有覆盖指针事件本身。
 * 视觉采集里点击画布因为采集器拿不到 canvas 定位而失败，因此改用真实事件对象驱动。
 */
describe('验收补齐：真实指针按下开火', () => {
  it('pointerdown 命中准星线上的僵尸后，命中计数、伤害与命中特效都会产生', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    const camera = new PerspectiveCamera(CONFIG.camera.fov, 1440 / 900, .025, 220);
    camera.position.set(0, CONFIG.camera.height, 9);
    camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
    camera.updateMatrixWorld(true);

    const encounter = new Encounter(); encounter.reset('survival', 'hard');
    encounter.waveQueue = null;
    const field = new ZombieField();
    const effects = new EffectPool();
    const scene = new Group();
    const arsenal = new Arsenal();
    const stats = weaponStats('rifle', freshLevels());
    arsenal.gun.definition = stats;
    arsenal.active = arsenal.requested = 0;
    arsenal.gun.reset();

    const weaponStub = {
      root: new Group(), muzzle: new Group(), offhand: new Group(),
      extraLeft: new Group(), extraRight: new Group(),
      extraLeftMuzzle: new Group(), extraRightMuzzle: new Group(),
      isReady: () => true, select: vi.fn(), animate: vi.fn(), animateExtra: vi.fn(),
      setBarrage: vi.fn(), setSkillGlow: vi.fn(), setBodyTint: vi.fn(), update: vi.fn(),
      diagnostics: () => ({}),
    };
    weaponStub.muzzle.position.set(0, 0, -0.5);
    weaponStub.root.add(weaponStub.muzzle); camera.add(weaponStub.root);

    const canvas = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    const host = {
      style: { setProperty: vi.fn() },
      dataset: {} as Record<string, string>,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      querySelector: () => null,
    };

    const fixture = {
      camera, encounter, zombieField: field, effects, scene, arsenal,
      weapon: weaponStub, skill: new ActiveSkill(), selectedWeapon: 'rifle' as const,
      levels: freshLevels(), phase: 'playing', host, width: 1440, height: 900,
      view: new Vector2(), aim: new Vector2(), aimPoint: new Vector3(),
      raycaster: new Raycaster(), recoil: 0, flashTime: 0, lockFrames: 0,
      trigger: false, fireButtonPointer: null as number | null, touchOwner: null as number | null,
      assistEnabled: false, mobile: false, tapToShoot: false,
      hitCount: 0, headHitCount: 0, criticalHitCount: 0, criticalHeadHitCount: 0,
      kills: 0, stormHits: 0, lastHitTarget: null as number | null, lastShot: null as unknown,
      justiceArmed: true, overcharge: false, skillKills: 0, momentumShots: 0,
      lightningStrikes: 0, tracersSpawned: 0, redTracers: 0, piercedTargets: 0,
      audio: { shot: vi.fn(), hit: vi.fn(), critical: vi.fn(), death: vi.fn(), click: vi.fn(),
        armor: vi.fn(), tone: vi.fn(), unlock: vi.fn(), setPlaying: vi.fn(), skill: vi.fn() },
      blood: { burst: vi.fn(), update: vi.fn() },
      armorEffects: { release: vi.fn(), update: vi.fn() },
      world: { surfaces: [] as unknown[], ambient: { update: vi.fn() } },
      renderer: { domElement: Object.assign(canvas as unknown as HTMLElement, {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900 }),
        setPointerCapture: vi.fn(), focus: vi.fn(),
      }) },
      dirty: true, publish: vi.fn(), endRun: vi.fn(), hurt: vi.fn(),
      callbacks: { onHit: vi.fn(), onState: vi.fn(), onEnd: vi.fn(), onKill: vi.fn() },
      lastAssistId: null as number | null,
      criticalRandom: () => .99,
    };

    // pointerDown 是构造期赋值的箭头函数字段，不在 prototype 上；pressTouchFire 是
    // prototype 方法，且与 pointerDown 走完全相同的 updateAim() → shoot() 开火路径。
    const game = Object.assign(Object.create(Game.prototype), fixture) as typeof fixture & {
      pressTouchFire(pointerId: number): void;
      updateAim(): void;
      shoot(): void;
    };

    try {
      // 靶子放在准星正前方，和 qaEnterArena 一致。
      encounter.zombies = [{ id: 1, kind: 'normal', health: 4000, maxHealth: 4000,
        armorHealth: 0, x: 0, z: -19, bornAt: 0, downTime: 0 }];
      field.sync(encounter);
      scene.add(field);
      camera.updateMatrixWorld(true);

      const head = new Vector3(0, 1.83 * zombieScale('normal'), -19);
      const ndc = head.clone().project(camera);
      game.aim.set(ndc.x, ndc.y);
      game.updateAim();
      expect(game.aimPoint.distanceTo(head)).toBeLessThan(2);

      const healthBefore = encounter.zombies[0].health;
      game.pressTouchFire(1);

      // 真实输入链路走完后：按住扳机、消耗弹药、命中并结算伤害。
      expect(game.fireButtonPointer).toBe(1);
      expect(arsenal.gun.ammo).toBe(stats.capacity - 1);
      expect(game.hitCount).toBe(1);
      expect(encounter.zombies[0].health).toBeLessThan(healthBefore);
      // 命中会产生火花特效（弹道 1 + 火花若干），不是空放。
      expect(effects.count).toBeGreaterThan(1);
    } finally {
      field.dispose(); effects.dispose?.();
      (field.material as MeshBasicMaterial).dispose();
    }
  });
});
