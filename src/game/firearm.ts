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
  fire(infiniteAmmo = false): boolean {
    if (this.cooldown > 1e-8 || (!infiniteAmmo && this.ammo === 0)) return false;
    if (this.reloading) return false;
    if (!infiniteAmmo) this.ammo--;
    this.shots++;
    this.cooldown = this.definition.interval;
    this.fireRemaining = this.definition.fireDuration;
    return true;
  }
  reload(): boolean {
    if (this.reloading || this.ammo === this.definition.capacity) return false;
    this.reloadEmpty = this.ammo === 0;
    this.reloadTotal = this.definition.reloadDuration;
    this.reloadRemaining = this.reloadTotal;
    this.fireRemaining = 0;
    return true;
  }
  update(delta: number) {
    this.cooldown = Math.max(0, this.cooldown - delta);
    this.fireRemaining = Math.max(0, this.fireRemaining - delta);
    if (this.reloading) {
      this.reloadRemaining = Math.max(0, this.reloadRemaining - delta);
      if (this.reloadRemaining === 0) this.ammo = this.definition.capacity;
    }
  }
  reset() {
    this.ammo = this.definition.capacity; this.shots = 0; this.cooldown = 0; this.fireRemaining = 0;
    this.reloadRemaining = 0; this.reloadTotal = 0; this.reloadEmpty = false;
  }
}
