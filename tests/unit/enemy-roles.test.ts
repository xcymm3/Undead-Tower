import { describe, expect, it } from 'vitest';
import { Matrix4, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { ENEMY_RULES, SURVIVAL, ZOMBIE_KINDS, ZOMBIE_TYPES, zombieScale, type ZombieKind } from '../../src/game/config';
import { Encounter, type Zombie } from '../../src/game/encounter';
import { triggerRage } from '../../src/game/enemyRules';
import { CrowdMovement } from '../../src/game/movement';
import { Navigation } from '../../src/game/navigation';
import { BreachSequence } from '../../src/game/breach';
import { ZombieField } from '../../src/game/zombies';
import { ENEMY_INTEL, waveCounts, waveEnemies, waveIntel, waveRate } from '../../src/game/rogue';
import { seededRandom } from '../../src/game/geometry';

const actor = (kind: ZombieKind, id = 1, x = 0, z = -30): Zombie => ({ id, kind, x, z, health: ZOMBIE_TYPES[kind].health, maxHealth: ZOMBIE_TYPES[kind].health, armorHealth: ZOMBIE_TYPES[kind].armor, bornAt: 0, downTime: 0, specialState: kind === 'charger' || kind === 'howler' ? 'ready' : undefined });
const encounter = (...zombies: Zombie[]) => {
  const e = new Encounter(); e.reset('survival', 'hard'); e.startWave([], 0); e.zombies = zombies; e.setNavigation(new Navigation([])); return e;
};
const weak = (wave: number) => { const counts = waveCounts(wave); return counts.normal + counts.cone + counts.bucket; };
const total = (wave: number) => Object.values(waveCounts(wave)).reduce((sum, count) => sum + count, 0);

describe('三类后期敌人规则', () => {
  it('强化后的五类出生生命及特殊敌人首次波数', () => {
    expect(ZOMBIE_TYPES.wizard.health).toBe(800);
    expect(ZOMBIE_TYPES.charger.health).toBe(3500);
    expect(ZOMBIE_TYPES.howler.health).toBe(5000);
    expect(ZOMBIE_TYPES.berserker.health).toBe(10000);
    expect([ENEMY_INTEL.charger!.wave, ENEMY_INTEL.howler!.wave, ENEMY_INTEL.berserker!.wave]).toEqual([7, 8, 9]);
  });

  it('狂暴阈值只触发一次，永久使用强化后的速度，致死攻击不触发', () => {
    const z = actor('berserker'), e = encounter(z);
    expect(e.hit(1, false, 4499)?.enraged).toBe(false);
    expect(e.hit(1, false, 1)?.enraged).toBe(true);
    expect(z.health).toBe(5500); expect(e.hit(1, false, 1)?.enraged).toBe(false); expect(triggerRage(z)).toBe(false);
    const calm = actor('berserker', 3, 10), raging = actor('berserker', 4, -10); raging.enraged = true;
    const initial = Math.hypot(10, 39); new CrowdMovement().advance([calm, raging], .1, 1.4);
    expect(initial - Math.hypot(raging.x, raging.z - 9)).toBeCloseTo(.14 * ENEMY_RULES.berserker.speedMultiplier);
    expect(initial - Math.hypot(calm.x, calm.z - 9)).toBeCloseTo(.14);
    const dead = actor('berserker'); e.zombies = [dead]; expect(e.hit(1, false, 10000)?.enraged).toBe(false);
  });

  it('突进者在真实直线路段蓄力、冲刺并冷却，蓄力受击会踉跄且不耗配额', () => {
    const z = actor('charger', 1, 0, -10), e = encounter(z); e.waveTotal = 1;
    e.update(.1, () => null); expect(z.specialState).toBe('windup'); expect(z.z).toBe(-10);
    expect(e.drainEnemyEvents().map(event => event.type)).toContain('charger-windup');
    expect(e.hit(1, false, 1)?.killed).toBe(false); expect(z.specialState).toBe('staggered');
    expect(e.drainEnemyEvents().map(event => event.type)).toContain('charger-interrupted');
    e.update(.7, () => null); expect(z.specialState).toBe('ready'); expect(z.specialCooldown).toBeCloseTo(4.5);
    expect(e.waveTotal).toBe(1); expect(e.waveKills).toBe(0);
    const runner = actor('charger', 2, 0, -10), run = encounter(runner);
    run.update(.8, () => null); expect(runner.specialState).toBe('charging');
    const before = runner.z; run.update(.5, () => null);
    expect(runner.z - before).toBeCloseTo(run.pressure.speed * ENEMY_RULES.charger.speedMultiplier * .5);
    expect(run.drainEnemyEvents().map(event => event.type)).toEqual(expect.arrayContaining(['charger-windup', 'charger-charge']));
  });

  it('号令者需要两个可见盟友，号令不作用自身、不叠乘且蓄势不可打断', () => {
    const source = actor('howler', 1, 0, -30), a = actor('normal', 2, 2, -30), b = actor('charger', 3, -2, -30);
    const e = encounter(source, a, b); e.update(ENEMY_RULES.howler.windup, () => null);
    expect(source.commandRemaining ?? 0).toBe(0); expect(a.commandRemaining).toBeGreaterThanOrEqual(3.4); expect(b.commandRemaining).toBeGreaterThanOrEqual(3.4);
    expect(source.specialCooldown).toBeCloseTo(3);
    expect(e.drainEnemyEvents().find(event => event.type === 'howler-command')?.targetIds.sort()).toEqual([2, 3]);
    a.commandRemaining = 2.8; source.specialCooldown = 0; source.specialState = 'ready'; e.update(.1, () => null);
    expect(source.specialState).toBe('windup'); e.hit(1, false, 1);
    expect(source.specialState).toBe('windup'); expect(e.drainEnemyEvents().map(event => event.type)).not.toContain('howler-interrupted');
    e.update(ENEMY_RULES.howler.windup, () => null); expect(source.specialState).toBe('ready'); expect(source.specialCooldown).toBeCloseTo(2.9);
    source.specialCooldown = 99; a.commandRemaining = .1; e.update(.1, () => null);
    expect(a.commandRemaining).toBe(0);
    expect(e.drainEnemyEvents()).toContainEqual(expect.objectContaining({ type: 'command-ended', sourceId: a.id }));
  });


  it('三类均受减速影响，死者不能再次触发', () => {
    for (const kind of ['charger', 'howler', 'berserker'] as const) {
      const z = actor(kind), e = encounter(z);
      expect(e.slow(z.id, .5, 2)).toBe(true); e.update(1, () => null); expect(z.slowRemaining).toBeCloseTo(1);
      e.hit(z.id, true, 10000); expect(e.slow(z.id, .5, 2)).toBe(false);
    }
  });
});

describe('九类阶段波池、实例和突破', () => {
  it('特殊敌人按原定波次出场，基础名额逐步由普通转为路障和铁桶', () => {
    expect(ZOMBIE_KINDS).toHaveLength(9); expect(ZOMBIE_KINDS).not.toEqual(expect.arrayContaining(['shield', 'medic']));
    for (const [kind, intel] of Object.entries(ENEMY_INTEL)) {
      expect(waveCounts(intel.wave - 1)[kind as ZombieKind]).toBe(0);
      const debutCount = Object.values(ENEMY_INTEL).filter(entry => entry.wave === intel.wave).length;
      expect(waveEnemies(intel.wave, seededRandom(1)).slice(0, debutCount)).toContain(kind);
      expect(waveIntel(intel.wave)).toContain(intel.tip);
    }
    expect(ZOMBIE_KINDS).not.toContain('skitter');
    expect(Array.from({ length: 12 }, (_, i) => total(i + 1))).toEqual([10,19,29,33,37,40,42,49,58,64,76,82]);
    const quotas = [[10,0,0], [15,3,0], [18,5,4], [18,7,5], [18,9,5], [9,19,6], [0,29,6], [0,29,9], [0,29,13], [0,29,15], [0,29,19], [0,0,51]];
    quotas.forEach(([normal, cone, bucket], i) => {
      expect(waveCounts(i + 1)).toMatchObject({ normal, cone, bucket });
    });
    expect(waveCounts(4)).toMatchObject({ football: 2, wizard: 1, giant: 0 });
    expect(waveCounts(6)).toMatchObject({ football: 3, wizard: 2, giant: 1, charger: 0 });
    expect(waveCounts(12)).toMatchObject({ football: 7, giant: 5, wizard: 6, charger: 5, howler: 4, berserker: 4 });
    for (let wave = 1; wave < 60; wave++) {
      expect(total(wave + 1)).toBeGreaterThanOrEqual(total(wave));
      expect(weak(wave + 1)).toBeGreaterThanOrEqual(weak(wave));
    }
    expect(waveCounts(50).normal + waveCounts(50).cone + waveCounts(50).bucket).toBeGreaterThan(weak(20));
  });

  it('全部种类走有限波次投放、真实头身碰撞和一次击杀清波', () => {
    const e = encounter(); e.startWave([...ZOMBIE_KINDS], 10); let x = -40;
    e.update(1.1, () => ({ x: x += 8, z: -100 }));
    expect(e.waveQueue).toEqual([]); expect(e.waveSpawned).toBe(9); expect(Object.values(e.zombieCounts)).toEqual(Array(9).fill(1));
    const field = new ZombieField();
    for (const kind of ZOMBIE_KINDS) {
      const z = actor(kind); e.zombies = [z]; e.mode = 'practice'; field.sync(e);
      const scale = zombieScale(kind), ray = new Raycaster(new Vector3(0, 1.83 * scale, 10), new Vector3(0, 0, -1));
      expect(field.decode(ray.intersectObject(field)[0])).toEqual({ id: 1, head: true });
      ray.ray.origin.y = 1.15 * scale; expect(field.decode(ray.intersectObject(field)[0])).toEqual({ id: 1, head: false });
      expect(e.hit(1, true, 10000)?.killed).toBe(true); expect(e.hit(1, true, 10000)).toBeNull();
      field.sync(e); expect(ray.intersectObject(field)).toHaveLength(0);
    }
    expect(e.waveKills).toBe(9); expect(e.waveCleared).toBe(true); expect(field.children).toHaveLength(0);
    field.dispose(); (field.material as { dispose(): void }).dispose();
  });

  it('三类新外观仍在单一实例网格，状态装饰没有碰撞', () => {
    const e = encounter(actor('football', 1, -6), actor('charger', 2, -2), actor('howler', 3, 2), actor('berserker', 4, 6));
    e.zombies[1].specialState = 'windup'; e.zombies[2].specialState = 'windup'; e.zombies[3].enraged = true;
    const field = new ZombieField(); field.sync(e);
    const matrices = Array.from({ length: field.instanceCount }, (_, i) => { const m = new Matrix4(); field.getMatrixAt(i, m); return m; });
    expect(matrices.filter(matrix => matrix.determinant() > 0).length).toBe(field.instanceCount); expect(field.instanceCount).toBeGreaterThan(4 * 6);
    expect(field.children).toHaveLength(0); field.dispose(); (field.material as { dispose(): void }).dispose();
  });

  for (const kind of ZOMBIE_KINDS) it(`${kind} 自然越线并完成约两秒突破特写`, () => {
    const z = actor(kind, 7, 0, 0), e = encounter(z); e.update(4, () => null);
    expect(e.failed).toBe(true); expect(e.breachedId).toBe(7); expect(e.nearest).toBeCloseTo(SURVIVAL.breachRadius);
    const time = e.elapsed; e.update(10, () => null); expect(e.elapsed).toBe(time);
    const camera = new PerspectiveCamera(61, 1.6, .025, 220); camera.position.set(0, 4.8, 9); camera.updateMatrixWorld();
    const sequence = new BreachSequence(); sequence.begin(camera, z);
    expect(sequence.update(camera, 1)).toBe(false); expect(sequence.update(camera, 1)).toBe(true);
    expect(camera.position.toArray().every(Number.isFinite)).toBe(true); expect(ZOMBIE_TYPES[z.kind].label).toBeTruthy();
  });

  it('打乱仍保留每类配额且刷新率不超过10/s', () => {
    for (const wave of [1, 5, 10, 18, 25, 50, 100]) {
      const kinds = waveEnemies(wave, seededRandom(9)); expect(kinds).toHaveLength(total(wave)); expect(waveRate(wave)).toBeLessThanOrEqual(10);
      for (const kind of ZOMBIE_KINDS) expect(kinds.filter(item => item === kind)).toHaveLength(waveCounts(wave)[kind]);
    }
  });
});
