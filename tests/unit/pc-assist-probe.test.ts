import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector2, Vector3,
} from 'three';
import { Game } from '../../src/game/Game';
import { Encounter } from '../../src/game/encounter';
import { ZombieField } from '../../src/game/zombies';
import { Arsenal } from '../../src/game/arsenal';
import { EffectPool } from '../../src/game/effectPool';
import { ActiveSkill } from '../../src/game/skills';
import { freshLevels, weaponStats } from '../../src/game/upgrades';
import { AIM_ASSIST, CONFIG, zombieScale } from '../../src/game/config';
import { assistRadiusFor } from '../../src/game/aimAssist';

afterEach(() => vi.unstubAllGlobals());

/**
 * PC 端辅助瞄准的实证。
 *
 * 之前只有 `pickAssistTarget` 的纯函数测试；而内置验收场景
 * （`qaRunSkills` / `qaRunFollowUp` / `qaEnterArena`）都会主动把 `assistEnabled` 置 false
 * ——那些场景要逐发核对伤害，吸附会改变命中部位。结果是「PC 上辅瞄到底有没有生效」
 * 从来没被跑过。这里用真实 `Game.prototype.shoot()`，只改准星位置与开关，其余全走生产代码。
 */
function makeGame(assistEnabled: boolean) {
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
  const stats = weaponStats('pistol', freshLevels());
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
    weapon: weaponStub, skill: new ActiveSkill(), selectedWeapon: 'pistol' as const,
    levels: freshLevels(), phase: 'playing', host, width: 1440, height: 900,
    view: new Vector2(), aim: new Vector2(), aimPoint: new Vector3(),
    raycaster: new Raycaster(), recoil: 0, flashTime: 0, lockFrames: 0,
    trigger: false, fireButtonPointer: null as number | null, touchOwner: null as number | null,
    assistEnabled, mobile: false, tapToShoot: false,
    hitCount: 0, headHitCount: 0, criticalHitCount: 0, criticalHeadHitCount: 0,
    kills: 0, stormHits: 0, lastHitTarget: null as number | null, lastShot: null as unknown,
    justiceArmed: true, overcharge: false, skillKills: 0, momentumShots: 0,
    lightningStrikes: 0, tracersSpawned: 0, redTracers: 0, piercedTargets: 0,
    audio: {
      shot: vi.fn(), hit: vi.fn(), critical: vi.fn(), death: vi.fn(), click: vi.fn(),
      armor: vi.fn(), tone: vi.fn(), unlock: vi.fn(), setPlaying: vi.fn(), skill: vi.fn(),
    },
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
    addEffect: vi.fn(), strikeLightning: vi.fn(), skillImpact: vi.fn(),
  };

  const game = Object.assign(Object.create(Game.prototype), fixture) as typeof fixture & {
    shoot(): void; updateAim(): void; setAimAssist(v: boolean): void;
  };

  const spawn = (z = -20) => {
    encounter.zombies = [{ id: 1, kind: 'normal', health: 200000, maxHealth: 200000,
      armorHealth: 0, x: 0, z, bornAt: 0, downTime: 0 }];
    field.sync(encounter);
    scene.add(field);
    camera.updateMatrixWorld(true);
    return new Vector3(0, 1.83 * zombieScale('normal'), z);
  };

  /** 准星压在头部下方 offsetPx 处，其余交给生产代码。 */
  const fire = (head: Vector3, offsetPx: number) => {
    const ndc = head.clone().project(camera);
    game.aim.set(ndc.x, ndc.y - offsetPx * 2 / game.height);
    game.updateAim();
    arsenal.gun.cooldown = 0;
    const heads = game.headHitCount, hits = game.hitCount;
    game.shoot();
    return { headHits: game.headHitCount - heads, hits: game.hitCount - hits, assisted: game.lastAssistId };
  };

  return { game, spawn, fire, field };
}

describe('PC 端辅助瞄准（真实 shoot() 路径）', () => {
  it('准星偏头部 10px：关辅瞄打身体，开辅瞄打头', () => {
    // 先关：作为对照，证明这个准星位置本来打不到头。
    const off = makeGame(false);
    const offShot = off.fire(off.spawn(), 10);
    expect(offShot.assisted, '关辅瞄不该产生吸附目标').toBeNull();
    expect(offShot.hits, '关辅瞄也应命中身体，否则对照无效').toBe(1);
    expect(offShot.headHits, '关辅瞄不该爆头').toBe(0);

    // 再开：同样的准星位置必须被抬到头部。
    const on = makeGame(true);
    const onShot = on.fire(on.spawn(), 10);
    expect(onShot.assisted, '开辅瞄应吸附到 1 号').toBe(1);
    expect(onShot.hits).toBe(1);
    expect(onShot.headHits, '开辅瞄应爆头').toBe(1);
  });

  it('偏出电脑吸附圈（25px）就不吸附，命中部位不被改变', () => {
    const pcRadius = assistRadiusFor(AIM_ASSIST, false);
    expect(pcRadius, '电脑半径应为 25').toBe(25);
    const out = makeGame(true);
    const shot = out.fire(out.spawn(), pcRadius + 4);
    expect(shot.assisted, `半径 ${pcRadius}px 之外不该吸附`).toBeNull();
    expect(shot.headHits).toBe(0);
    // 圈内（比手机半径 18 更外侧、但仍在电脑半径内）必须吸附：这正是本次调整的目的。
    expect(out.fire(out.spawn(), 22).headHits, '22px 在电脑 25px 圈内，应吸附爆头').toBe(1);
  });

  it('选枪界面关掉开关后不生效（setAimAssist 真实入口）', () => {
    const g = makeGame(true);
    g.game.setAimAssist(false);
    const shot = g.fire(g.spawn(), 10);
    expect(shot.assisted).toBeNull();
    expect(shot.headHits).toBe(0);
    // 重新打开立刻恢复。
    g.game.setAimAssist(true);
    expect(g.fire(g.spawn(), 10).headHits).toBe(1);
  });

  it('被前景挡住的目标不吸附', () => {
    const g = makeGame(true);
    const wall = new Mesh(new BoxGeometry(5, 8, .3), new MeshBasicMaterial());
    wall.position.set(0, 3, -14); wall.updateMatrixWorld(true);
    (g.game.world.surfaces as Mesh[]).push(wall);
    expect(g.fire(g.spawn(), 10).assisted).toBeNull();
  });

  it('左轮技能期间让位给死眼锁定，不叠加吸附', () => {
    const g = makeGame(true);
    g.game.selectedWeapon = 'revolver';
    // ActiveSkill.active 是只读 getter（由 remaining 推导），这里只关心技能期这一状态。
    g.game.skill = { active: true } as unknown as ActiveSkill;
    expect(g.fire(g.spawn(), 10).assisted).toBeNull();
  });
});
