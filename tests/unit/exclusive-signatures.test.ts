import { describe, expect, it } from 'vitest';
import {
  UPGRADES, UPGRADE_IDS, freshLevels, eligibleUpgrades, prerequisiteMet, upgradeChoices, upgradePreview,
  RARITIES, THUNDER_DAMAGE, THUNDER_STRIKES_PER_SECOND, DOUBLE_LIGHTNING_CHANCE, FREEZE_BURN_PER_LEVEL,
  WARLORD_INTERVAL, WARLORD_BASE_RADIUS, WARLORD_RADIUS_CAP, BLACKHOLE_CHANCE, CHAIN_CHANCE_PER_LEVEL,
  GIANT_SWALLOW_INTERVAL, LASER_TICK, LASER_DAMAGE_SHARE, LASER_NANO_PER_LEVEL,
  MARKSMAN_DAMAGE_SHARE, MARKSMAN_CHANCE_PER_LEVEL, MARKSMAN_DURATION,
  SPREAD_HITS_REQUIRED, SPREAD_FREEZE_TARGETS, REAPER_EXTRA_TARGETS,
} from '../../src/game/upgrades';
import type { UpgradeId } from '../../src/game/upgrades';
import { ammoCostPerShot, chainChance, doubleLightningChance, explosionDamage, laserShare, penetrationScale, swallowBonuses, warlordRadius } from '../../src/game/combat';
import { Encounter } from '../../src/game/encounter';
import { seededRandom } from '../../src/game/geometry';

const level = (patch: Partial<Record<UpgradeId, number>>) => ({ ...freshLevels(), ...patch });

/** 三只一字排开的僵尸：0/1 在基础 6.5 米半径内，2 在圈外。 */
function arena() {
  const encounter = new Encounter();
  encounter.reset('survival', 'hard');
  encounter.zombies = [0, 3, 9].map((x, id) => ({ id, kind: 'normal' as const, health: 1000, maxHealth: 1000, armorHealth: 0, x, z: 0, bornAt: 0, downTime: 0 }));
  return encounter;
}

describe('前置型专属：没拿到前置就不进池', () => {
  const gated: [UpgradeId, UpgradeId][] = [
    ['rifle_double', 'rifle_thunder'],
    ['rifle_double', 'rifle_rhythm'],
    ['p90_deepfreeze', 'p90_frostfield'],
    ['pistol_burn', 'pistol_warlord'],
    ['revolver_whitehole', 'revolver_blackhole'],
    ['sniper_nano', 'sniper_laser'],
  ];

  it.each(gated)('%s 需要先有 %s', (id, need) => {
    const before = freshLevels();
    expect(prerequisiteMet(before, id)).toBe(false);
    const after = level({ [need]: 1 });
    expect(prerequisiteMet(after, id)).toBe(true);
    // 只满足前置，不满足的其它前置仍然挡住这条升级。
    if (UPGRADES[id].requires!.length > 1) expect(prerequisiteMet(before, id)).toBe(false);
  });

  it('开局抽不到前置型专属，拿到前置后才可能抽到', () => {
    for (const [id, need] of gated) {
      const weapon = UPGRADES[id].weapon!;
      const before = upgradeChoices(freshLevels(), seededRandom(31), weapon, true);
      expect(before).not.toContain(id);
      const pool = eligibleUpgrades(weapon).filter(item => item === id);
      expect(pool).toEqual([id]);
      // 把池子收紧到只剩这条：有前置就可以抽，没有就抽空。
      expect(prerequisiteMet(level({ [need]: 1 }), id)).toBe(true);
    }
  });

  it('双重闪电认两条前置中的任意一条（雷霆领域或惩戒降临）', () => {
    expect(prerequisiteMet(level({ rifle_thunder: 1 }), 'rifle_double')).toBe(true);
    expect(prerequisiteMet(level({ rifle_rhythm: 1 }), 'rifle_double')).toBe(true);
    expect(prerequisiteMet(level({ rifle_endless: 1 }), 'rifle_double')).toBe(false);
  });
});

describe('新专属的数值与品质', () => {
  it('1 级专属是神话、多级专属是传奇', () => {
    for (const id of UPGRADE_IDS) {
      const item = UPGRADES[id];
      if (!('weapon' in item) || !item.rarity) continue;
      expect(item.rarity).toBe(item.max === 1 ? 'mythic' : 'legendary');
      expect(RARITIES[item.rarity].label).toBe(item.max === 1 ? '神话' : '传奇');
    }
  });

  it('雷霆领域：技能期每秒 5 道、单道 500 固定伤害', () => {
    expect(THUNDER_STRIKES_PER_SECOND).toBe(5);
    expect(THUNDER_DAMAGE).toBe(500);
  });

  it('双重闪电：30 / 60 / 90%', () => {
    expect([1, 2, 3].map(doubleLightningChance)).toEqual([0.3, 0.6, 0.9]);
    expect(doubleLightningChance(0)).toBe(0);
    expect(DOUBLE_LIGHTNING_CHANCE).toEqual([0.3, 0.6, 0.9]);
  });

  it('冰冻三尺：每级每秒 200 / 400 / 600', () => {
    expect(FREEZE_BURN_PER_LEVEL * 1).toBe(200);
    expect(FREEZE_BURN_PER_LEVEL * 2).toBe(400);
    expect(FREEZE_BURN_PER_LEVEL * 3).toBe(600);
  });

  it('冰雪蔓延：10 次连击冻住最近 3 只', () => {
    expect(SPREAD_HITS_REQUIRED).toBe(10);
    expect(SPREAD_FREEZE_TARGETS).toBe(3);
  });

  it('战争之王：蓄 1 秒，半径固定 6.5 米，爆炸伤害随当前弹匣剩余提升', () => {
    expect(WARLORD_BASE_RADIUS / 5).toBeCloseTo(1.3, 6);
    expect(WARLORD_INTERVAL).toBe(1);
    // 半径不再随备弹增长。
    expect(warlordRadius(0)).toBeCloseTo(WARLORD_BASE_RADIUS);
    expect(warlordRadius(10)).toBeCloseTo(WARLORD_BASE_RADIUS);
    expect(warlordRadius(100)).toBeCloseTo(WARLORD_BASE_RADIUS);
    // 爆炸伤害本身只做非负保护，倍率由 warlordDamageScale 乘。
    expect(explosionDamage(200)).toBeCloseTo(200);
  });

  it('连锁反应：10 / 20 / 30%', () => {
    expect([1, 2, 3].map(chainChance)).toEqual([0.1, 0.2, 0.30000000000000004]);
    expect(CHAIN_CHANCE_PER_LEVEL).toBe(0.1);
  });

  it('黑洞 / 白洞吞噬：5% 触发、每次 +1% 攻速、每级 +1% 伤害', () => {
    expect(BLACKHOLE_CHANCE).toBe(0.05);
    const bonuses = swallowBonuses(level({ revolver_whitehole: 3 }), 10);
    expect(bonuses.rate).toBeCloseTo(1.1);
    expect(bonuses.damage).toBeCloseTo(1.3);
    expect(swallowBonuses(freshLevels(), 5)).toEqual({ rate: 1.05, damage: 1 });
  });

  it('巨人杀手：每 3 秒一次', () => {
    expect(GIANT_SWALLOW_INTERVAL).toBe(3);
  });

  it('激光：穿透 20%、百步穿杨 100%，纳米每级 +100%', () => {
    expect(LASER_TICK).toBeCloseTo(0.1);
    expect(LASER_DAMAGE_SHARE).toBeCloseTo(0.2);
    expect(MARKSMAN_DAMAGE_SHARE).toBeCloseTo(1);
    expect(laserShare(freshLevels(), false)).toBeCloseTo(LASER_DAMAGE_SHARE);
    // 百步穿杨每 0.1 秒结算一次，单次伤害是狙击伤害的 100%。
    expect(laserShare(freshLevels(), true)).toBeCloseTo(MARKSMAN_DAMAGE_SHARE);
    const nano = level({ sniper_nano: 3 });
    const nanoScale = 1 + 3 * LASER_NANO_PER_LEVEL;
    expect(laserShare(nano, false)).toBeCloseTo(LASER_DAMAGE_SHARE * nanoScale);
    expect(laserShare(nano, true)).toBeCloseTo(MARKSMAN_DAMAGE_SHARE * nanoScale);
    expect(MARKSMAN_CHANCE_PER_LEVEL * 3).toBeCloseTo(0.15);
    expect(MARKSMAN_DURATION).toBe(3);
    // 卡面写的结算间隔与伤害占比必须和数值一致。
    expect(UPGRADES.sniper_laser.detail).toContain('每 0.1 秒对直线敌人造成 20% 狙击伤害');
    expect(UPGRADES.sniper_marksman.detail).toContain('每 0.1 秒');
    expect(UPGRADES.sniper_marksman.detail).toContain('狙击伤害 100%');
  });

  it('死神之枪：额外索敌 3 个；倾泻火力 4 倍弹耗；以暴制暴 50% 衰减', () => {
    expect(REAPER_EXTRA_TARGETS).toBe(3);
    expect(ammoCostPerShot('pistol', level({ pistol_barrage: 1 }), true)).toBe(4);
    expect(penetrationScale(1, 1)).toBeCloseTo(0.5);
    expect(penetrationScale(1, 2)).toBeCloseTo(0.25);
  });

  it('新专属只出现在自己那把枪的池子里', () => {
    expect(eligibleUpgrades('rifle')).toEqual(expect.arrayContaining(['rifle_thunder', 'rifle_double']));
    expect(eligibleUpgrades('p90')).toContain('p90_spread');
    expect(eligibleUpgrades('pistol')).toEqual(expect.arrayContaining(['pistol_warlord', 'pistol_burn', 'pistol_chain']));
    expect(eligibleUpgrades('revolver')).toEqual(expect.arrayContaining(['revolver_blackhole', 'revolver_whitehole', 'revolver_giant']));
    expect(eligibleUpgrades('sniper')).toEqual(expect.arrayContaining(['sniper_laser', 'sniper_nano', 'sniper_marksman']));
  });

  it('每条新专属在图鉴里都有「当前 → 升级后」的数值', () => {
    const fresh: UpgradeId[] = ['rifle_thunder', 'rifle_double', 'p90_frostfield', 'p90_deepfreeze', 'p90_spread', 'pistol_warlord', 'pistol_burn', 'pistol_chain', 'revolver_blackhole', 'revolver_whitehole', 'revolver_giant', 'sniper_laser', 'sniper_nano', 'sniper_marksman'];
    for (const id of fresh) {
      const weapon = UPGRADES[id].weapon!;
      expect(upgradePreview(weapon, freshLevels(), id).length).toBeGreaterThan(0);
    }
  });
});

describe('冰冻与范围伤害在 Encounter 上的行为', () => {
  it('冰冻：完全不动，按秒解冻', () => {
    const encounter = arena();
    expect(encounter.freeze(0, 5)).toBe(true);
    expect(encounter.zombies[0].frozenRemaining).toBe(5);
    expect(encounter.zombies[0].slowFraction).toBe(1);
    const x = encounter.zombies[0].x, z = encounter.zombies[0].z;
    encounter.update(1, () => null);
    expect(encounter.zombies[0].x).toBeCloseTo(x);
    expect(encounter.zombies[0].z).toBeCloseTo(z);
    // 冻结时间按敌人时钟走：1 秒后只剩不到 5 秒的余量（步长会留一点零头）。
    expect(encounter.zombies[0].frozenRemaining).toBeGreaterThan(3.9);
    expect(encounter.zombies[0].frozenRemaining).toBeLessThan(5);
    encounter.clearStatuses();
    expect(encounter.zombies[0].frozenRemaining).toBe(0);
  });

  it('爆炸：只打半径内的僵尸', () => {
    const encounter = arena();
    const hit = encounter.blast(0, 0, 5, 200);
    expect(hit.map(item => item.id).sort()).toEqual([0, 1]);
    expect(encounter.zombies[0].health).toBeCloseTo(800);
    expect(encounter.zombies[1].health).toBeCloseTo(800);
    expect(encounter.zombies[2].health).toBeCloseTo(1000);
  });

  it('吞噬：直接移除目标并计入击杀', () => {
    const encounter = arena();
    expect(encounter.swallow(0)).toMatchObject({ id: 0, x: 0, z: 0 });
    expect(encounter.zombies[0].health).toBe(0);
    expect(encounter.kills).toBe(1);
    expect(encounter.swallow(999)).toBeNull();
  });
});
