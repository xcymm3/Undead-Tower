import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { Encounter } from '../../src/game/encounter';
import { ZombieField } from '../../src/game/zombies';
import { createShot, hitWithShot, laserShare, penetrationScale, projectileHits, warlordDamageScale, warlordRadius } from '../../src/game/combat';
import { freshLevels, weaponStats, WARLORD_BASE_RADIUS } from '../../src/game/upgrades';

/**
 * 第二步：新增/改动专属技能在战斗结算层的行为。
 * 全部走真实 Encounter 与真实射线（ZombieField 命中体），不复刻公式。
 */
const zombie = (id: number, x: number, z: number, health = 1000, kind: 'normal' | 'bucket' = 'normal', armorHealth = 0) => ({
  id, kind, health, maxHealth: health, armorHealth, x, z, bornAt: 0, downTime: 0,
});

function arena(zombies: ReturnType<typeof zombie>[]) {
  const encounter = new Encounter();
  encounter.reset('survival', 'hard');
  encounter.zombies = zombies;
  return encounter;
}

describe('冰冻：真实命中 → 冻结 → 解冻', () => {
  it('冰冻期间位置完全不变，解冻后恢复移动', () => {
    const encounter = arena([zombie(1, 0, -15)]);
    const target = () => encounter.zombies[0];
    // 冰冻入口在 Game（技能期间命中才冻），这里直接验证 Encounter 的冻结表现。
    encounter.freeze(1, 5);
    expect(target().frozenRemaining).toBeCloseTo(5);

    const x = target().x, z = target().z;
    encounter.update(1, () => null);
    expect(target().x).toBeCloseTo(x);
    expect(target().z).toBeCloseTo(z);
    expect(target().frozenRemaining).toBeGreaterThan(3.9);
    expect(target().frozenRemaining).toBeLessThan(5);

    encounter.update(5, () => null);
    expect(target().frozenRemaining ?? 0).toBe(0);
    expect(Math.hypot(target().x - x, target().z - z)).toBeGreaterThan(0.2);
  });
});

describe('爆炸：只结算半径内的敌人', () => {
  it('半径 5 米：4.9 米内受伤、5.2 米外不掉血，返回命中列表', () => {
    const encounter = arena([zombie(0, 0, 0), zombie(1, 4.9, 0), zombie(2, 5.2, 0)]);
    const hits = encounter.blast(0, 0, 5, 300);
    expect(hits.map(hit => hit.id).sort()).toEqual([0, 1]);
    // 命中项带上实际扣血量：伤害数字直接用它，不再自己重算一遍。
    expect(hits.map(hit => hit.damage)).toEqual([300, 300]);
    expect(encounter.zombies[0].health).toBe(700);
    expect(encounter.zombies[1].health).toBe(700);
    expect(encounter.zombies[2].health).toBe(1000);
    // 爆炸击杀要计入本局击杀数。
    expect(encounter.blast(0, 0, 5, 5000).filter(hit => hit.killed).length).toBe(2);
    expect(encounter.kills).toBe(2);
  });

  it('护甲与本体同时承伤：护甲被打穿后变普通僵尸', () => {
    const encounter = arena([zombie(9, 0, 0, 1000, 'bucket', 400)]);
    encounter.blast(0, 0, 5, 300);
    const armored = encounter.zombies[0];
    // 既有规则：护甲按伤害量扣（上限为本次伤害），本体也吃同样的伤害。
    expect(armored.armorHealth).toBe(100);
    expect(armored.health).toBe(700);
    expect(armored.kind).toBe('bucket');

    // 再补一发打穿护甲：护甲归零，外观退化成普通僵尸。
    encounter.blast(0, 0, 5, 200);
    expect(armored.armorHealth).toBe(0);
    expect(armored.health).toBe(500);
    expect(armored.kind).toBe('normal');
  });

  it('非法半径与伤害不会误伤', () => {
    const encounter = arena([zombie(0, 0, 0)]);
    expect(encounter.blast(0, 0, 0, 300)).toHaveLength(0);
    expect(encounter.blast(0, 0, -5, 300)).toHaveLength(0);
    expect(encounter.blast(0, 0, 5, -1)).toHaveLength(0);
    expect(encounter.zombies[0].health).toBe(1000);
  });
});

describe('吞噬：直接移除目标并计入击杀', () => {
  it('返回被吞的坐标，目标血量归零，重复吞噬同一只返回 null', () => {
    const encounter = arena([zombie(7, 2, -4, 500, 'normal', 200)]);
    const spot = encounter.swallow(7);
    expect(spot).toEqual({ id: 7, kind: 'normal', x: 2, z: -4 });
    expect(encounter.zombies[0].health).toBe(0);
    expect(encounter.kills).toBe(1);
    expect(encounter.swallow(7)).toBeNull();
  });
});

describe('激光：真实射线上的直线敌人同伤', () => {
  it('一条射线穿过三只僵尸，每只吃到同样的 20%×纳米伤害，不爆头不暴击', () => {
    const levels = { ...freshLevels(), sniper_laser: 1, sniper_nano: 1 };
    const stats = weaponStats('sniper', levels);
    const encounter = arena([zombie(0, 0, -15), zombie(1, 0, -20), zombie(2, 0, -25)]);
    const field = new ZombieField();
    field.sync(encounter);
    try {
      const ray = new Raycaster(new Vector3(0, 1.2, 9), new Vector3(0, 0, -1), 0, 180);
      const contacts = projectileHits(ray.intersectObject(field), hit => field.decode(hit), Infinity);
      expect(contacts.map(hit => field.decode(hit)?.id)).toEqual([0, 1, 2]);

      // 与 Game.laserStrike 相同的结算：固定伤害、head=false。
      const damage = stats.damage * laserShare(levels, false);
      expect(laserShare(levels, false)).toBeCloseTo(0.4);
      for (const contact of contacts) {
        const hit = field.decode(contact);
        if (!hit) break;
        encounter.hit(hit.id, false, damage);
      }
      expect(encounter.zombies.map(item => item.health)).toEqual([1000 - damage, 1000 - damage, 1000 - damage]);
    } finally {
      field.dispose();
    }
  });

  it('激光遇到世界墙面就停止，墙后的敌人不掉血', () => {
    const levels = { ...freshLevels(), sniper_laser: 1 };
    const stats = weaponStats('sniper', levels);
    const encounter = arena([zombie(0, 0, -15), zombie(1, 0, -20), zombie(2, 0, -25)]);
    const field = new ZombieField();
    const wall = new Mesh(new BoxGeometry(20, 10, 0.1), new MeshBasicMaterial());
    wall.position.set(0, 1.25, -22);
    wall.updateMatrixWorld(true);
    field.sync(encounter);
    try {
      const ray = new Raycaster(new Vector3(0, 1.2, 9), new Vector3(0, 0, -1), 0, 180);
      const contacts = projectileHits(ray.intersectObjects([field, wall], false), hit => field.decode(hit), Infinity);
      const touched: number[] = [];
      const damage = stats.damage * laserShare(levels, false);
      for (const contact of contacts) {
        const hit = field.decode(contact);
        if (!hit) break;
        touched.push(hit.id);
        encounter.hit(hit.id, false, damage);
      }
      expect(touched).toEqual([0, 1]);
      expect(encounter.zombies[2].health).toBe(1000);
    } finally {
      field.dispose();
      (field.material as MeshBasicMaterial).dispose();
      wall.geometry.dispose();
      wall.material.dispose();
    }
  });
});

describe('战争之王：基础半径较原版 +30%，爆炸伤害随当前弹匣剩余提升', () => {
  it('基础半径 5 → 6.5 米；每剩 1 发爆炸伤害 +10%', () => {
    expect(WARLORD_BASE_RADIUS).toBe(6.5);
    expect(WARLORD_BASE_RADIUS / 5).toBeCloseTo(1.3, 6);
    expect(warlordRadius(0)).toBeCloseTo(6.5);
    expect(warlordRadius(20)).toBeCloseTo(6.5);
    expect(warlordRadius(200)).toBeCloseTo(6.5);
    expect(warlordDamageScale(0)).toBeCloseTo(1);
    expect(warlordDamageScale(10)).toBeCloseTo(2);

    // 6 米仍在新的 6.5 米半径内：空弹也能炸到（半径不再依赖备弹）。
    const empty = arena([zombie(5, 6, 0, 5000)]);
    empty.blast(0, 0, warlordRadius(0), 300);
    expect(empty.zombies[0].health).toBe(4700);
    // 7 米已经超出 6.5 米，炸不到。
    const far = arena([zombie(5, 7, 0, 5000)]);
    far.blast(0, 0, warlordRadius(50), 300);
    expect(far.zombies[0].health).toBe(5000);
  });
});

describe('以暴制暴：真实射线上的逐层衰减', () => {
  it('同一发穿透弹穿过三只，后续目标依次吃 100% / 50% / 25% 伤害', () => {
    const levels = { ...freshLevels(), sniper_retaliate: 1 };
    const stats = weaponStats('sniper', levels);
    const encounter = arena([zombie(0, 0, -15, 5000), zombie(1, 0, -20, 5000), zombie(2, 0, -25, 5000)]);
    const field = new ZombieField();
    field.sync(encounter);
    try {
      // 技能期穿透不设上限，命中阶段按序号套 penetrationScale。
      const shot = createShot(stats, levels, true, () => 0.99);
      expect(shot.targetLimit).toBe(Infinity);
      const ray = new Raycaster(new Vector3(0, 1.2, 9), new Vector3(0, 0, -1), 0, 180);
      const contacts = projectileHits(ray.intersectObject(field), hit => field.decode(hit), shot.targetLimit);
      expect(contacts).toHaveLength(3);
      contacts.forEach((contact, index) => {
        const hit = field.decode(contact);
        if (!hit) return;
        hitWithShot(encounter, shot, hit.id, false, 0, penetrationScale(1, index));
      });
      const base = stats.damage;         // 基础暴击率 10%：0.99 的随机数不暴击，按普通伤害衰减
      expect(encounter.zombies[0].health).toBeCloseTo(5000 - base);
      expect(encounter.zombies[1].health).toBeCloseTo(5000 - base * 0.5);
      expect(encounter.zombies[2].health).toBeCloseTo(5000 - base * 0.25);
    } finally { field.dispose(); }
  });
});
