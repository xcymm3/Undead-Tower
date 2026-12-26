import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { robotPortrait, robotSeries } from '../../src/game/robotPortrait';
import { ZOMBIE_KINDS } from '../../src/game/config';

describe('机器人图鉴', () => {
  it('全部机型都有独立的透明本地立绘，无需预热 WebGL 或读取旧头像缓存', () => {
    expect(Object.keys(robotSeries).sort()).toEqual([...ZOMBIE_KINDS].sort());
    const seen = new Set<string>();
    for (const kind of ZOMBIE_KINDS) {
      const path = robotPortrait(kind);
      expect(path).toBe(`./robots/${kind}.png`);
      const png = readFileSync(`public/${path}`);
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]]).toEqual([384, 384, 6]);
      seen.add(png.toString('base64'));
    }
    expect(seen.size).toBe(ZOMBIE_KINDS.length);
  });
});
