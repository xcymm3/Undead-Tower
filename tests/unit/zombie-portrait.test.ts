import { describe, expect, it } from 'vitest';
import { clearZombiePortraits, zombiePortrait } from '../../src/game/zombiePortrait';
import { ZOMBIE_KINDS } from '../../src/game/config';

describe('怪物图鉴真实渲染', () => {
  it('无 WebGL 环境下对全部种类返回 null 且不抛错，界面回退到线稿', () => {
    clearZombiePortraits();
    for (const kind of ZOMBIE_KINDS) expect(zombiePortrait(kind)).toBeNull();
  });
});
