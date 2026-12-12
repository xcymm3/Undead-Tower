import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/game/weapons';
import { freshLevels, weaponStats, skillStats } from '../../src/game/upgrades';
import { createShot, hitWithShot, finishShot, pistolRampScale, ammoCostPerShot, frenzyScale, penetrationScale, pierceHitCount } from '../../src/game/combat';
import { Firearm } from '../../src/game/firearm';
import { Encounter } from '../../src/game/encounter';

const gun = (id: 'pistol' | 'sniper') => WEAPONS.find(w => w.id === id)!;
const level = (patch: Record<string, number>) => ({ ...freshLevels(), ...patch });

function arena() {
  const encounter = new Encounter();
  const zombie = encounter.zombies[0];
  zombie.health = 1_000_000; zombie.maxHealth = 1_000_000;
  return { encounter, id: zombie.id };
}

describe('半自动手枪专属逐条生效', () => {
  it('爆炸基准跟随这一发：爆头与暴击都算进去（shotDamage）', () => {
    // 战争之王的爆炸用 hitWithShot 的 shotDamage，它必须包含爆头 ×2 与暴击 ×1.5，
    // 否则爆炸只会等于武器面板，看起来像「不跟随这一发」。
    const levels = level({ pistol_warlord: 1 });
    const panel = weaponStats('pistol', levels).damage;
    const { encounter, id } = arena();
    const shot = createShot(weaponStats('pistol', levels), levels, false, () => 0);
    const hit = hitWithShot(encounter, shot, id, true);
    expect(hit?.shotDamage).toBeCloseTo(panel * 3);
    // 同一发不开暴击时只有爆头 ×2，说明两个倍率都真的进了这个值。
    const { encounter: plainEncounter, id: plainId } = arena();
    const plainShot = createShot(weaponStats('pistol', levels), levels, false, () => .99);
    expect(hitWithShot(plainEncounter, plainShot, plainId, true)?.shotDamage).toBeCloseTo(panel * 2);
  });

  it('倾泻火力：技能期间爆头 ×7，且每发消耗四倍子弹（只剩一发也能打出去）', () => {
    const levels = level({ pistol_barrage: 1 });
    const normal = (() => {
      const { encounter, id } = arena();
      const shot = createShot(gun('pistol'), levels, false, () => 0.99);
      const health = encounter.zombies[0].health;
      hitWithShot(encounter, shot, id, true);
      return health - encounter.zombies[0].health;
    })();
    const inSkill = (() => {
      const { encounter, id } = arena();
      const shot = createShot(gun('pistol'), levels, true, () => 0.99);
      const health = encounter.zombies[0].health;
      hitWithShot(encounter, shot, id, true);
      return health - encounter.zombies[0].health;
    })();
    expect(normal).toBeGreaterThan(0);
    expect(inSkill).toBeCloseTo(normal * 7);
    expect(ammoCostPerShot('pistol', levels, true)).toBe(4);
    expect(ammoCostPerShot('pistol', levels, false)).toBe(1);
    expect(ammoCostPerShot('pistol', freshLevels(), true)).toBe(1);
    // 真实枪械确实扣四颗
    const firearm = new Firearm(gun('pistol'));
    expect(firearm.fire(false, ammoCostPerShot('pistol', levels, true))).toBe(true);
    expect(firearm.ammo).toBe(firearm.definition.capacity - 4);
    // 只剩一发时不再卡住：打掉这一发、弹匣归零，随后由 Arsenal 自动换弹
    firearm.cooldown = 0;
    firearm.ammo = 1;
    expect(firearm.fire(false, ammoCostPerShot('pistol', levels, true))).toBe(true);
    expect(firearm.ammo).toBe(0);
  });

  it('越战越勇：技能开启后每秒 +50%，10 秒封顶 +500%', () => {
    expect(pistolRampScale(1, 0)).toBeCloseTo(1);
    expect(pistolRampScale(1, 0.99)).toBeCloseTo(1);
    expect(pistolRampScale(1, 1)).toBeCloseTo(1.5);
    expect(pistolRampScale(1, 5)).toBeCloseTo(3.5);
    expect(pistolRampScale(1, 10)).toBeCloseTo(6);
    // 超过 10 秒不再涨；没拿到这条升级时永远 1 倍。
    expect(pistolRampScale(1, 30)).toBeCloseTo(6);
    expect(pistolRampScale(0, 30)).toBeCloseTo(1);
  });

  it('军备竞赛：每级 +150% 基础弹容', () => {
    expect(weaponStats('pistol', freshLevels()).capacity).toBe(15);
    expect(weaponStats('pistol', level({ pistol_armsrace: 1 })).capacity).toBe(Math.round(15 * 2.5));
    expect(weaponStats('pistol', level({ pistol_armsrace: 3 })).capacity).toBe(Math.round(15 * 5.5));
  });

  it('时来运转：每次开火按 1/2/3% 概率直接补满', () => {
    const levels = level({ pistol_luck: 3 });
    const shot = createShot(gun('pistol'), levels, false, () => 0.99);
    const hits = new Firearm(gun('pistol'));
    hits.ammo = 1;
    finishShot(shot, hits, () => 0.02);   // < 3%
    expect(hits.ammo).toBe(hits.definition.capacity);
    hits.ammo = 1;
    finishShot(shot, hits, () => 0.5);    // > 3%
    expect(hits.ammo).toBe(1);
    // 没有这条升级时永不触发
    hits.ammo = 1;
    finishShot(createShot(gun('pistol'), freshLevels(), false, () => 0.99), hits, () => 0);
    expect(hits.ammo).toBe(1);
  });
});

describe('狙击枪专属逐条生效', () => {
  it('重径枪管：每级 +150% 基础伤害', () => {
    const base = weaponStats('sniper', freshLevels()).damage;
    expect(weaponStats('sniper', level({ sniper_barrel: 1 })).damage).toBeCloseTo(base * 2.5);
    expect(weaponStats('sniper', level({ sniper_barrel: 3 })).damage).toBeCloseTo(base * 5.5);
  });

  it('以暴制暴：穿透每多穿一个目标，伤害再衰减 50%', () => {
    expect(penetrationScale(0, 3)).toBe(1);
    expect(penetrationScale(1, 0)).toBe(1);
    expect(penetrationScale(1, 1)).toBeCloseTo(0.5);
    expect(penetrationScale(1, 2)).toBeCloseTo(0.25);
    expect(penetrationScale(1, 3)).toBeCloseTo(0.125);
  });

  it('无限狙杀：技能期间开火回弹 +30%/级，命中概率按配置生效', () => {
    const levels = level({ sniper_endless: 3 });
    expect(skillStats('sniper', level({ sniper_endless: 1 })).ammoRefundChance).toBeCloseTo(0.3);
    expect(skillStats('sniper', level({ sniper_endless: 2 })).ammoRefundChance).toBeCloseTo(0.6);
    expect(skillStats('sniper', levels).ammoRefundChance).toBeCloseTo(0.9);
    const shot = createShot(gun('sniper'), levels, true, () => 0.99);
    const firearm = new Firearm(gun('sniper'));
    firearm.ammo = 1;
    finishShot(shot, firearm, () => 0.5);
    expect(firearm.ammo).toBe(2);
    firearm.ammo = 1;
    finishShot(shot, firearm, () => 0.95);
    expect(firearm.ammo).toBe(1);
    // 技能外不回弹
    firearm.ammo = 1;
    finishShot(createShot(gun('sniper'), levels, false, () => 0.99), firearm, () => 0.1);
    expect(firearm.ammo).toBe(1);
  });

  it('穿心射击：同一发内每多穿透一个敌人，伤害 +20%/级', () => {
    expect(frenzyScale(0, 5)).toBe(1);
    expect(frenzyScale(3, 0)).toBe(1);
    // 例：穿透 3 名敌人、1 级 → 100% / 120% / 140%
    expect(frenzyScale(1, 0)).toBeCloseTo(1);
    expect(frenzyScale(1, 1)).toBeCloseTo(1.2);
    expect(frenzyScale(1, 2)).toBeCloseTo(1.4);
    expect(frenzyScale(3, 2)).toBeCloseTo(2.2);
    // 同一发内按穿透序号递增：第 1 个目标 ×1，第 3 个目标 ×1.4（1 级）。
    expect(frenzyScale(1, 0)).toBeCloseTo(1);
    expect(frenzyScale(1, 2)).toBeCloseTo(1.4);
  });
});

describe('狙击形态：激光穿透与限时狂热', () => {
  it('激光穿透每 0.1 秒结算一次，且拿到后狙击技能不可用', async () => {
    const { LASER_TICK } = await import('../../src/game/upgrades');
    expect(LASER_TICK).toBe(0.1);
    const fs = await import('node:fs');
    const game = fs.readFileSync('src/game/Game.ts', 'utf8');
    // 技能可用性：狙击拿了激光穿透就一律拒绝。
    expect(game).toContain("!(this.selectedWeapon === 'sniper' && this.levels.sniper_laser > 0)");
  });

  it('两条狙击形态的描述不再写「互斥」', async () => {
    const { UPGRADES } = await import('../../src/game/upgrades');
    expect(UPGRADES.sniper_laser.detail).not.toContain('互斥');
    expect(UPGRADES.sniper_retaliate.detail).not.toContain('互斥');
    // 激光穿透的说明要写出新的结算间隔。
    expect(UPGRADES.sniper_laser.detail).toContain('0.1 秒');
    expect(UPGRADES.sniper_laser.detail).toContain('无法用技能');
  });

  it('穿心射击每级 +20%', async () => {
    const { UPGRADES } = await import('../../src/game/upgrades');
    expect(UPGRADES.sniper_frenzy.name).toBe('穿心射击');
    expect(UPGRADES.sniper_frenzy.detail).toContain('20%/级');
  });
});

describe('P90：怒火对冰冻生效 + 冰雪蔓延可重复触发', () => {
  const arena = () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    encounter.zombies = [{ id: 1, kind: 'normal', health: 100000, maxHealth: 100000, armorHealth: 0, x: 0, z: -14, bornAt: 0, downTime: 0 }];
    return encounter;
  };

  it('减速与冰冻都吃「冰雪之怒」的额外伤害', () => {
    const levels = level({ p90_wrath: 1 });
    const shot = createShot(gun('p90'), levels, false, () => .99);
    const plain = arena();
    const base = hitWithShot(plain, shot, 1, false)!.damage;
    const slowed = arena(); slowed.slow(1, .5, 5);
    const frozen = arena(); frozen.freeze(1, 5);
    expect(hitWithShot(slowed, shot, 1, false)!.damage / base).toBeCloseTo(3, 2);
    // 冻住的目标同样吃 +200%，改成 chilled 判定之前这里是 1 倍。
    expect(hitWithShot(frozen, shot, 1, false)!.damage / base).toBeCloseTo(3, 2);
  });

  it('同一只僵尸可以反复被冻住：冻结时长会刷新', () => {
    const encounter = arena();
    encounter.freeze(1, 2);
    expect(encounter.zombies[0].frozenRemaining).toBe(2);
    encounter.update(1, () => null);
    expect(encounter.zombies[0].frozenRemaining).toBeCloseTo(1, 1);
    // 再冻一次：时长重新拉满，而不是「已经冻过就无效」。
    expect(encounter.freeze(1, 2)).toBe(true);
    expect(encounter.zombies[0].frozenRemaining).toBe(2);
  });

  it('连续命中同一目标可以多次触发冰雪蔓延（计满就清零重来）', async () => {
    const fs = await import('node:fs');
    const game = fs.readFileSync('src/game/Game.ts', 'utf8');
    // 命中同一目标累加，满 10 次清零并减速最近 5 个未被控住的敌人 —— 清零后重新累计，可反复触发。
    expect(game).toContain('this.spreadHits = targetHit.id === this.spreadTarget ? this.spreadHits + 1 : 1;');
    expect(game).toContain('if (this.spreadHits >= SPREAD_HITS_REQUIRED) {');
    expect(game).toContain('this.spreadHits = 0;');
    expect(game).toContain('this.slowNearest(end.x, end.z, SPREAD_SLOW_TARGETS);');
  });
});
