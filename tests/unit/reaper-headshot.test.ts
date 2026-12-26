import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { WEAPONS } from '../../src/game/weapons';
import { freshLevels, weaponStats } from '../../src/game/upgrades';
import { createShot, hitWithShot } from '../../src/game/combat';
import { Encounter } from '../../src/game/encounter';

const revolver = WEAPONS.find(weapon => weapon.id === 'revolver')!;
const reaperLevels = { ...freshLevels(), revolver_reaper: 1 };
const reaper = () => weaponStats('revolver', reaperLevels);

/** 血量足够高的靶子：一发打不死，才能读到完整伤害。 */
const arena = () => {
  const encounter = new Encounter();
  encounter.zombies = [{ id: 0, kind: 'giant', health: 100000, maxHealth: 100000, armorHealth: 0, x: 0, z: 0, bornAt: 0, downTime: 0 }];
  return encounter;
};

describe('死神之枪自动索敌打头', () => {
  it('额外 3 枪按爆头倍率结算，不再是身体伤害', () => {
    // 随机数 0.99 让这一发不暴击，只看爆头这一层。
    const shot = createShot(reaper(), reaperLevels, false, () => .99);
    const body = arena(), head = arena();
    hitWithShot(body, shot, 0, false);
    hitWithShot(head, shot, 0, true);
    const bodyDamage = 100000 - body.zombies[0].health;
    const headDamage = 100000 - head.zombies[0].health;
    expect(bodyDamage).toBeGreaterThan(0);
    expect(headDamage / bodyDamage).toBeCloseTo(shot.weapon.headMultiplier ?? 2);
  });

  it('连发结算传爆头标记，命中点、血喷与命中音效也走爆头', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/game/Game.ts'), 'utf8');
    expect(source).toContain('hitWithShot(this.encounter, extra, target.id, true, 0)');
    expect(source).toContain('this.blood.burst(point, direction, true, damage.armorHit ?? target.kind)');
    expect(source).toContain('else this.audio.hit(true);');
    // 自动索敌的弹道终点在头部高度，不是原来的 55% 胸口高度。
    expect(source).toContain('1.83 * zombieScale(target.kind) * .9');
    expect(source).not.toContain('1.83 * zombieScale(target.kind) * .55');
  });
});
