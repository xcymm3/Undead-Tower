import { afterEach, describe, expect, it } from 'vitest';
import { MYTHIC_GUARANTEE_RUNS, criticalStats, eligibleUpgrades, freshLevels, isExclusiveWave, mythicGuaranteeFor, upgradePreview, weaponStats, UPGRADES, UPGRADE_IDS, upgradeChoices, isExclusive, upgradeRarity, setTalentModifiers } from '../../src/game/upgrades';
import { createShot, followUpShot, justiceBonus, nearestUnhit, targetLimitFor } from '../../src/game/combat';
import { WEAPONS } from '../../src/game/weapons';
import { seededRandom } from '../../src/game/geometry';

const gun = (id: 'rifle' | 'p90' | 'pistol' | 'revolver' | 'sniper') => WEAPONS.find(w => w.id === id)!;

describe('条件类专属：开火瞬间的固定倍率', () => {
  it('最终正义：换弹后 2 秒内必定暴击，暴击伤害 +2 倍/级', () => {
    const levels = { ...freshLevels(), revolver_justice: 2 };
    const later = createShot(gun('revolver'), levels, false, () => .99);
    const first = createShot(gun('revolver'), levels, false, () => .99, { justice: true });
    // 窗口内必定暴击（chance = 1），再按级数抬暴击伤害。
    expect(justiceBonus('revolver', levels)).toEqual({ chance: 1, multiplier: 4 });
    expect(later.targetLimit).toBe(1);
    expect(first.targetLimit).toBe(1);
    expect(later.criticalMultiplier).toBeCloseTo(1.5);
    expect(first.criticalMultiplier).toBeCloseTo(5.5);
    // 其他武器不会白白吃到这条专属。
    expect(justiceBonus('rifle', { ...freshLevels(), revolver_justice: 3 })).toEqual({ chance: 0, multiplier: 0 });
  });

  it('杀戮时刻与限时狂热走特殊技能乘区（多个相乘）', () => {
    const levels = freshLevels();
    const shot = createShot(gun('rifle'), levels, true, () => .99, { specialScale: 1.6 });
    expect(shot.specialScale).toBeCloseTo(1.6);
    // 通用技能乘区是「加成之和」，未点亮时就是 0。
    expect(shot.genericBonus).toBe(0);
  });

  it('死神之枪：弹容锁 1、伤害 +300%、不再锁暴击，主弹道仍然只打一个目标', () => {
    const base = weaponStats('revolver', freshLevels());
    const reaperLevels = { ...freshLevels(), revolver_reaper: 1 };
    const reaper = weaponStats('revolver', reaperLevels);
    expect(base.capacity).toBe(6);
    expect(reaper.capacity).toBe(1);
    // 伤害 +300%：面板抬到四倍；暴击率回到正常公式（基础 10%）。
    expect(reaper.damage).toBeCloseTo(base.damage * 4);
    expect(createShot(gun('revolver'), reaperLevels, false, () => .99).chance).toBeCloseTo(.05);
    // 主弹道一枪一个，额外 3 发是独立索敌的子弹。
    expect(targetLimitFor('revolver', false)).toBe(1);
    expect(createShot(gun('revolver'), reaperLevels, false, () => .99).targetLimit).toBe(1);
  });

  it('死神之枪的追加子弹索敌到最近的敌人，跳过这一枪已经打过的目标', () => {
    const targets = [
      { id: 0, distance: 4 },
      { id: 1, distance: 1 },
      { id: 2, distance: 9 },
      { id: 3, distance: 2 },
      { id: 4, distance: 6 },
    ];
    // 主弹道刚打过 1 号：追加子弹从剩下的里挑最近的 3 个。
    expect(nearestUnhit(targets, new Set([1]), target => target.distance, 3).map(target => target.id)).toEqual([3, 0, 4]);
    // 全都打过就不再追加。
    expect(nearestUnhit(targets, new Set([0, 1, 2, 3, 4]), target => target.distance, 3)).toEqual([]);
    // 距离相同时按 id 排，结果稳定。
    const tied = [{ id: 7, distance: 1 }, { id: 2, distance: 1 }];
    expect(nearestUnhit(tied, new Set(), target => target.distance, 2).map(target => target.id)).toEqual([2, 7]);
  });

  it('追加子弹沿用主弹道加成，各自重掷一次', () => {
    // 基础暴击率 5%：每一发追加子弹都按自己的随机数重掷，命中率与主弹道一致。
    const plain = createShot(gun('revolver'), freshLevels(), false, () => .99);
    expect(plain.chance).toBeCloseTo(.05);
    expect(followUpShot(plain, () => .01).projectiles).toEqual([true]);
    expect(followUpShot(plain, () => .5).projectiles).toEqual([false]);
    // 死神之枪不再锁暴击：追加子弹各发按自己的随机数判，和主弹道同一概率。
    const reaper = createShot(gun('revolver'), { ...freshLevels(), revolver_reaper: 1 }, false, () => .99);
    expect(reaper.chance).toBeCloseTo(.05);
    expect(followUpShot(reaper, () => .01).projectiles).toEqual([true]);
    expect(followUpShot(reaper, () => .99).projectiles).toEqual([false]);
    // 倍率与加成原样继承，目标上限压到 1。
    const extra = followUpShot(plain, () => .01);
    expect(extra.criticalMultiplier).toBe(plain.criticalMultiplier);
    expect(extra.bonusDamage).toBe(plain.bonusDamage);
    expect(extra.targetLimit).toBe(1);
  });
});

describe('保底规则：天赋点亮后第 5/10/15… 波必有一张本武器专属', () => {
  afterEach(() => setTalentModifiers({ exclusiveGuarantee: false }));

  it('保底波次的三选一里至少有一张当前武器的专属', () => {
    setTalentModifiers({ exclusiveGuarantee: true });
    for (const id of ['rifle', 'p90', 'pistol', 'revolver', 'sniper'] as const) {
      for (const wave of [5, 10, 15, 20, 25, 30]) {
        expect(isExclusiveWave(wave)).toBe(true);
        for (let seed = 0; seed < 60; seed++) {
          const choices = upgradeChoices(freshLevels(), seededRandom(11 + seed), id, wave);
          expect(choices).toHaveLength(3);
          expect(choices.some(choice => UPGRADES[choice].weapon === id)).toBe(true);
        }
      }
    }
    // 旧规则的 1/6/11/16 不再是保底波次。
    for (const wave of [1, 6, 11, 16]) expect(isExclusiveWave(wave)).toBe(false);
  });

  it('没点保底天赋时不额外塞专属：三张全通用也会出现', () => {
    for (const wave of [1, 2, 3, 4, 6, 7]) expect(isExclusiveWave(wave)).toBe(false);
    let allGeneral = 0, withExclusive = 0;
    for (let seed = 0; seed < 120; seed++) {
      const choices = upgradeChoices(freshLevels(), seededRandom(seed), 'rifle', 5);
      expect(new Set(choices).size).toBe(3);
      if (choices.some(choice => isExclusive(choice))) withExclusive++;
      else allGeneral++;
    }
    expect(allGeneral).toBeGreaterThan(0);
    expect(withExclusive).toBeGreaterThan(0);
  });

  it('新手保护只覆盖前两局：第 1、2 局的第 5 波保底，第 3 局起不再强制', () => {
    expect(MYTHIC_GUARANTEE_RUNS).toBe(2);
    expect(mythicGuaranteeFor(1, 5)).toBe(true);
    expect(mythicGuaranteeFor(2, 5)).toBe(true);
    // 第三局、还没开过局（0）、以及非第 5 波都不触发。
    expect(mythicGuaranteeFor(3, 5)).toBe(false);
    expect(mythicGuaranteeFor(0, 5)).toBe(false);
    expect(mythicGuaranteeFor(2, 4)).toBe(false);
    expect(mythicGuaranteeFor(2, 6)).toBe(false);
    const groups = (runs: number) => {
      let hit = 0;
      for (let seed = 0; seed < 120; seed++) {
        const choices = upgradeChoices(freshLevels(), seededRandom(seed), 'rifle', 5, mythicGuaranteeFor(runs, 5));
        if (choices.some(id => upgradeRarity(id) === 'mythic')) hit++;
      }
      return hit;
    };
    expect(groups(1)).toBe(120);
    expect(groups(2)).toBe(120);
    expect(groups(3)).toBeLessThan(120);
  });

  it('新手第 5 波：神话保底与专属保底同时成立，神话卡本身就是专属', () => {
    setTalentModifiers({ exclusiveGuarantee: true });
    for (const weapon of ['rifle', 'sniper', 'revolver', 'pistol', 'p90'] as const) {
      for (let seed = 0; seed < 60; seed++) {
        const choices = upgradeChoices(freshLevels(), seededRandom(seed), weapon, 5, true);
        const mythic = choices.filter(choice => upgradeRarity(choice) === 'mythic');
        expect(mythic.length).toBeGreaterThan(0);
        for (const choice of mythic) expect(UPGRADES[choice].weapon).toBe(weapon);
        expect(choices.some(choice => UPGRADES[choice].weapon === weapon)).toBe(true);
      }
    }
  });

  it('保底不会凭空造卡：专属全部升满时三张仍是可用卡', () => {
    setTalentModifiers({ exclusiveGuarantee: true });
    const levels = freshLevels();
    for (const id of eligibleUpgrades('rifle')) if (UPGRADES[id].max !== Infinity) levels[id] = UPGRADES[id].max;
    const choices = upgradeChoices(levels, seededRandom(5), 'rifle', 5);
    for (const choice of choices) {
      expect(UPGRADES[choice].max === Infinity || (levels[choice] ?? 0) < UPGRADES[choice].max).toBe(true);
    }
    expect(new Set(choices).size).toBe(choices.length);
  });

  it('抽到的每一条都在「本武器专属 + 通用」的池子里', () => {
    for (const id of ['rifle', 'p90', 'pistol', 'revolver', 'sniper'] as const) {
      const pool = eligibleUpgrades(id);
      for (let seed = 0; seed < 40; seed++) {
        for (const choice of upgradeChoices(freshLevels(), seededRandom(seed), id, 6)) expect(pool).toContain(choice);
      }
    }
  });

  it('有限上限的条目升满后只剩不限级的通用升级，不会凭空造卡', () => {
    const levels = freshLevels();
    for (const id of UPGRADE_IDS) if (UPGRADES[id].max !== Infinity) levels[id] = UPGRADES[id].max;
    // 超载暴击把致命概率的上限推到 20 级：两条一起点满，池子里才只剩不限级通用。
    levels.critical_chance = 20;
    const endless = new Set(UPGRADE_IDS.filter(id => UPGRADES[id].max === Infinity));
    expect(endless.size).toBeGreaterThan(0);
    for (let seed = 0; seed < 20; seed++) {
      for (const choice of upgradeChoices(levels, seededRandom(seed), 'rifle')) {
        expect(endless.has(choice)).toBe(true);
        expect(isExclusive(choice)).toBe(false);
      }
    }
  });
});

/** 图鉴与卡片共用「当前 → 升级后」格式：这里按第一次选它（0 → 1 级）取数值。 */
const firstPick = (id: Parameters<typeof upgradePreview>[2], weapon: Parameters<typeof upgradePreview>[0] = 'revolver') =>
  upgradePreview(weapon, freshLevels(), id);

describe('图鉴数值与配置同步（当前 → 升级后）', () => {
  it.each([
    ['rifle_rhythm', '闪电伤害', 0, 5, '% 最大生命'],
    ['rifle_endless', '未暴击延长', 0, 0.1, '秒'],
    ['rifle_overcharge', '暴击率', 5, expect.closeTo(45), '%'],
    ['p90_wrath', '受控目标增伤', 0, 200, '%'],
    ['pistol_barrage', '爆头伤害', 0, 600, '%'],
  ] as const)('%s 显示 %s 从 %s 到 %s', (id, label, before, after, unit) => {
    const weapon = id.startsWith('rifle') ? 'rifle' : id.startsWith('p90') ? 'p90' : id.startsWith('pistol') ? 'pistol' : 'sniper';
    expect(firstPick(id, weapon)).toContainEqual({ label, before, after, digits: expect.any(Number), unit });
  });

  it('每条专属在自己的武器下都能显示出「当前 → 升级后」的数值', () => {
    for (const id of UPGRADE_IDS) {
      const weapon = UPGRADES[id].weapon;
      if (!weapon) continue;
      expect(upgradePreview(weapon, freshLevels(), id).length).toBeGreaterThan(0);
    }
  });

  it('死神之枪写伤害 ×4、弹容锁 1 与额外索敌 3 发', () => {
    expect(firstPick('revolver_reaper')).toEqual([
      { label: '伤害', before: 180, after: 720, digits: 1, unit: '' },
      { label: '弹容', before: 6, after: 1, digits: 0, unit: '发' },
      { label: '额外索敌', before: 0, after: 3, digits: 0, unit: '个' },
    ]);
  });

  it('最终正义写成「窗口暴击倍率 1.5 → 3.5 倍」，不再列暴击率', () => {
    const metrics = firstPick('revolver_justice');
    expect(metrics).toEqual([
      { label: '窗口暴击倍率', before: 1.5, after: 3.5, digits: 1, unit: '倍' },
    ]);
    // 窗口内必定暴击，卡片再写一个 30% 的暴击率会和实际机制冲突。
    expect(metrics.map(item => item.label)).not.toContain('窗口暴击率');
  });
});
