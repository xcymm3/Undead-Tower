import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Scene } from 'three';
import { Encounter } from '../../src/game/encounter';
import { BOSS_DANCE_TIME, BOSS_PHASE_LOCK, BOSS_SKILL_INTERVAL, BOSS_SUMMON_BULK, bossHealth, hellHealthScale, CONFIG, isBossWave, LIGHTNING_DAMAGE_FLAT, LIGHTNING_DAMAGE_PERCENT, zombieScale } from '../../src/game/config';
import { createWorld } from '../../src/game/world';
import { Navigation, NAV_RADIUS } from '../../src/game/navigation';
import { spawnBossPoint } from '../../src/game/sceneRules';
import { seededRandom } from '../../src/game/geometry';
import { BOSS_VICTORY_AUDIO_LENGTH, BOSS_VICTORY_SECONDS } from '../../src/game/audio';

const arena = () => {
  const encounter = new Encounter();
  encounter.reset('survival', 'hard');
  return encounter;
};

/**
 * 打倒舞王：半血时它会锁血起舞并进入无敌，必须等技能放完才能继续掉血。
 * 这里把这段等待也走一遍，测试才和真实对局一致。
 */
const killBoss = (encounter: Encounter, boss: ReturnType<Encounter['spawnBoss']>) => {
  let guard = 0;
  while (boss.health > 0 && guard++ < 40) {
    encounter.hit(boss.id, false, boss.maxHealth);
    if (boss.health > 0 && boss.dancing) {
      for (let t = 0; t < BOSS_DANCE_TIME + 0.1; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -50 }));
    }
  }
};

describe('舞王僵尸', () => {
  it('每 10 波出现一次，生命值是波数三次方 ×40，不吃无尽倍率', () => {
    expect(isBossWave(10)).toBe(true);
    expect(isBossWave(20)).toBe(true);
    expect(isBossWave(30)).toBe(true);
    expect(isBossWave(9)).toBe(false);
    expect(isBossWave(11)).toBe(false);
    // 固定档位：第 10 波 40,000、第 20 波及以后 320,000。
    expect(bossHealth(10)).toBe(40000);
    expect(bossHealth(19)).toBe(40000);
    expect(bossHealth(20)).toBe(320000);
    expect(bossHealth(40)).toBe(320000);

    const encounter = arena();
    encounter.startWave([], 1, 1.5);
    const boss = encounter.spawnBoss({ x: 0, z: -58 }, 10);
    expect(boss.kind).toBe('dancer');
    // 舞王也吃无尽模式的生命倍率：第 10 波倍率为 1。
    expect(boss.maxHealth).toBe(Math.round(bossHealth(10) * hellHealthScale(10)));
    expect(boss.health).toBe(boss.maxHealth);
    // 血条只暴露比例。
    expect(encounter.boss?.ratio).toBe(1);
    expect(encounter.boss).not.toHaveProperty('health');
  });

  it('固定刷在地图最远的出生点（远端公路），不会跟着第一只僵尸从近处出来', () => {
    const world = createWorld(new Scene());
    const nav = new Navigation(world.obstacles);
    const giant = new Navigation(world.obstacles, NAV_RADIUS * zombieScale('dancer'));
    const camera = new PerspectiveCamera(CONFIG.camera.fov, 16 / 9, .025, 220);
    camera.position.set(0, CONFIG.camera.height, 9);
    camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    const encounter = arena();
    const point = spawnBossPoint(encounter, camera, nav, giant, seededRandom(7));
    expect(point).not.toBeNull();
    // 远端公路 z≈-58，是六个固定入口里离玩家最远的一个；其它入口都在 -50 以内。
    expect(point!.z).toBeLessThan(-54);
    expect(Math.abs(point!.x - 1.4)).toBeLessThan(1.2);
    // 同一个种子重复选点结果一致（回放可复现）。
    const again = spawnBossPoint(encounter, camera, nav, giant, seededRandom(7));
    expect(again).toEqual(point);
  });

  it('Boss 波实际开局：舞王落在最远入口，而不是顶替的那只僵尸原来的位置', () => {
    const world = createWorld(new Scene());
    const nav = new Navigation(world.obstacles);
    const giant = new Navigation(world.obstacles, NAV_RADIUS * zombieScale('dancer'));
    const camera = new PerspectiveCamera(CONFIG.camera.fov, 16 / 9, .025, 220);
    camera.position.set(0, CONFIG.camera.height, 9);
    camera.rotation.set(CONFIG.camera.pitch, 0, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    const encounter = arena();
    encounter.startWave(['normal'], 60);
    encounter.queueBoss(10);
    // 与 Game.spawnEnemy 相同：Boss 待出场时先走 Boss 专用选点，否则用近处入口。
    const spawn = () => {
      if (encounter.bossPending) {
        const far = spawnBossPoint(encounter, camera, nav, giant, seededRandom(3));
        if (far) return far;
      }
      return { x: 0, z: -26 };
    };
    for (let i = 0; i < 400 && !encounter.zombies.some(item => item.kind === 'dancer'); i++) encounter.update(0.05, spawn);
    const boss = encounter.zombies.find(item => item.kind === 'dancer');
    expect(boss).toBeDefined();
    expect(boss!.z).toBeLessThan(-54);
    // 再跑几帧让普通僵尸刷出来：它们走的是近处入口，说明 Boss 不是跟着第一只僵尸出来的。
    for (let i = 0; i < 20; i++) encounter.update(0.05, spawn);
    expect(encounter.zombies.some(item => item.kind === 'normal' && item.z > -32)).toBe(true);
  });

  it('第 10 波：每 10 秒原地起舞，召唤 10 只铁桶（不带特殊）', () => {
    const encounter = arena();
    encounter.startWave([], 1);
    const boss = encounter.spawnBoss({ x: 0, z: -50 }, 10);

    // 技能时间没到之前不召唤。
    for (let t = 0; t < BOSS_SKILL_INTERVAL - 1; t += 0.05) encounter.update(0.05, () => null);
    expect(encounter.zombies.filter(item => item.kind !== 'dancer')).toHaveLength(0);

    // 越过 10 秒：第 10 波只召唤 10 只铁桶，并进入起舞状态。
    let guard = 0;
    while (!boss.dancing && guard++ < 600) encounter.update(0.05, () => null);
    expect(boss.dancing).toBe(true);
    const adds = encounter.zombies.filter(item => item.kind !== 'dancer');
    expect(adds).toHaveLength(BOSS_SUMMON_BULK);
    expect(adds.filter(item => item.kind === 'bucket')).toHaveLength(BOSS_SUMMON_BULK);
    // 第 10 波不带任何特殊僵尸。
    for (const kind of ['football', 'charger', 'wizard', 'normal', 'giant'] as const) {
      expect(adds.some(item => item.kind === kind)).toBe(false);
    }
    // 召唤圈扩大：落点离舞王至少 4.2 米，不会叠在 Boss 身上。
    expect(adds.every(item => Math.hypot(item.x - boss.x, item.z - boss.z) >= 4.2 - 1e-6)).toBe(true);
    // 破土动画：刚召唤出来的僵尸都处于从地下升起的阶段。
    expect(adds.every(item => (item.riseRemaining ?? 0) > 0)).toBe(true);

    // 跳舞期间位置完全不变：移动系统把 windup 的速度归零。
    const x = boss.x, z = boss.z;
    for (let t = 0; t < BOSS_DANCE_TIME - 0.4 && boss.dancing; t += 0.05) encounter.update(0.05, () => null);
    expect(boss.x).toBe(x);
    expect(boss.z).toBe(z);
  });

  it('第 20 波及之后：10 只铁桶 + 2 橄榄球 + 2 突进者 + 1 巫师', () => {
    for (const wave of [20, 30, 40]) {
      const encounter = arena();
      encounter.startWave([], 1);
      const boss = encounter.spawnBoss({ x: 0, z: -50 }, wave);
      let guard = 0;
      while (!boss.dancing && guard++ < 600) encounter.update(0.05, () => null);
      const adds = encounter.zombies.filter(item => item.kind !== 'dancer');
      expect(adds).toHaveLength(15);
      expect(adds.filter(item => item.kind === 'bucket')).toHaveLength(10);
      const specials = adds.filter(item => item.kind !== 'bucket').map(item => item.kind);
      expect(specials.filter(kind => kind === 'football')).toHaveLength(2);
      expect(specials.filter(kind => kind === 'charger')).toHaveLength(2);
      expect(specials.filter(kind => kind === 'wizard')).toHaveLength(1);
    }
  });

  it('召唤出来的杂兵也吃本波的生命倍率', () => {
    const encounter = arena();
    encounter.startWave([], 1, 3);
    encounter.spawnBoss({ x: 0, z: -50 }, 10);
    for (let t = 0; t < BOSS_SKILL_INTERVAL + 1; t += 0.05) encounter.update(0.05, () => null);
    const bucket = encounter.zombies.find(item => item.kind === 'bucket');
    expect(bucket?.maxHealth).toBe(1200);   // 铁桶基础 400 × 3
  });

  it('击败舞王：本波其余僵尸一起倒下，本波立刻结束', () => {
    const encounter = arena();
    encounter.startWave(['normal', 'normal', 'normal'], 10);
    const boss = encounter.spawnBoss({ x: 0, z: -58 }, 10);
    for (let t = 0; t < BOSS_SKILL_INTERVAL + 1; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.zombies.length).toBeGreaterThan(1);

    // 受击保护：单次最多扣 10% 最大生命，必须连续命中才能打倒。
    killBoss(encounter, boss);
    expect(boss.health).toBe(0);
    expect(encounter.boss).toBeNull();
    // 其余僵尸全部进入死亡动画；这 0.9 秒里本波还没算清，让玩家看到它们倒下。
    expect(encounter.zombies.every(item => item.health === 0)).toBe(true);
    expect(encounter.waveCleared).toBe(false);
    for (let t = 0; t < 1; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.waveCleared).toBe(true);
  });

  it('胜利音效播完前不收波：holdWaveEnd 把本波结束时间延后', () => {
    const encounter = arena();
    encounter.startWave(['normal'], 10);
    const boss = encounter.spawnBoss({ x: 0, z: -58 }, 10);
    killBoss(encounter, boss);
    // defeatBoss 自己只留 0.9 秒播死亡动画；胜利音效更长时按音效时长收波。
    encounter.holdWaveEnd(2.7);
    for (let t = 0; t < 2.0; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.waveCleared).toBe(false);
    for (let t = 0; t < 1.0; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.waveCleared).toBe(true);
  });

  it('胜利音效真的能在收波前播完，而不是被三选一截断', () => {
    // Game 在舞王倒下时用 holdWaveEnd(BOSS_VICTORY_SECONDS + 0.2) 覆盖 defeatBoss 的 0.9 秒。
    expect(BOSS_VICTORY_AUDIO_LENGTH).toBeLessThanOrEqual(BOSS_VICTORY_SECONDS);
    expect(BOSS_VICTORY_SECONDS + 0.2).toBeGreaterThan(0.9);

    const encounter = arena();
    encounter.startWave(['normal'], 10);
    const boss = encounter.spawnBoss({ x: 0, z: -58 }, 10);
    killBoss(encounter, boss);
    encounter.holdWaveEnd(BOSS_VICTORY_SECONDS + 0.2);
    // 音效最后一个音符还没结束：这一刻绝不能收波，否则升级界面会盖住胜利音效。
    for (let t = 0; t < BOSS_VICTORY_AUDIO_LENGTH; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.waveCleared).toBe(false);
    for (let t = 0; t < 0.4; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.waveCleared).toBe(true);
  });

  it('半血锁血：掉到 50% 停住并起舞，技能期间无敌，放完后继续掉血', () => {
    expect(BOSS_PHASE_LOCK).toBe(0.5);
    const encounter = arena();
    encounter.startWave([], 1);
    const boss = encounter.spawnBoss({ x: 0, z: -50 }, 10);

    // 第一击 40%：还没到半血，正常掉血。
    encounter.hit(boss.id, false, boss.maxHealth * 0.4);
    expect(boss.health).toBeCloseTo(boss.maxHealth * 0.6);
    expect(encounter.boss?.invulnerable).toBe(false);

    // 第二击会跨过半血：钳在 50%，并立刻起舞。
    encounter.hit(boss.id, false, boss.maxHealth * 0.4);
    expect(boss.health).toBeCloseTo(boss.maxHealth * 0.5);
    expect(boss.dancing).toBe(true);
    expect(encounter.boss?.invulnerable).toBe(true);

    // 起舞期间任何伤害都不结算。
    expect(encounter.hit(boss.id, false, boss.maxHealth)).toBeNull();
    expect(boss.health).toBeCloseTo(boss.maxHealth * 0.5);

    // 技能放完解除无敌，可以继续往下打。
    for (let t = 0; t < BOSS_DANCE_TIME + 0.1; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -50 }));
    expect(encounter.boss?.invulnerable).toBe(false);
    expect(boss.dancing).toBe(false);
    encounter.hit(boss.id, false, boss.maxHealth * 0.2);
    expect(boss.health).toBeCloseTo(boss.maxHealth * 0.3);
  });

  it('免疫百分比伤害：闪电只有百分比，打在舞王身上为 0', () => {
    const encounter = arena();
    encounter.startWave([], 1);
    const boss = encounter.spawnBoss({ x: 0, z: -50 }, 10);
    // 闪电现在只有「目标最大生命 5%」这一段，舞王免疫百分比 → 完全不掉血。
    expect(encounter.hitWithPercent(boss.id, 0, LIGHTNING_DAMAGE_PERCENT)).toBeNull();
    expect(boss.health).toBeCloseTo(boss.maxHealth);
  });

  it('舞王顶替第一只僵尸出场：开波瞬间不出现，第一只刷出时才登场且不额外占名额', () => {
    const encounter = arena();
    encounter.startWave(['normal', 'normal'], 1);
    encounter.queueBoss(10);
    expect(encounter.boss).toBeNull();
    expect(encounter.zombies).toHaveLength(0);
    let guard = 0;
    while (!encounter.boss && guard++ < 200) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.boss).not.toBeNull();
    expect(encounter.zombies.find(item => item.boss)?.kind).toBe('dancer');
    // 顶替而不是追加：本波总数仍是名单里的 2 只。
    expect(encounter.waveTotal).toBe(2);
  });

  it('舞王没被打倒时，本波名单刷完会从头再来一轮', () => {
    const encounter = arena();
    encounter.startWave(['normal'], 10);
    encounter.spawnBoss({ x: 0, z: -58 }, 10);
    // 一秒钟就能刷完只有一只的名单，剩下时间都在重开的新一轮里继续刷。
    for (let t = 0; t < 8; t += 0.05) encounter.update(0.05, () => ({ x: 0, z: -60 }));
    expect(encounter.zombies.filter(item => item.kind === 'normal').length).toBeGreaterThan(3);
    expect(encounter.waveCleared).toBe(false);
  });
});

describe('舞王血量：固定档位 × 无尽倍率', () => {
  it('第 20 / 30 / 40 波都吃 ×1.5 的复利', () => {
    const cases: [number, number][] = [[20, 1], [21, 1.5], [30, 1.5 ** 10], [40, 1.5 ** 20]];
    for (const [wave, scale] of cases) {
      const encounter = arena();
      encounter.startWave([], 1);
      const boss = encounter.spawnBoss({ x: 0, z: -58 }, wave);
      expect(boss.maxHealth).toBe(Math.round(320000 * scale));
    }
  });
});
