import { WEAPONS } from './weapons';
import type { WeaponDefinition } from './weapons';

export class Firearm {
  ammo: number;
  shots = 0;
  cooldown = 0;
  fireRemaining = 0;
  reloadRemaining = 0;
  reloadEmpty = false;
  private reloadTotal = 0;
  private offhandDelay: number | null = null;
  lastShotOffhand = false;
  get offhandPending() { return this.offhandDelay !== null; }
  get offhandReady() { return this.offhandDelay !== null && this.offhandDelay <= 1e-8; }
  constructor(public definition: WeaponDefinition = WEAPONS[0]) { this.definition = { ...definition }; this.ammo = definition.capacity; }
  get reloading() { return this.reloadRemaining > 0; }
  get canActivateSkill() { return !this.reloading || (this.definition.id === 'rifle' && this.ammo === 0); }
  startAmmoOverload() {
    if (this.definition.id === 'rifle' && this.ammo === 0 && this.reloading) {
      this.reloadRemaining = 0;
      this.reloadTotal = 0;
      this.reloadEmpty = false;
    }
  }
  get reloadProgress() { return this.reloading ? 1 - this.reloadRemaining / this.reloadTotal : 1; }
  get animationProgress() { return this.reloadProgress; }
  get fireProgress() { return this.fireRemaining > 0 ? 1 - this.fireRemaining / this.definition.fireDuration : 1; }
  fire(infiniteAmmo = false, dualPistol = false): boolean {
    if (this.cooldown > 1e-8 || (!infiniteAmmo && this.ammo === 0)) return false;
    if (this.reloading || this.offhandPending) return false;
    this.lastShotOffhand = false;
    if (!infiniteAmmo) this.ammo--;
    this.shots++;
    this.cooldown = this.definition.interval;
    if (dualPistol && this.definition.id === 'pistol' && this.ammo > 0) this.offhandDelay = this.cooldown / 2;
    this.fireRemaining = this.definition.fireDuration;
    return true;
  }
  fireOffhand(): boolean {
    if (!this.offhandReady) return false;
    this.offhandDelay = null;
    this.lastShotOffhand = true;
    this.ammo--; this.shots++;
    this.fireRemaining = this.definition.fireDuration;
    return true;
  }
  reload(): boolean {
    if (this.reloading || this.offhandPending || this.ammo === this.definition.capacity) return false;
    this.reloadEmpty = this.ammo === 0;
    this.reloadTotal = this.definition.reloadDuration;
    this.reloadRemaining = this.reloadTotal;
    this.fireRemaining = 0;
    return true;
  }
  update(delta: number) {
    if (this.offhandDelay !== null) this.offhandDelay = Math.max(0, this.offhandDelay - delta);
    this.cooldown = Math.max(0, this.cooldown - delta);
    this.fireRemaining = Math.max(0, this.fireRemaining - delta);
    if (this.reloading) {
      this.reloadRemaining = Math.max(0, this.reloadRemaining - delta);
      if (this.reloadRemaining === 0) this.ammo = this.definition.capacity;
    }
  }
  reset() {
    this.offhandDelay = null; this.lastShotOffhand = false;
    this.ammo = this.definition.capacity; this.shots = 0; this.cooldown = 0; this.fireRemaining = 0;
    this.reloadRemaining = 0; this.reloadTotal = 0; this.reloadEmpty = false;
  }
}
