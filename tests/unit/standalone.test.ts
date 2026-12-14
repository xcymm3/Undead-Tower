import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import assets from '../../configs/assets.json';
import { WEAPONS } from '../../src/game/weapons';

describe('独立版本地资源', () => {
  it('所有非空配置都指向随包文件，未提供的音频可以留空', () => {
    for (const [key, path] of Object.entries(assets)) {
      if (!path) {
        expect(key).toMatch(/^(bgm|sfx)_/);
        continue;
      }
      expect(path).toMatch(/^\.\/(comic|audio)\//);
      expect(path).not.toContain('..');
      expect(existsSync('public/' + path)).toBe(true);
    }
  });

  it('菜单预加载的五张立绘和部署界面共用本地文件', () => {
    const html = readFileSync('index.html', 'utf8');
    for (const weapon of WEAPONS) {
      const path = './armory/' + weapon.id + '.webp';
      expect(html).toContain(path);
      expect(existsSync('public/' + path)).toBe(true);
    }
  });
});
