import { expect, it } from 'vitest';
import { Raycaster, Vector3 } from 'three';
import { Encounter } from '../../src/game/encounter';
import { ZombieField } from '../../src/game/zombies';
import { createShot, projectileHits } from '../../src/game/combat';
import { freshLevels, weaponStats } from '../../src/game/rogue';

it('狙击枪平时只命中一个目标，只有技能期间才贯穿', () => {
  const levels = freshLevels();
  const encounter = new Encounter();
  encounter.reset('survival', 'hard');
  encounter.zombies = [{ id: 7, x: 0, z: -20 }, { id: 3, x: 0, z: -24 }].map(z => ({
    ...z, kind: 'normal' as const, health: 1000, maxHealth: 1000, armorHealth: 0, bornAt: 0, downTime: 0,
  }));
  const field = new ZombieField();
  field.sync(encounter);
  try {
    const ray = new Raycaster(new Vector3(0, 1.2, 9), new Vector3(0, 0, -1));
    const hits = ray.intersectObject(field);
    const ids = (active: boolean) => projectileHits(hits, hit => field.decode(hit), createShot(weaponStats('sniper', levels), levels, active, () => 0.99).targetLimit)
      .map(hit => field.decode(hit)?.id);
    expect(ids(false)).toEqual([7]);
    expect(ids(true)).toEqual([7, 3]);
  } finally {
    field.dispose();
  }
});
