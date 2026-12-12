import { CROWD, ENEMY_RULES, SURVIVAL, zombieSpeed, zombieScale } from './config';
import type { Position, Zombie } from './encounter';
import type { Navigation } from './navigation';

const player = { x: SURVIVAL.playerX, z: SURVIVAL.playerZ };
interface Leg { start: Position; vx: number; vz: number; duration: number; }
interface Motion { zombie: Zombie; legs: Leg[]; legCount: number; avoidance: number; breachAt: number; blocked: boolean; }
interface Cell { list: Zombie[]; gen: number; }

/** 连续检测每条实际移动线段首次进入失败圆的时间，而非依赖剩余路径估算。 */
function breachTime(leg: Leg) {
  const x = leg.start.x - player.x, z = leg.start.z - player.z;
  const c = x * x + z * z - SURVIVAL.breachRadius ** 2;
  if (c <= 1e-8) return 0;
  const speed = Math.hypot(leg.vx, leg.vz);
  if (speed === 0 || Math.hypot(x, z) - SURVIVAL.breachRadius > speed * leg.duration + 1e-8) return Infinity;
  const b = x * leg.vx + z * leg.vz;
  const discriminant = b * b - speed * speed * c;
  if (b >= 0 || discriminant < -1e-8) return Infinity;
  const time = c / (-b + Math.sqrt(Math.max(0, discriminant)));
  return time <= leg.duration + 1e-8 ? Math.max(0, Math.min(leg.duration, time)) : Infinity;
}

/**
 * 先从同一帧位置计算所有方向，再统一移动，避免更新顺序造成单向推挤。
 *
 * 逐帧成本：这是单帧最大的一处对象工厂。`advance` 每帧为每只僵尸产出一个 Motion、
 * 一个 legs 数组、一个起点和一个 leg。这里把它们全部改成实例级池：
 * 网格用「代际标记 + 复用数组」代替 `clear() + new Map()`，Motion / Leg 只增长不重建。
 */
export class CrowdMovement {
  private cells = new Map<number, Cell>();
  private cellGen = 0;
  private motions: Motion[] = [];
  private motionCount = 0;
  private origin: Position = { x: 0, z: 0 };
  private target: Position = { x: 0, z: 0 };
  constructor(private navigation?: Navigation, private giantNavigation?: Navigation) {}

  /** 网格键：世界坐标经 separationRadius 取整后的 (x, z)。偏移量保证键非负且不冲突。 */
  private cellKey(x: number, z: number) { return (x + 4096) * 8192 + (z + 4096); }

  private rebuild(zombies: Zombie[]) {
    this.cellGen++;
    for (const zombie of zombies) if (zombie.health > 0) {
      const key = this.cellKey(Math.floor(zombie.x / CROWD.separationRadius), Math.floor(zombie.z / CROWD.separationRadius));
      let cell = this.cells.get(key);
      if (!cell) { cell = { list: [], gen: this.cellGen }; this.cells.set(key, cell); }
      else if (cell.gen !== this.cellGen) { cell.gen = this.cellGen; cell.list.length = 0; }
      cell.list.push(zombie);
    }
  }

  private separation(zombie: Zombie, tx: number, tz: number) {
    const cx = Math.floor(zombie.x / CROWD.separationRadius), cz = Math.floor(zombie.z / CROWD.separationRadius);
    let force = 0;
    for (let ix = cx - 3; ix <= cx + 3; ix++) {
      for (let iz = cz - 3; iz <= cz + 3; iz++) {
        const cell = this.cells.get(this.cellKey(ix, iz));
        if (!cell || cell.gen !== this.cellGen) continue;
        for (const other of cell.list) {
          if (other.id === zombie.id) continue;
          const dx = zombie.x - other.x, dz = zombie.z - other.z;
          const distance = Math.hypot(dx, dz);
          const separation = CROWD.separationRadius * (zombieScale(zombie.kind) + zombieScale(other.kind)) / 2;
          if (distance >= separation) continue;
          const lateral = distance > 1e-8 ? (dx * tx + dz * tz) / distance : 0;
          // 完全重叠或首尾排队时也能分开；按 ID 固定选择方向，不用逐帧随机摇摆。
          const side = Math.abs(lateral) < 0.1 ? (zombie.id < other.id ? -1 : 1) : lateral;
          force += side * (1 - distance / separation);
        }
      }
    }
    return Math.max(-1, Math.min(1, force));
  }

  private motionAt(index: number): Motion {
    let motion = this.motions[index];
    if (!motion) {
      motion = { zombie: null as unknown as Zombie, legs: [], legCount: 0, avoidance: 0, breachAt: Infinity, blocked: false };
      this.motions[index] = motion;
    }
    return motion;
  }

  private plan(zombie: Zombie, step: number, speed: number) {
    const navigation = zombie.kind === 'giant' ? this.giantNavigation ?? this.navigation : this.navigation;
    speed *= zombieSpeed(zombie.kind);
    if ((zombie.kind === 'berserker' || zombie.berserk) && zombie.enraged) speed *= ENEMY_RULES.berserker.speedMultiplier;
    if ((zombie.commandRemaining ?? 0) > 0) speed *= ENEMY_RULES.howler.speedMultiplier;
    if (zombie.kind === 'charger' && zombie.specialState === 'charging') speed *= ENEMY_RULES.charger.speedMultiplier;
    if (zombie.specialState === 'windup' || zombie.specialState === 'staggered') speed = 0;
    // 冰冻：完全不动（减速的上限只有 95%，冻住必须单独把速度归零）。
    if ((zombie.frozenRemaining ?? 0) > 0) speed = 0;
    if ((zombie.slowRemaining ?? 0) > 0) speed *= 1 - (zombie.slowFraction ?? 0);
    const motion = this.motionAt(this.motionCount++);
    motion.zombie = zombie; motion.legCount = 0; motion.avoidance = 0; motion.breachAt = Infinity; motion.blocked = false;
    if (step <= 0) return;
    const position = this.origin;
    position.x = zombie.x; position.z = zombie.z;
    const target = navigation ? navigation.waypoint(position, this.target) : player;
    if (!target) return;
    const dx = target.x - position.x, dz = target.z - position.z;
    const distance = Math.hypot(dx, dz);
    const ux = distance > 0 ? dx / distance : 0, uz = distance > 0 ? dz / distance : 0;
    const force = this.separation(zombie, uz, -ux);
    // 没有拥挤就立刻回到最短路线，不能因旧避让状态继续横向漂移。
    motion.avoidance = force === 0 ? 0 : (zombie.avoidance ?? 0) + (force - (zombie.avoidance ?? 0)) * (1 - Math.exp(-CROWD.steeringDamping * step));
    const remaining = Math.hypot(position.x - player.x, position.z - player.z) - SURVIVAL.breachRadius;
    const sideSpeed = motion.avoidance * Math.min(CROWD.maxLateralSpeed, speed * CROWD.lateralFraction);
    const lateral = Math.max(-speed * .8, Math.min(speed * .8, sideSpeed)) * Math.max(0, Math.min(1, remaining / CROWD.arrivalFade));
    const forward = Math.sqrt(Math.max(0, speed * speed - lateral * lateral));
    const leg = motion.legs[0] ?? (motion.legs[0] = { start: { x: 0, z: 0 }, vx: 0, vz: 0, duration: 0 });
    leg.start.x = position.x; leg.start.z = position.z;
    leg.vx = ux * forward + uz * lateral; leg.vz = uz * forward - ux * lateral;
    leg.duration = speed > 0 ? Math.min(step, distance / speed) : step;
    if (navigation && !navigation.clearSegment(position.x, position.z, position.x + leg.vx * leg.duration, position.z + leg.vz * leg.duration)) {
      // 同一侧移而在模型边缘来回抽动。
      // 静态碰撞优先于拥挤避让：取消横向力，沿已验证可通行的寻路线段前进。
      motion.avoidance = 0; leg.vx = ux * speed; leg.vz = uz * speed;
      if (!navigation.clearSegment(position.x, position.z, position.x + leg.vx * leg.duration, position.z + leg.vz * leg.duration)) { motion.blocked = true; return; }
    }
    motion.legCount = 1;
    let elapsed = 0;
    for (let i = 0; i < motion.legCount; i++) { const item = motion.legs[i]; motion.breachAt = Math.min(motion.breachAt, elapsed + breachTime(item)); elapsed += item.duration; }
  }

  advance(zombies: Zombie[], step: number, speed: number) {
    this.rebuild(zombies);
    // 尸体不会再推进步态；显式归零，避免保留死亡前的行走状态。
    for (const zombie of zombies) if (zombie.health <= 0) zombie.walking = false;
    this.motionCount = 0;
    // 狙击手这类原地单位不参与推进：不 plan 就不会出现在 motions 里，位置与步态保持静止。
    for (const zombie of zombies) {
      if (zombie.health <= 0) continue;
      if (zombie.stationary) { zombie.walking = false; continue; }
      this.plan(zombie, step, speed);
    }
    let duration = step, failed = false, breachedId: number | null = null;
    for (let i = 0; i < this.motionCount; i++) {
      const motion = this.motions[i];
      if (motion.breachAt < duration || (motion.breachAt === duration && (breachedId === null || motion.zombie.id < breachedId))) {
        duration = motion.breachAt; failed = true; breachedId = motion.zombie.id;
      }
    }
    for (let i = 0; i < this.motionCount; i++) {
      const motion = this.motions[i];
      const zombie = motion.zombie;
      const startX = zombie.x, startZ = zombie.z;
      let remaining = duration;
      for (let l = 0; l < motion.legCount; l++) {
        const leg = motion.legs[l];
        const time = Math.min(remaining, leg.duration);
        if (time > 0) {
          zombie.x = leg.start.x + leg.vx * time; zombie.z = leg.start.z + leg.vz * time;
          zombie.heading = Math.atan2(leg.vx, leg.vz);
        }
        remaining -= time;
        if (remaining <= 0) break;
      }
      zombie.avoidance = motion.avoidance;
      // 骨骼动画的步态相位按实际位移推进：被挡住时脚步也停，不会原地滑步。
      const moved = Math.hypot(zombie.x - startX, zombie.z - startZ);
      zombie.gait = (zombie.gait ?? 0) + moved * 4.762;
      zombie.walking = moved > 1e-5;
    }
    const blockedIds: number[] = [];
    for (let i = 0; i < this.motionCount; i++) if (this.motions[i].blocked) blockedIds.push(this.motions[i].zombie.id);
    return { duration, failed, breachedId, blockedIds };
  }
}
