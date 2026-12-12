import * as T from 'three';
import data from './zombie-library.json';
import { CONFIG, ENEMY_RULES, SURVIVAL, zombieScale, type ZombieKind } from './config';
import type { Encounter, Zombie } from './encounter';

type NativeKind = keyof typeof data.clips;
const nativeKind = (kind: ZombieKind): NativeKind =>
  kind === 'charger' ? 'football' : kind === 'wizard' || kind === 'howler' || kind === 'dancer' || kind === 'sniper' ? 'normal' : kind;
/** 实际使用的模型：种类直接对应骨骼，第 20 波不再替换成狂暴者。 */
const bodyKind = (z: Zombie): NativeKind => nativeKind(z.kind);
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
export const shapes = data.meshes.map((mesh) => {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(decode(mesh.p)), 3));
  g.setAttribute('normal', new T.BufferAttribute(new Float32Array(decode(mesh.n)), 3));
  g.setAttribute('color', new T.BufferAttribute(new Float32Array(decode(mesh.c)), 3));
  g.setAttribute(
    'metal',
    new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(mesh.metal ?? 0), 1),
  );
  g.setIndex(new T.BufferAttribute(new Uint16Array(decode(mesh.i)), 1));
  return g;
});
type Clip = { seconds: number; frames: number; trs: Float32Array };
const clips: Record<string, Record<string, Clip>> = {};
for (const [kind, entries] of Object.entries(data.clips)) {
  clips[kind] = Object.fromEntries(
    Object.entries(entries).map(([name, clip]) => [
      name,
      { ...clip, trs: new Float32Array(decode(clip.trs)) },
    ]),
  );
}
export interface Piece {
  bone: number;
  mesh: number;
}
export interface HitPart {
  bone: number;
  local: T.Matrix4;
  head: boolean;
  armor: boolean;
  color: number;
}
function affine(a: number[]) {
  return new T.Matrix4().set(
    a[0],
    a[3],
    a[6],
    a[9],
    a[1],
    a[4],
    a[7],
    a[10],
    a[2],
    a[5],
    a[8],
    a[11],
    0,
    0,
    0,
    1,
  );
}
const hitSets: Record<string, HitPart[]> = {};
for (const [kind, list] of Object.entries(data.hits)) {
  hitSets[kind] = list.map((tuple, index) => {
    const [bone, xf, head, armor] = tuple as [number, number[], boolean, boolean, boolean];
    return {
      bone,
      local: affine(xf),
      head,
      armor: armor || ((kind === 'cone' || kind === 'bucket') && index >= data.hits.normal.length),
      color:
        kind === 'cone' ? 0xf28a30 : kind === 'giant' ? 0x866746 : kind === 'football' ? 0xb83932 : 0xa2b1b5,
    };
  });
}
const skins: Record<string, Piece[]> = Object.fromEntries(
  Object.entries(data.groups).map(([key, list]) => [key, list.map(([bone, mesh]) => ({ bone, mesh }))]),
);
const extra: Partial<Record<ZombieKind, Piece[]>> = {};
const extraHits: Partial<Record<ZombieKind, HitPart[]>> = {};
type XYZ = [number, number, number];
function part(
  kind: ZombieKind,
  bone: number,
  color: number,
  pos: XYZ,
  size: XYZ,
  rotation: XYZ = [0, 0, 0],
  geometry: T.BufferGeometry = new T.BoxGeometry(1, 1, 1),
) {
  const local = new T.Matrix4().compose(
    new T.Vector3(...pos),
    new T.Quaternion().setFromEuler(new T.Euler(...rotation)),
    new T.Vector3(...size),
  );
  geometry.applyMatrix4(local);
  const mesh = addShape(geometry, color);
  (extra[kind] ??= []).push({ bone, mesh });
  (extraHits[kind] ??= []).push({ bone, local, head: bone === 6, armor: false, color });
}
function addShape(geometry: T.BufferGeometry, color: number) {
  geometry.deleteAttribute('uv');
  if (!geometry.index)
    geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
  const tint = new T.Color(color),
    colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.setAttribute('metal', new T.BufferAttribute(new Float32Array(colors.length / 3), 1));
  return shapes.push(geometry) - 1;
}
// Equipment shares the seven rigid joints of the borrowed bodies.
part('wizard', 0, 0x4f315e, [0, 1, -0.23], [0.74, 1.18, 0.13], [-0.12, 0, 0]);
part('wizard', 0, 0x694377, [0, 1.24, 0.15], [0.68, 0.54, 0.16]);
part('wizard', 0, 0x57335f, [0, 0.76, 0], [0.76, 0.46, 0.44]);
part('wizard', 0, 0xddba61, [0, 1.44, 0.25], [0.14, 0.13, 0.045], [0, 0, 0.68]);
part(
  'wizard',
  6,
  0x573261,
  [0, 2.04, 0],
  [0.93, 0.095, 0.82],
  [0, 0, 0],
  new T.CylinderGeometry(0.5, 0.5, 1, 8),
);
part('wizard', 6, 0x87579b, [0.04, 2.34, 0], [0.63, 0.62, 0.6], [0, 0, -0.14], new T.ConeGeometry(0.5, 1, 7));
part('wizard', 4, 0x68503f, [0.5, 1.46, 0.52], [0.065, 1.25, 0.065]);
part('wizard', 4, 0xc7a6f1, [0.5, 2.11, 0.52], [0.23, 0.28, 0.23], [0, 0, 0], new T.OctahedronGeometry(0.5));
part('charger', 0, 0x81502b, [0, 1.32, -0.26], [0.66, 0.75, 0.34], [-0.14, 0, 0]);
for (const side of [-1, 1]) {
  part('charger', side < 0 ? 3 : 4, 0xc68a3c, [side * 0.46, 1.32, 0.19], [0.37, 0.3, 0.56]);
  part('charger', side < 0 ? 3 : 4, 0xd6b78a, [side * 0.46, 1.28, 0.55], [0.21, 0.18, 0.5], [-0.12, 0, 0]);
}
part('charger', 0, 0x714731, [0, 1.21, 0.19], [0.56, 0.6, 0.12], [-0.12, 0, 0]);
part('charger', 0, 0xe1a44e, [0, 1.25, 0.26], [0.48, 0.085, 0.05], [0, 0, 0.38]);
part('charger', 6, 0x995d2c, [0, 1.98, 0.04], [0.57, 0.14, 0.5], [0.12, 0, 0]);
// The crown fans out behind the forehead; the staff stays in the outer hand.
part('howler', 0, 0x255753, [0, 1.16, 0], [0.73, 0.72, 0.44]);
part('howler', 0, 0x734632, [0, 0.88, 0], [0.84, 0.43, 0.56], [0, Math.PI / 4, 0], new T.CylinderGeometry(0.53, 0.7, 1, 4));
part('howler', 0, 0xbd783c, [0, 0.98, 0], [0.76, 0.11, 0.48]);
part('howler', 0, 0xcd6544, [-0.08, 0.87, 0.255], [0.22, 0.54, 0.055], [0, 0, -0.06]);
part('howler', 0, 0xe0bb76, [0, 1.32, 0.26], [0.2, 0.28, 0.072], [0, 0, 0], new T.OctahedronGeometry(0.5));

part('howler', 6, 0xa35a35, [0, 1.995, 0], [0.56, 0.085, 0.49]);
for (const plume of [-2, -1, 0, 1, 2]) {
  const spread = Math.abs(plume);
  const color = [0xe8c88a, 0x339a8b, 0xca6745][spread];
  part('howler', 6, color, [plume * 0.145, 2.27 - spread * 0.068, -0.11], [0.17, 0.59 - spread * 0.048, 0.1], [-0.12, 0, -plume * 0.32], new T.OctahedronGeometry(0.5));
}

part('howler', 4, 0x784a32, [0.51, 1.49, 0.61], [0.086, 1.87, 0.09], [0, 0, -0.09]);
part('howler', 4, 0x36a69b, [0.57, 2.24, 0.61], [0.13, 0.18, 0.13], [0, 0, -0.09]);
// A small horned bone effigy caps the staff.
part('howler', 4, 0xe0c28a, [0.595, 2.42, 0.61], [0.29, 0.23, 0.19]);
for (const side of [-1, 1]) {
  part('howler', 4, 0x48362d, [0.595 + side * 0.079, 2.425, 0.712], [0.066, 0.054, 0.02]);
  part('howler', 4, 0xe7d4a4, [0.595 + side * 0.139, 2.55, 0.60], [0.093, 0.23, 0.10], [0, 0, -side * 0.43], new T.ConeGeometry(0.5, 1, 4));
}
// 狙击手：深绿作训服 + 一杆长狙击枪（木托 + 亮金属枪管 + 绿色瞄准镜），站桩时也能一眼认出。
part('sniper', 0, 0x2f3a31, [0, 1.05, 0], [0.62, 0.9, 0.42]);
part('sniper', 0, 0x3d4a3a, [0, 1.62, 0.02], [0.5, 0.5, 0.4]);
part('sniper', 6, 0x22301f, [0, 2.06, 0.02], [0.46, 0.3, 0.44]);
part('sniper', 6, 0x8fd0a8, [0, 2.05, 0.25], [0.28, 0.09, 0.06]);
// 枪横在身前、枪口朝玩家（+z）：木托在肩后，枪管一路伸到身前 1 米外。
part('sniper', 4, 0x6b4a2c, [0.18, 1.28, -0.42], [0.13, 0.15, 0.72]);
part('sniper', 4, 0x8d99a3, [0.18, 1.3, 0.06], [0.09, 0.09, 1.5]);
part('sniper', 4, 0x5c6872, [0.18, 1.3, 0.8], [0.055, 0.055, 0.5]);
part('sniper', 4, 0x2c3a2b, [0.18, 1.44, -0.12], [0.1, 0.13, 0.42]);
part('sniper', 4, 0x9be0a8, [0.18, 1.52, -0.12], [0.12, 0.05, 0.16]);
// 两脚架：站着不动时支在地上。
for (const side of [-1, 1]) part('sniper', 4, 0x3a4440, [0.18 + side * 0.14, 1.02, 0.62], [0.04, 0.5, 0.04], [0, 0, side * 0.22]);
// 舞王僵尸：紫色上衣 + 黑色裤子 + 墨镜 + 黑头发，体型由 dancer 的 scale（与巨人相同）放大。
part('dancer', 0, 0x151518, [0, 0.62, 0], [0.66, 0.72, 0.44]);
part('dancer', 0, 0x7b3fd4, [0, 1.2, 0], [0.78, 0.64, 0.48]);
part('dancer', 0, 0xd8b24a, [0, 0.9, 0.02], [0.72, 0.1, 0.47]);
part('dancer', 0, 0x5a2ea6, [-0.5, 1.3, 0], [0.2, 0.5, 0.4], [0, 0, 0.12]);
part('dancer', 0, 0x5a2ea6, [0.5, 1.3, 0], [0.2, 0.5, 0.4], [0, 0, -0.12]);
part('dancer', 6, 0x121215, [0, 2.02, -0.02], [0.6, 0.19, 0.58]);
part('dancer', 6, 0x0b0b0d, [0, 1.86, 0.245], [0.56, 0.12, 0.07]);
part('dancer', 6, 0x2b2b30, [0, 1.86, 0.283], [0.56, 0.03, 0.02]);
export function look(z: Zombie) {
  const kind = bodyKind(z),
    variant = z.id % (['normal', 'bucket', 'cone'].includes(kind) ? 5 : 4);
  return [
    kind,
    variant,
    Number(z.armorHealth > 0 && z.kind !== 'charger'),
    Number(kind === 'berserker' && !!z.enraged),
  ].join('-');
}
const ring = (radius: number, color: number) =>
  addShape(new T.RingGeometry(radius - 0.065, radius, 16).rotateX(-Math.PI / 2).translate(0, 0.06, 0), color);
const signals = [
  addShape(new T.OctahedronGeometry(0.14).translate(0, 2.93, 0), 0x86d9fb),
  addShape(new T.BoxGeometry(0.36, 0.085, 0.08).translate(0, 2.68, 0), 0x83dadd),
  ring(0.94, 0xffad4e),
  ring(1.2, 0x84d9d1),
];
export function signalMask(z: Zombie) {
  if (z.health <= 0) return 0;
  return (
    Number((z.slowRemaining ?? 0) > 0) |
    (Number((z.commandRemaining ?? 0) > 0) << 1) |
    (z.specialState === 'windup' ? (z.kind === 'charger' ? 4 : z.kind === 'howler' ? 8 : 0) : 0)
  );
}
export function pieces(z: Zombie) {
  const parts = [...skins[look(z)], ...(extra[z.kind] ?? [])],
    mask = signalMask(z);
  signals.forEach((mesh, i) => {
    if (mask & (1 << i)) parts.push({ bone: 7, mesh });
  });
  return parts;
}
export const bodyHits = (kind: ZombieKind) => hitSets[nativeKind(kind)];
/** 按僵尸当前模型取命中体：地狱巨人用狂暴者的命中体，跟着巨人尺寸一起缩放。 */
export const bodyHitsFor = (z: Zombie) => hitSets[bodyKind(z)];
export const gearHits = (kind: ZombieKind) => extraHits[kind] ?? [];

const pos = new T.Vector3(),
  pos2 = new T.Vector3(),
  q = new T.Quaternion(),
  q2 = new T.Quaternion(),
  scale = new T.Vector3(),
  scale2 = new T.Vector3();
const local = new T.Matrix4(),
  base = new T.Matrix4(),
  euler = new T.Euler(0, 0, 0, 'YXZ'),
  shoe = new T.Matrix4();
const gaitLegs = [-0.52, -0.52, 0.12, 0.58, 0.58, -0.12];
export const makePose = () => Array.from({ length: 8 }, () => new T.Matrix4());
function hinge(m: T.Matrix4, y: number, z: number, angle: number) {
  m.makeRotationX(angle);
  const c = m.elements[5],
    s = m.elements[6];
  m.setPosition(0, y - y * c + z * s, z - y * s - z * c);
}
export function poseZombie(z: Zombie, e: Encounter, out: T.Matrix4[], breachTime = 0) {
  const native = bodyKind(z),
    rage = z.enraged && native === 'berserker' ? 'Rage' : '';
  const gait = (z.gait ?? 0) + z.id * 2;
  const attacking = e.failed && z.id === e.breachedId;
  let mode = 'idle',
    age = e.elapsed + z.id * 0.137;
  if (z.health <= 0) {
    mode = 'death';
    // 钳在死亡动画的 0..0.85 秒内：验收舞台会把 downTime 设得很大来定格倒地姿态，
    // 不钳制的话 age 会变成负数，模型又站回起始帧。
    age = Math.max(0, Math.min(0.85, (e.mode === 'practice' ? CONFIG.target.respawn : 0.85) - z.downTime));
  } else if (attacking) {
    mode = 'attack';
    age = breachTime;
  } else if (z.kind === 'charger' && z.specialState === 'windup') {
    mode = 'windup';
    age = 0.35 * (1 - (z.specialRemaining ?? 0) / ENEMY_RULES.charger.windup);
  } else if (z.kind === 'charger' && z.specialState === 'charging') {
    mode = 'charge';
    age = gait / 10;
  } else if (z.specialState === 'staggered') {
    mode = 'stun';
  } else if (z.kind === 'howler' && z.specialState === 'windup') {
    mode = 'idle';
  } else if (e.mode === 'survival' && z.walking !== false) {
    mode = 'walk';
    age = gait / 10;
  }
  const heading = attacking
    ? Math.atan2(SURVIVAL.playerX - z.x, SURVIVAL.playerZ - z.z)
    : (z.heading ?? (e.mode === 'practice' ? 0 : Math.atan2(SURVIVAL.playerX - z.x, SURVIVAL.playerZ - z.z)));
  base.makeRotationY(heading).setPosition(z.x, 0, z.z);
  const dancing = z.health > 0 && z.dancing === true;
  if (native === 'normal' && (mode === 'walk' || dancing)) {
    // 舞王起舞：移动被归零后它不会进入 walk 姿态，所以这里给它一段程序化舞步——
    // 双臂举过头顶交替摆动、躯干跟着节拍左右摇，玩家能直接看出它在放技能。
    const sway = dancing ? Math.sin(e.elapsed * 7) : Math.sin(gait),
      sector = Math.floor(((gait % (2 * Math.PI)) / (2 * Math.PI)) * 6);
    local.makeRotationFromEuler(euler.set(0.04, 0, sway * (dancing ? 0.22 : 0.085))).setPosition(sway * (dancing ? 0.06 : 0.035), 0, 0);
    for (const m of out) m.identity();
    if (dancing) {
      hinge(out[1], 0.83, 0, 0.18);
      hinge(out[2], 0.83, 0, -0.18);
      hinge(out[3], 1.35, -0.045, -2.15 + sway * 0.75);
      hinge(out[4], 1.35, -0.045, -2.15 - sway * 0.75);
    } else {
      for (let side = 0; side < 2; side++) {
        const a = gaitLegs[(sector + side * 3) % 6];
        hinge(out[side + 1], 0.83, 0, a);
        hinge(out[side + 3], 1.35, -0.045, 0.72 - a * 0.25);
      }
      if (z.kind === 'howler') hinge(out[4], 1.35, -0.045, 0.23 + sway * 0.075);
    }
    let low = Infinity;
    for (const i of [4, 5]) {
      const h = hitSets.normal[i];
      shoe.multiplyMatrices(local, out[h.bone]).multiply(h.local);
      const m = shoe.elements;
      low = Math.min(low, m[13] - (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9])) * 0.5);
    }
    local.elements[13] += 0.015 - low;
    // 这条分支不采样 clip，体型缩放要自己补上，否则舞王走路或起舞时会缩回普通僵尸大小。
    out[7].multiplyMatrices(base, local).scale(scale.setScalar(zombieScale(z.kind)));
  } else {
    const clip = clips[native][mode + rage],
      t = clip.trs;
    const loop = ['walk', 'idle', 'charge', 'stun'].includes(mode);
    const f =
      ((loop ? age % clip.seconds : Math.min(clip.seconds, Math.max(0, age))) / clip.seconds) *
      (clip.frames - 1);
    const a = Math.floor(f),
      b = Math.min(a + 1, clip.frames - 1),
      u = f - a;
    for (let i = 0; i < 8; i++) {
      const ai = (a * 8 + i) * 10,
        bi = (b * 8 + i) * 10;
      pos.fromArray(t, ai).lerp(pos2.fromArray(t, bi), u);
      q.fromArray(t, ai + 3).slerp(q2.fromArray(t, bi + 3), u);
      scale.fromArray(t, ai + 7).lerp(scale2.fromArray(t, bi + 7), u);
      (i ? out[i - 1] : out[7]).compose(pos, q, scale);
    }
    // The two games use different giant and football sizes. Keep this game's combat scale.
    out[7]
      .scale(
        scale.setScalar(zombieScale(z.kind) / (native === 'giant' ? 1.8 : native === 'football' ? 1.1 : 1)),
      )
      .premultiply(base);
  }
  if (mode === 'idle' && z.kind === 'howler' && z.specialState === 'windup') {
    const progress = T.MathUtils.clamp(1 - (z.specialRemaining ?? 0) / ENEMY_RULES.howler.windup, 0, 1);
    const lift = T.MathUtils.smoothstep(progress, 0, 0.72);
    hinge(out[4], 1.35, -0.045, 0.23 - lift * 0.72);
    hinge(out[3], 1.35, -0.045, 0.72 - lift * 0.9);
  }
  for (let i = 0; i < 7; i++) out[i].premultiply(out[7]);
}
