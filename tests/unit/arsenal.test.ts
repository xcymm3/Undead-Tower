import { describe, expect, it } from 'vitest';
import { Arsenal } from '../../src/game/arsenal';
import { WEAPONS, WEAPON_IDS } from '../../src/game/weapons';

describe('独立弹匣与协调切枪', () => {
  it('中点才替换模型对应的武器，切枪不补弹且不能开火', () => {
    // 切到 P90：弹容 50，切枪不补弹，所以第一发打完就是 49。
    const p90 = WEAPON_IDS.indexOf('p90');
    const a = new Arsenal(); a.fire(); a.update(0.2); a.request(p90);
    expect(a.active).toBe(0); expect(a.fire()).toBe(false);
    a.update(0.19); expect(a.active).toBe(0);
    a.update(0.02); expect(a.active).toBe(p90); expect(a.fire()).toBe(false);
    a.update(0.2); expect(a.fire()).toBe(true); expect(a.gun.ammo).toBe(49);
    a.update(0.2); a.request(0); a.update(0.4);
    expect(a.gun.ammo).toBe(29); expect(a.shots).toBe(2);
  });
  it('装填不被切枪截断，完成后收枪；新请求覆盖排队目标', () => {
    const a = new Arsenal(); a.fire(); a.reload();
    expect(a.reloadQueued).toBe(true); a.update(WEAPONS[0].fireDuration); expect(a.gun.reloading).toBe(true);
    a.request(3); a.request(4); a.update(0.4);
    expect(a.active).toBe(0); expect(a.switching).toBe(false); expect(a.fire()).toBe(false);
    a.update(1.15); expect(a.gun.ammo).toBe(30); expect(a.switching).toBe(true);
    a.update(0.4); expect(a.active).toBe(4);
  });
  it('拔枪时的新请求排队，暂停零时间不推进，重开清空所有状态', () => {
    const a = new Arsenal(); a.request(2); a.update(0.25); expect(a.active).toBe(2);
    a.request(4); const progress = a.switchProgress; a.update(0); expect(a.switchProgress).toBe(progress);
    a.update(0.15); a.update(0.4); expect(a.active).toBe(4);
    a.reset(); expect(a.active).toBe(0); expect(a.pending).toBe(false); expect(a.switching).toBe(false);
    expect(a.guns.map(gun => gun.ammo)).toEqual(WEAPONS.map(gun => gun.capacity));
  });
  it('手动换弹在动作结束后立即开始，刚开火时则排队', () => {
    const pistol = WEAPON_IDS.indexOf('pistol');
    const idle = new Arsenal(); idle.active = pistol; idle.requested = pistol;
    idle.gun.ammo = 5;
    expect(idle.reload()).toBe(true);
    expect(idle.gun.reloading).toBe(true);
    expect(idle.reloadQueued).toBe(false);

    const firing = new Arsenal(); firing.active = pistol; firing.requested = pistol;
    firing.gun.ammo = 5; firing.gun.fireRemaining = firing.gun.definition.fireDuration;
    expect(firing.reload()).toBe(true);
    expect(firing.gun.reloading).toBe(false);
    expect(firing.reloadQueued).toBe(true);
    firing.update(firing.gun.definition.fireDuration);
    expect(firing.gun.reloading).toBe(true);
  });
});
