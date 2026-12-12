import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BURN_MAX_HP_CAP, BURN_MAX_HP_PER_SECOND, CHARGE_DAMAGE_PER_LEVEL, LEGENDARY_GENERIC_WEIGHT, UPGRADES, UPGRADE_IDS, burnPercentCapped, criticalStats, freshLevels,
  isExclusive, isExclusiveLegendary, upgradePower, upgradePreview, upgradeRarity, upgradeChoices,
} from '../../src/game/upgrades';
import { Encounter } from '../../src/game/encounter';
import { FIXED_DIFFICULTY } from '../../src/game/config';
import { seededRandom } from '../../src/game/geometry';

const GENERIC = ['charge_shot', 'burn_soul', 'pure_shot', 'hot_strike', 'sturdy', 'vigor_shot'] as const;
const LEGENDARY = ['bloodlust', 'undying', 'inhuman', 'burn_all'] as const;

describe('通用新升级：数据与品质', () => {
  it('普通档六条进池（坚强不屈已下线），全部不限等级', () => {
    for (const id of GENERIC) {
      expect(isExclusive(id)).toBe(false);
      expect(UPGRADES[id].max).toBe(Infinity);
      expect(upgradeRarity(id)).toBeUndefined();
    }
    // 坚强不屈已删除，图鉴与抽卡池里都不该再有它。
    expect(UPGRADES).not.toHaveProperty('unyielding');
    // 燃烧到 30% 封顶后不再进池。
    expect(BURN_MAX_HP_CAP).toBe(0.3);
    expect(burnPercentCapped({ ...freshLevels(), burn_soul: 99 })).toBeCloseTo(0.3);
  });

  it('传奇通用：只出传奇品质、只能升一级、前置要求燃烧之魂', () => {
    for (const id of LEGENDARY) {
      expect(UPGRADES[id].max).toBe(1);
      expect(upgradeRarity(id)).toBe('legendary');
      // 传奇通用仍然算「通用」：三选一的专属保底不会把它当专属塞进来。
      expect(isExclusive(id)).toBe(false);
    }
    expect(UPGRADES.bloodlust.requires).toEqual(['burn_soul']);
    expect(UPGRADES.burn_all.requires).toEqual(['burn_soul']);
    expect(LEGENDARY_GENERIC_WEIGHT).toBe(0.1);
  });

  it('每一条都有数值预览，卡面不会空着', () => {
    for (const id of [...GENERIC, ...LEGENDARY]) {
      for (const weapon of ['rifle', 'sniper', 'revolver', 'pistol', 'p90'] as const) {
        expect(upgradePreview(weapon, freshLevels(), id).length).toBeGreaterThan(0);
      }
    }
  });

  it('蓄势待发普通品质 1 级弹匣增伤 60%', () => {
    const common = { ...freshLevels(), charge_shot: 1, bonus: { charge_shot: 0.5 } };
    expect(CHARGE_DAMAGE_PER_LEVEL * upgradePower(common, 'charge_shot') * 100).toBeCloseTo(60);
  });

  it('普通品质的有效等级是 1.5，稀有 2、史诗 2.5', () => {
    const common = { ...freshLevels() };
    // upgraded() 会给通用条目补 bonus，这里直接按公式核对：普通一次 power = 1.5。
    expect(upgradePower({ ...common, burn_soul: 1, bonus: { burn_soul: 0.5 } }, 'burn_soul')).toBeCloseTo(1.5);
    // 燃烧之魂普通品质 = 每秒 10% 最大生命。
    expect(BURN_MAX_HP_PER_SECOND * 1.5 * 100).toBeCloseTo(10, 1);
  });
});

describe('浴血奋战：暴击倍数翻倍', () => {
  it('拿到的瞬间倍率翻倍，去掉后恢复', () => {
    const base = criticalStats('rifle', freshLevels()).multiplier;
    const doubled = criticalStats('rifle', { ...freshLevels(), bloodlust: 1 }).multiplier;
    expect(doubled).toBeCloseTo(base * 2);
  });
});

describe('燃烧之魂：点燃、灭火、隐藏免疫', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }); });

  const arena = () => {
    const encounter = new Encounter();
    encounter.reset('survival', FIXED_DIFFICULTY);
    encounter.zombies = [{ id: 1, kind: 'normal', health: 1000, maxHealth: 1000, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 }];
    return encounter;
  };

  it('普通目标点得着，并按每秒伤害持续掉血', () => {
    const encounter = arena();
    expect(encounter.ignite(1, 100, 3)).toBe(true);
    const zombie = encounter.zombies[0];
    expect(zombie.burnRemaining).toBe(3);
    encounter.update(0.5, () => null);
    expect(zombie.health).toBeLessThan(1000);
    expect(zombie.health).toBeCloseTo(950, 0);
  });

  it('被减速的目标点不着，且灭火后保持免疫直到减速结束', () => {
    const encounter = arena();
    const zombie = encounter.zombies[0];
    encounter.slow(1, 0.5, 3);
    expect(encounter.ignite(1, 100, 3)).toBe(false);
    expect(zombie.burnImmune).toBe(true);
    // 减速还在时依旧点不着。
    expect(encounter.ignite(1, 100, 3)).toBe(false);
  });

  it('被冰冻的目标同样点不着', () => {
    const encounter = arena();
    encounter.freeze(1, 3);
    expect(encounter.ignite(1, 100, 3)).toBe(false);
  });

  it('已经在燃烧时刷新时长并取更高的每秒伤害，不叠加成复数火', () => {
    const encounter = arena();
    encounter.ignite(1, 50, 3);
    encounter.ignite(1, 80, 1);
    const zombie = encounter.zombies[0];
    expect(zombie.burnDps).toBe(80);
    expect(zombie.burnRemaining).toBe(3);
  });

  it('燃烧中被打上减速会立刻灭火', () => {
    const encounter = arena();
    encounter.ignite(1, 100, 3);
    encounter.slow(1, 0.5, 3);
    encounter.update(0.2, () => null);
    expect(encounter.zombies[0].burnRemaining).toBe(0);
    expect(encounter.zombies[0].burnDps).toBe(0);
  });
});

describe('传奇通用只在抽卡里按低权重出现', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }); });

  it('抽 3000 次里传奇通用明显少于普通通用，但确实会出', () => {
    let legendary = 0, generic = 0;
    for (let seed = 0; seed < 3000; seed++) {
      for (const id of upgradeChoices(freshLevels(), seededRandom(seed * 17 + 3), 'rifle', 30)) {
        if (LEVELARY_IDS.has(id)) legendary++;
        else if (!isExclusive(id)) generic++;
      }
    }
    expect(legendary).toBeGreaterThan(0);
    // 权重 0.1 对 1：传奇占比应明显低于普通。
    expect(legendary).toBeLessThan(generic / 3);
  });
});

const LEVELARY_IDS = new Set<string>(LEGENDARY);

describe('首抽保底：第一次三选一必有一张专属·传奇', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }); });
  const LEGENDARY_EXCLUSIVE_COUNT = (weapon: 'rifle' | 'sniper' | 'revolver' | 'pistol' | 'p90') =>
    UPGRADE_IDS.filter(id => isExclusiveLegendary(id) && UPGRADES[id].weapon === weapon).length;

  it('每条枪都有可用的专属传奇可换', () => {
    for (const weapon of ['rifle', 'sniper', 'revolver', 'pistol', 'p90'] as const) {
      expect(LEGENDARY_EXCLUSIVE_COUNT(weapon)).toBeGreaterThan(0);
    }
  });

  it('第 1 波首抽：不论种子，三张里都有一张专属·传奇', () => {
    for (const weapon of ['rifle', 'sniper', 'revolver', 'pistol', 'p90'] as const) {
      for (let seed = 0; seed < 200; seed++) {
        const choices = upgradeChoices(freshLevels(), seededRandom(seed * 13 + 5), weapon, 1, false, true);
        expect(choices).toHaveLength(3);
        expect(choices.some(isExclusiveLegendary)).toBe(true);
        // 三张仍然不能互斥。
        expect(new Set(choices).size).toBe(3);
      }
    }
  });

  it('不开首抽保底时第 1 波只是普通抽取', () => {
    let hits = 0;
    for (let seed = 0; seed < 200; seed++) {
      if (upgradeChoices(freshLevels(), seededRandom(seed * 13 + 5), 'rifle', 1, false, false).some(isExclusiveLegendary)) hits++;
    }
    expect(hits).toBeLessThan(200);
  });

  it('第 2 波及以后不再吃首抽保底', () => {
    let hits = 0;
    for (let seed = 0; seed < 200; seed++) {
      if (upgradeChoices(freshLevels(), seededRandom(seed * 7 + 1), 'rifle', 3, false, false).some(isExclusiveLegendary)) hits++;
    }
    expect(hits).toBeLessThan(200);
  });

  it('专属传奇全部升满时不凭空造卡', () => {
    const levels = freshLevels();
    for (const id of UPGRADE_IDS) {
      if (isExclusiveLegendary(id) && UPGRADES[id].max !== Infinity) levels[id] = UPGRADES[id].max;
    }
    const choices = upgradeChoices(levels, seededRandom(3), 'rifle', 1, false, true);
    expect(choices.length).toBe(3);
    for (const id of choices) expect(UPGRADES[id].max === Infinity || (levels[id] ?? 0) < UPGRADES[id].max).toBe(true);
  });
});

describe('不屈不挠：传奇品质与 25% 递减', () => {
  it('品质是传奇，且只提升 1 级、不吃品质倍率', async () => {
    const { applyUpgrade, rollQualities, upgradeRarity, upgradePower } = await import('../../src/game/upgrades');
    expect(upgradeRarity('undying')).toBe('legendary');
    const levels = applyUpgrade('pistol', freshLevels(), ['undying'], 'undying', rollQualities(['undying'], () => .5));
    expect(levels).not.toBeNull();
    // 传奇通用只有 1 级，不能再被品质倍率放大成 3 级。
    expect(levels!.undying).toBe(1);
    expect(upgradePower(levels!, 'undying')).toBe(1);
    expect(levels!.bonus?.undying ?? 0).toBe(0);
  });

  it('复活概率每次降 25%：100% → 75% → 50% → 25% → 0%，本局最多复活 4 次', async () => {
    const { UNDYING_CHANCE_STEP } = await import('../../src/game/upgrades');
    expect(UNDYING_CHANCE_STEP).toBe(0.25);
    let chance = 1;
    const rolls: number[] = [];
    for (let i = 0; i < 5; i++) {
      // 每次都掷到必成功（0 一定小于任何正概率）。
      if (0 >= chance) break;
      rolls.push(chance);
      chance = Math.max(0, chance - UNDYING_CHANCE_STEP);
    }
    expect(rolls).toEqual([1, 0.75, 0.5, 0.25]);
    expect(chance).toBe(0);
  });
});

describe('趁热打铁：对燃烧目标增伤', () => {
  it('燃烧中的目标额外吃 100%（普通品质 1 级），未燃烧不加成', async () => {
    const { createShot, hitWithShot } = await import('../../src/game/combat');
    const { weaponStats } = await import('../../src/game/upgrades');
    const make = () => {
      const encounter = new Encounter();
      encounter.reset('survival', FIXED_DIFFICULTY);
      encounter.zombies = [{ id: 1, kind: 'normal', health: 1e6, maxHealth: 1e6, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 }];
      return encounter;
    };
    // 普通品质 1 级：有效等级 1.5 → 0.6667 × 1.5 = 100%。
    const levels = { ...freshLevels(), hot_strike: 1, bonus: { hot_strike: 0.5 } };
    const shot = createShot(weaponStats('rifle', levels), levels, false, () => .99);

    const cold = make();
    const coldDamage = hitWithShot(cold, shot, 1, false)!.damage;
    const hot = make();
    hot.ignite(1, 1, 5);
    const hotDamage = hitWithShot(hot, shot, 1, false)!.damage;
    expect(hotDamage / coldDamage).toBeCloseTo(2, 1);

    // 没拿这张卡时，燃烧也不加成。
    const plain = freshLevels();
    const plainShot = createShot(weaponStats('rifle', plain), plain, false, () => .99);
    const a = make(); const b = make(); b.ignite(1, 1, 5);
    expect(hitWithShot(b, plainShot, 1, false)!.damage).toBeCloseTo(hitWithShot(a, plainShot, 1, false)!.damage, 3);
  });
});
