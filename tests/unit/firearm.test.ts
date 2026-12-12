import { describe, expect, it } from 'vitest';
import { Firearm } from '../../src/game/firearm';
import { CONFIG } from '../../src/game/config';

describe('射击与装填', () => {
  it('每次有效开火消耗一发，冷却中拒绝重复射击', () => {
    const gun = new Firearm();
    expect(gun.fire()).toBe(true);
    expect(gun.fire()).toBe(false);
    expect(gun.ammo).toBe(29);
    expect(gun.shots).toBe(1);
    gun.update(CONFIG.weapon.interval);
    expect(gun.fire()).toBe(true);
  });
  it('空弹匣不会产生额外射击，换弹期间禁止开火', () => {
    const gun = new Firearm();
    for (let i = 0; i < 30; i++) { expect(gun.fire()).toBe(true); gun.update(CONFIG.weapon.interval); }
    expect(gun.fire()).toBe(false);
    expect(gun.ammo).toBe(0);
    expect(gun.reload()).toBe(true);
    expect(gun.reload()).toBe(false);
    expect(gun.reloadEmpty).toBe(true);
    gun.update(1.549);
    expect(gun.fire()).toBe(false);
    expect(gun.ammo).toBe(0);
    gun.update(0.0011);
    expect(gun.ammo).toBe(30);
    expect(gun.fire()).toBe(true);
  });
  it('战术换弹也在 1.55 秒完成，重复换弹不重置进度', () => {
    const gun = new Firearm(); gun.fire(); gun.reload();
    expect(gun.reloadRemaining).toBe(1.55); expect(gun.reloadEmpty).toBe(false);
    gun.update(0.4); const remaining = gun.reloadRemaining;
    expect(gun.reload()).toBe(false); expect(gun.reloadRemaining).toBe(remaining);
    expect(gun.ammo).toBe(29); expect(gun.fire()).toBe(false);
    gun.update(1.15); expect(gun.ammo).toBe(30); expect(gun.reloading).toBe(false);
  });
  it('replay 只重放开火动作：不扣弹、不进冷却、不打断换弹排队', () => {
    // 死神之枪的 4 连发靠它补动作：弹容被锁在 1 发，扣弹会把连发打断成换弹。
    const gun = new Firearm();
    gun.fire();
    const ammo = gun.ammo, cooldown = gun.cooldown;
    gun.update(gun.definition.fireDuration);
    expect(gun.fireRemaining).toBe(0);
    gun.replay();
    expect(gun.fireRemaining).toBe(gun.definition.fireDuration);
    expect(gun.fireProgress).toBeLessThan(.01);
    expect(gun.ammo).toBe(ammo);
    expect(gun.cooldown).toBeLessThanOrEqual(cooldown);
    expect(gun.shots).toBe(2);
  });
  it('满弹匣不换弹，重置清除冷却与装填状态', () => {
    const gun = new Firearm();
    expect(gun.reload()).toBe(false);
    gun.fire(); gun.reload(); gun.reset();
    expect(gun.ammo).toBe(30);
    expect(gun.reloading).toBe(false);
    expect(gun.shots).toBe(0);
    expect(gun.fire()).toBe(true);
  });
});
