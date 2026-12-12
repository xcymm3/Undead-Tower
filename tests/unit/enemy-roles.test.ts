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
    expect(ZOMBIE_TYPES.giant).toMatchObject({ health: 3500, armor: 1000 });
    expect(ZOMBIE_TYPES.charger.health).toBe(3500);
    expect(ZOMBIE_TYPES.howler.health).toBe(5000);
    expect(ZOMBIE_TYPES.berserker.health).toBe(10000);
    expect([ENEMY_INTEL.charger!.wave, ENEMY_INTEL.howler!.wave, ENEMY_INTEL.berserker!.wave]).toEqual([9, 11, 12]);
  });

  it('狂暴阈值只触发一次，永久使用强化后的速度，致死攻击不触发', () => {
    const z = actor('berserker'), e = encounter(z);
    expect(e.hit(1, false, 4999)?.enraged).toBe(false);
    expect(e.hit(1, false, 1)?.enraged).toBe(true);
    expect(z.health).toBe(5000); expect(e.hit(1, false, 1)?.enraged).toBe(false); expect(triggerRage(z)).toBe(false);
    const calm = actor('berserker', 3, 10), raging = actor('berserker', 4, -10); raging.enraged = true;
    const initial = Math.hypot(10, 39); new CrowdMovement().advance([calm, raging], .1, 1.4);
    expect(initial - Math.hypot(raging.x, raging.z - 9)).toBeCloseTo(.14 * ENEMY_RULES.berserker.speedMultiplier);
    expect(initial - Math.hypot(calm.x, calm.z - 9)).toBeCloseTo(.14);
    const dead = actor('berserker'); e.zombies = [dead]; expect(e.hit(1, false, 10000)?.enraged).toBe(false);
  });

  it('突进者蓄力一秒、冲刺并冷却，蓄力受击硬直五秒后立刻重新蓄力', () => {
    const z = actor('charger', 1, 0, -10), e = encounter(z); e.waveTotal = 1;
    e.update(.1, () => null); expect(z.specialState).toBe('windup'); expect(z.specialRemaining).toBeCloseTo(ENEMY_RULES.charger.windup - .1); expect(z.z).toBe(-10);
    expect(ENEMY_RULES.charger.windup).toBe(1);
    expect(e.drainEnemyEvents().map(event => event.type)).toContain('charger-windup');
    expect(e.hit(1, false, 1)?.killed).toBe(false); expect(z.specialState).toBe('staggered'); expect(z.specialRemaining).toBe(5);
    expect(e.drainEnemyEvents().map(event => event.type)).toContain('charger-interrupted');
    e.update(ENEMY_RULES.charger.staggerDuration, () => null);
    expect(z.specialState).toBe('ready'); expect(z.specialCooldown).toBe(0);
    const staggered = z.z;
    e.update(.1, () => null); expect(z.specialState).toBe('windup'); expect(z.z).toBe(staggered);
    expect(e.waveTotal).toBe(1); expect(e.waveKills).toBe(0);
    const runner = actor('charger', 2, 0, -10), run = encounter(runner);
    run.update(1.1, () => null); expect(runner.specialState).toBe('charging');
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
    expect(ZOMBIE_KINDS).toHaveLength(11); expect(ZOMBIE_KINDS).not.toEqual(expect.arrayContaining(['shield', 'medic']));
    for (const [kind, intel] of Object.entries(ENEMY_INTEL)) {
      expect(waveCounts(intel.wave - 1)[kind as ZombieKind]).toBe(0);
      const debutCount = Object.values(ENEMY_INTEL).filter(entry => entry.wave === intel.wave).length;
      expect(waveEnemies(intel.wave, seededRandom(1)).slice(0, debutCount)).toContain(kind);
      expect(waveIntel(intel.wave)).toContain(intel.tip);
    }
    expect(ZOMBIE_KINDS).not.toContain('skitter');
    // 第 8 波起每波带狙击手，所以第 8-10 波各比原来多 1 只。
    expect(Array.from({ length: 10 }, (_, i) => total(i + 1))).toEqual([10,15,19,22,29,31,37,42,43,46]);
    // 第 8、10 波是插入波：夹在前后两波之间，只补一层台阶，不跳档。
    // 第 2、4 波是新增插入波；第 6 波起普通转路障，第 9 波起再转铁桶。
    const quotas = [[10,0,0], [12,3,0], [15,3,0], [15,4,2], [18,5,4], [0,25,4], [0,27,5], [0,29,6], [0,0,35], [0,0,37]];
    quotas.forEach(([normal, cone, bucket], i) => {
      expect(waveCounts(i + 1)).toMatchObject({ normal, cone, bucket });
    });
    expect(waveCounts(11)).toMatchObject({ football: 3, giant: 2, wizard: 3, charger: 3, howler: 1 });
    // 插入两波后，新 11 复用原 10 的难度，新 12 复用原 12，第 13 波起与原版同号同档。
    // 11-12 波各多 1 只狙击手（8 波起），13 波起每波多 2 只。
    expect([11, 12, 13, 14, 15, 16].map(total)).toEqual([53, 65, 71, 78, 84, 91]);
    for (let wave = 1; wave < 60; wave++) {
      expect(total(wave + 1)).toBeGreaterThanOrEqual(total(wave));
      expect(weak(wave + 1)).toBeGreaterThanOrEqual(weak(wave));
    }
    // 第 21 波起不再加人：阵容固定沿用第 20 波（141 只，种类配比也一样）。
    expect(total(20)).toBe(143);
    for (const wave of [21, 22, 25, 30, 40, 60]) {
      // 21 波起狙击手从 2 只提到 4 只，其余阵容沿用第 20 波。
      expect(total(wave)).toBe(total(20) + 2);
      expect(waveCounts(wave)).toEqual({ ...waveCounts(20), sniper: 4 });
    }
  });

  it('全部种类走有限波次投放、真实头身碰撞和一次击杀清波', () => {
    const e = encounter(); e.startWave([...ZOMBIE_KINDS], 10); let x = -40;
    e.update(6, () => ({ x: x += 8, z: -100 }));
    expect(e.waveQueue).toEqual([]); expect(e.waveSpawned).toBe(ZOMBIE_KINDS.length); expect(Object.values(e.zombieCounts)).toEqual(Array(ZOMBIE_KINDS.length).fill(1));
    const field = new ZombieField();
    for (const kind of ZOMBIE_KINDS) {
      const z = actor(kind); e.zombies = [z]; e.mode = 'practice'; field.sync(e);
      const scale = zombieScale(kind), ray = new Raycaster(new Vector3(0, 1.83 * scale, 10), new Vector3(0, 0, -1));
      expect(field.decode(ray.intersectObject(field)[0])).toEqual({ id: 1, head: true });
      ray.ray.origin.y = 1.15 * scale; expect(field.decode(ray.intersectObject(field)[0])).toEqual({ id: 1, head: false });
      expect(e.hit(1, true, 10000)?.killed).toBe(true); expect(e.hit(1, true, 10000)).toBeNull();
      field.sync(e); expect(ray.intersectObject(field)).toHaveLength(0);
    }
    expect(e.waveKills).toBe(ZOMBIE_KINDS.length); expect(e.waveCleared).toBe(true); expect(field.children).toHaveLength(0);
    field.dispose(); (field.material as { dispose(): void }).dispose();
  });

  it('三类新外观共用一个渲染批次，状态装饰不额外挂子网格', () => {
    const e = encounter(actor('football', 1, -6), actor('charger', 2, -2), actor('howler', 3, 2), actor('berserker', 4, 6));
    e.zombies[1].specialState = 'windup'; e.zombies[2].specialState = 'windup'; e.zombies[3].enraged = true;
    const field = new ZombieField(); field.sync(e);
    // 骨骼模型把所有刚体部件合批到一个 BatchedMesh：实例数为正、没有额外子网格。
    expect(field.instanceCount).toBeGreaterThan(0);
    expect(field.children).toHaveLength(0); field.dispose(); (field.material as { dispose(): void }).dispose();
  });

  // 狙击手原地不动，不会越线啃咬，单独有测试覆盖它的远程开火。
  for (const kind of ZOMBIE_KINDS.filter(kind => kind !== 'sniper')) it(`${kind} 越线啃咬并完成约两秒突破特写`, () => {
    const z = actor(kind, 7, 0, 0), e = encounter(z);
    // 只剩最后一格血：这一次啃咬就是致命伤，直接进失守特写。
    e.health = SURVIVAL.hitDamage;
    e.update(4, () => null);
    expect(e.failed).toBe(true); expect(e.breachedId).toBe(7); expect(e.health).toBe(0);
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

describe('狙击手：站桩瞄准与远程开火', () => {
  const sniper = (id = 1, x = 0, z = -12): Zombie => ({
    id, kind: 'sniper', x, z, health: ZOMBIE_TYPES.sniper.health, maxHealth: ZOMBIE_TYPES.sniper.health,
    armorHealth: 0, bornAt: 0, downTime: 0, specialState: 'ready', specialCooldown: 0, stationary: true,
  });

  it('第 8 波起登场：8-12 波 1 只、13-20 波 2 只、21 波起 4 只', () => {
    for (const wave of [1, 7]) expect(waveCounts(wave).sniper).toBe(0);
    for (const wave of [8, 9, 12]) expect(waveCounts(wave).sniper).toBe(1);
    for (const wave of [13, 14, 20]) expect(waveCounts(wave).sniper).toBe(2);
    for (const wave of [21, 25, 40, 80]) expect(waveCounts(wave).sniper).toBe(4);
    expect(ENEMY_INTEL.sniper!.wave).toBe(8);
  });

  it('不参与移动推进：位置始终不变，步态保持静止', () => {
    const z = sniper();
    const movement = new CrowdMovement();
    for (let i = 0; i < 20; i++) movement.advance([z], 0.1, 1.4);
    expect(z.x).toBe(0); expect(z.z).toBe(-12);
    expect(z.walking).toBe(false);
  });

  it('登场即起手瞄准，3 秒后按「波次 × 2」扣血并进入 3 秒冷却', () => {
    const z = sniper(7), e = encounter(z);
    e.waveTotal = 1;
    e.waveNumber = 5;   // 第 5 波：一枪 10 点
    e.update(0.1, () => null);
    expect(z.specialState).toBe('windup');
    // 起手落在这一帧的分步推进里，剩余时间接近 3 秒但可能已被扣掉一小步。
    expect(z.specialRemaining).toBeGreaterThan(ENEMY_RULES.sniper.aimSeconds - 0.2);
    expect(z.specialRemaining).toBeLessThanOrEqual(ENEMY_RULES.sniper.aimSeconds);
    expect(e.enemyEvents.some(event => event.type === 'sniper-aim')).toBe(true);
    const health = e.health;
    // 瞄准整整 3 秒：还没到点不能扣血。
    e.update(2.8, () => null);
    expect(e.health).toBe(health);
    e.update(0.3, () => null);
    expect(e.health).toBe(health - 5 * ENEMY_RULES.sniper.damagePerWave);
    expect(z.specialState).toBe('ready');
    // 冷却同样从开火那一刻起算，同一帧剩下的分步会先扣掉一小段。
    expect(z.specialCooldown).toBeLessThanOrEqual(ENEMY_RULES.sniper.cooldown);
    expect(z.specialCooldown).toBeGreaterThan(ENEMY_RULES.sniper.cooldown - 0.4);
    expect(e.enemyEvents.some(event => event.type === 'sniper-fire')).toBe(true);
  });

  it('伤害随波次线性增长：10 波 20 点、20 波 40 点', () => {
    for (const [wave, expected] of [[10, 20], [20, 40], [30, 60]] as const) {
      const z = sniper(11), e = encounter(z);
      e.waveTotal = 1; e.waveNumber = wave;
      const before = e.health;
      e.update(0.1, () => null);
      e.update(3.2, () => null);
      expect(before - e.health).toBe(expected);
    }
  });

  it('被击杀后不再瞄准也不再开火', () => {
    const z = sniper(7), e = encounter(z);
    e.waveTotal = 1;
    e.hit(7, false, 9999);
    const health = e.health;
    e.update(6, () => null);
    expect(e.health).toBe(health);
    expect(z.specialState).toBe('ready');
  });

  it('远程扣血会走失守流程，并把狙击手记为突破者', () => {
    const z = sniper(9), e = encounter(z);
    e.health = 5;
    e.damagePlayer(10, 9);
    expect(e.health).toBe(0);
    expect(e.failed).toBe(true);
    expect(e.breachedId).toBe(9);
  });
});
