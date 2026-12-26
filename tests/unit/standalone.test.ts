import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import assets from '../../configs/assets.json';
import { WEAPONS } from '../../src/game/weapons';

describe('独立版本地资源', () => {
  it('音频槽位可留空，已填写的音频必须随包提供', () => {
    expect(assets).toMatchObject({
      bgm_menu: expect.any(String), bgm_battle: expect.any(String), bgm_boss: expect.any(String),
    });
    for (const weapon of WEAPONS) expect(assets).toHaveProperty('sfx_gunshot_' + weapon.id, expect.any(String));
    for (const [key, path] of Object.entries(assets)) {
      expect(key).toMatch(/^(bgm|sfx)_/);
      if (path === '') continue;
      expect(path).toMatch(/^\.\/audio\//);
      expect(path).not.toContain('..');
      expect(existsSync('public/' + path)).toBe(true);
    }
  });

  it('归档漫画不会从公共目录发布，也不在启动时预取', () => {
    expect(existsSync('public/comic')).toBe(false);
    for (const file of ['index.html', 'src/main.ts', 'src/App.tsx']) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/comic\/|prefetchComicPanels|archive\/prologue|comic\.css/i);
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
