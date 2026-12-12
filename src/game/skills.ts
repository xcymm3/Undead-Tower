import type { SkillStats } from './upgrades';

export interface SkillSnapshot {
  remaining: number;
  cooldownRemaining: number;
  endedRemaining: number;
  active: boolean;
  /** 真常驻：没有持续时间、不会进冷却，也不接受再次激活。 */
  permanent: boolean;
  activations: number;
  /** 技能期是否真正无限子弹；雷霆领域会覆盖掉无限弹，HUD 必须读这个标志而不是只看 active。 */
  infiniteAmmo?: boolean;
}
/**
 * 冷却在持续时间结束后才开始：激活时只记下待生效的冷却，持续时间归零的那一刻才真正进入冷却。
 * 波次结束提前收招同样从收招这一刻开始冷却，玩家在任何情况下都不会在技能生效期间额外等冷却。
 *
 * 「以暴制暴」的常驻是独立状态：active 由 permanent 直接给出，而不是每帧把 remaining 托住，
 * 所以不会有倒计时、不会有 8 秒后自动结束，也不会在 HUD 上出现「剩余 7.9s」。
 */
export class ActiveSkill {
  remaining = 0;
  cooldownRemaining = 0;
  endedRemaining = 0;
  activations = 0;
  private held = false;
  private queuedCooldown = 0;
  private alwaysOn = false;

  get isPermanent() { return this.alwaysOn; }
  get active() { return this.alwaysOn || this.remaining > 0; }

  /** 每帧由武器与升级等级对齐；切枪或重新开局时自动撤销常驻。 */
  setPermanent(enabled: boolean) {
    if (this.alwaysOn === enabled) return;
    this.alwaysOn = enabled;
    if (!enabled) return;
    this.remaining = 0;
    this.cooldownRemaining = 0;
    this.queuedCooldown = 0;
    this.endedRemaining = 0;
  }

  press(stats: SkillStats, allowed: boolean) {
    if (this.alwaysOn) return false;
    if (this.held) return false;
    this.held = true;
    if (!allowed || this.active || this.cooldownRemaining > 1e-8) return false;
    this.remaining = stats.duration; this.queuedCooldown = stats.cooldown; this.endedRemaining = 0; this.activations++;
    return true;
  }
  release() { this.held = false; }
  update(delta: number) {
    if (this.alwaysOn || !Number.isFinite(delta) || delta <= 0) return;
    const before = this.remaining;
    this.endedRemaining = Math.max(0, this.endedRemaining - delta);
    this.remaining = Math.max(0, this.remaining - delta);
    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - delta);
    if (before > 0 && this.remaining === 0) {
      this.cooldownRemaining = this.queuedCooldown;
      this.queuedCooldown = 0;
      this.endedRemaining = Math.max(0, 1.6 - (delta - before));
    }
  }
  end() {
    if (this.remaining > 0) {
      this.remaining = 0;
      this.cooldownRemaining = Math.max(this.cooldownRemaining, this.queuedCooldown);
      this.queuedCooldown = 0;
    }
    this.endedRemaining = 0;
    this.release();
  }
  /** 无尽领域：技能生效期间被延长；常驻技能没有可延长的剩余时间。 */
  extend(seconds: number) {
    if (!this.alwaysOn && this.remaining > 0 && Number.isFinite(seconds) && seconds > 0) this.remaining += seconds;
  }
  reset() {
    this.alwaysOn = false;
    this.end(); this.cooldownRemaining = 0; this.queuedCooldown = 0; this.remaining = 0; this.activations = 0;
  }
  snapshot(): SkillSnapshot {
    return { remaining: this.remaining, cooldownRemaining: this.cooldownRemaining, endedRemaining: this.endedRemaining,
      active: this.active, permanent: this.alwaysOn, activations: this.activations };
  }
}
