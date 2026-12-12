import { describe, expect, it } from 'vitest';
import { weaponAssetUrl } from '../../src/game/weaponAssets';
import { WEAPON_MODEL_URLS } from '../../src/game/weapon';
import { WEAPON_IDS } from '../../src/game/weapons';

const base = 'https://example.com/preview/index.html';

describe('枪械模型地址', () => {
  it('五把枪都有随包发布的模型地址', () => {
    for (const id of WEAPON_IDS) {
      expect(typeof WEAPON_MODEL_URLS[id]).toBe('string');
      expect(WEAPON_MODEL_URLS[id].length).toBeGreaterThan(0);
    }
    expect(new Set(WEAPON_IDS.map(id => WEAPON_MODEL_URLS[id])).size).toBe(WEAPON_IDS.length);
  });

  it('按页面基准解析相对地址', () => {
    expect(weaponAssetUrl('./assets/rifle-abc.glb', 0, base)).toBe('https://example.com/preview/assets/rifle-abc.glb');
  });

  it('重试时追加查询参数，已有查询串则用 & 连接', () => {
    expect(weaponAssetUrl('./assets/rifle-abc.glb', 1, base)).toBe('https://example.com/preview/assets/rifle-abc.glb?retry=1');
    expect(weaponAssetUrl('./assets/rifle-abc.glb?x=1', 2, base)).toBe('https://example.com/preview/assets/rifle-abc.glb?x=1&retry=2');
  });

  it('绝对地址同样支持重试参数，不会被页面基准改写', () => {
    const cdn = 'https://file.craft.qq.com/Game/models/rifle.glb';
    expect(weaponAssetUrl(cdn, 0, base)).toBe(cdn);
    expect(weaponAssetUrl(cdn, 2, base)).toBe(`${cdn}?retry=2`);
  });
});
