import { describe, expect, it } from 'vitest';
import { Encounter, type Zombie } from '../../src/game/encounter';
import { CrowdMovement } from '../../src/game/movement';
import { bodyHits, bodyHitsFor, look, makePose, poseZombie } from '../../src/game/zombieRig';

const walker = (): Zombie => ({ id: 1, kind: 'normal', x: 0, z: -20, health: 100, maxHealth: 100, armorHealth: 0, bornAt: 0, downTime: 0 });

describe('僵尸骨骼步态', () => {
  it('步态相位随实际位移推进，死亡后不再判定行走', () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    const z = walker();
    encounter.zombies = [z];
    new CrowdMovement().advance(encounter.zombies, 0.1, 2.1);
    const moved = z.gait ?? 0;
    expect(moved).toBeGreaterThan(0);
    expect(z.walking).toBe(true);

    const blocked = walker();
    blocked.health = 0;
    encounter.zombies = [blocked];
    new CrowdMovement().advance(encounter.zombies, 0.1, 2.1);
    expect(blocked.walking).toBe(false);
  });

  it('不同相位给出不同的四肢姿态，动画不会卡在同一帧', () => {
    const encounter = new Encounter();
    encounter.reset('survival', 'hard');
    const z = walker();
    encounter.zombies = [z];
    const a = makePose(), b = makePose();
    poseZombie({ ...z, gait: 0, walking: true }, encounter, a);
    poseZombie({ ...z, gait: Math.PI, walking: true }, encounter, b);
    const leg = a[1].elements, other = b[1].elements;
    expect(Array.from(leg)).not.toEqual(Array.from(other));
  });

  it('巨人不再有地狱形态：berserk 标记不换模型，命中体跟着种类走', () => {
    const giant: Zombie = { ...walker(), id: 3, kind: 'giant', health: 20000, maxHealth: 20000 };
    const marked: Zombie = { ...giant, berserk: true };
    expect(look(giant).startsWith('giant-')).toBe(true);
    expect(bodyHitsFor(giant)).toBe(bodyHits('giant'));
    // 即使旧数据里带着 berserk 标记，巨型僵尸也仍然是巨人模型与巨人命中体。
    expect(look(marked).startsWith('giant-')).toBe(true);
    expect(bodyHitsFor(marked)).toBe(bodyHits('giant'));
    expect(look({ ...giant, enraged: true })).toBe('giant-3-0-0');
  });
});
