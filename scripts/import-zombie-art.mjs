// Extract only the rigid enemy meshes and pose tracks from the reference game's scene.
import fs from 'node:fs';
import path from 'node:path';
import { Color, Matrix4, Quaternion, Vector3, SRGBColorSpace } from 'three';

const source = process.argv[2];
if (!source) throw new Error('Pass the crystal-defense-wave-one project directory.');
const scene = JSON.parse(fs.readFileSync(path.join(source, 'public/source/scene.json')));
const bytes = fs.readFileSync(path.join(source, 'public/source/scene.bin'));
const view = (Type, [offset, length]) => new Type(bytes.buffer, bytes.byteOffset + offset, length / 4);
const encode = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const meshes = [],
  groups = {},
  clips = {},
  hits = {},
  cache = new Map();
const kinds = ['normal', 'cone', 'bucket', 'football', 'giant', 'berserker'];
const color = new Color();
for (const [key, group] of Object.entries(scene.groups)) {
  const [, kind] = key.split('-');
  if (!key.startsWith('enemy-') || !kinds.includes(kind)) continue;
  groups[key.slice(6)] = group.surfaces.flatMap(([id, mat]) => {
    const key = id + '/' + mat;
    if (cache.has(key)) return cache.get(key);
    const g = scene.geometry[id],
      p = view(Float32Array, g.p),
      n = view(Float32Array, g.n),
      c = g.c && view(Float32Array, g.c);
    const b = view(Int32Array, g.b),
      w = view(Float32Array, g.w),
      indices = view(Uint32Array, g.i);
    const parts = [];
    for (let bone = 0; bone < 7; bone++) {
      const pos = [],
        normals = [],
        colors = [],
        triangles = [],
        used = new Map();
      for (let i = 0; i < indices.length; i += 3) {
        if (b[indices[i] * 4] !== bone) continue;
        for (const v of [indices[i], indices[i + 2], indices[i + 1]]) {
          if (b[v * 4] !== bone || w[v * 4] !== 1) throw new Error('Expected rigid triangles');
          if (!used.has(v)) {
            used.set(v, pos.length / 3);
            pos.push(...p.subarray(v * 3, v * 3 + 3));
            normals.push(...n.subarray(v * 3, v * 3 + 3));
            if (c) color.setRGB(c[v * 4], c[v * 4 + 1], c[v * 4 + 2], SRGBColorSpace);
            else color.set('#' + (scene.materials[mat].emission ?? scene.materials[mat].color));
            colors.push(color.r, color.g, color.b);
          }
          triangles.push(used.get(v));
        }
      }
      if (!triangles.length) continue;
      parts.push([bone, meshes.length]);
      meshes.push({
        p: encode(Float32Array.from(pos)),
        n: encode(Float32Array.from(normals)),
        c: encode(Float32Array.from(colors)),
        i: encode(Uint16Array.from(triangles)),
        metal: scene.materials[mat].metal,
      });
    }
    cache.set(key, parts);
    return parts;
  });
}
const matrix = new Matrix4(),
  point = new Vector3(),
  rotation = new Quaternion(),
  scale = new Vector3();
for (const kind of kinds) {
  hits[kind] = scene.hits[kind];
  clips[kind] = {};
  for (const [mode, clip] of Object.entries(scene.clips[kind])) {
    if (!/^(idle|walk|attack|death|windup|charge|stun)(Rage)?$/.test(mode)) continue;
    const a = view(Float32Array, clip.data),
      trs = [];
    for (let i = 0; i < a.length; i += 12) {
      matrix.set(
        a[i],
        a[i + 3],
        a[i + 6],
        a[i + 9],
        a[i + 1],
        a[i + 4],
        a[i + 7],
        a[i + 10],
        a[i + 2],
        a[i + 5],
        a[i + 8],
        a[i + 11],
        0,
        0,
        0,
        1,
      );
      matrix.decompose(point, rotation, scale);
      trs.push(...point.toArray(), ...rotation.toArray(), ...scale.toArray());
    }
    clips[kind][mode] = { seconds: clip.seconds, frames: clip.frames, trs: encode(Float32Array.from(trs)) };
  }
}
fs.writeFileSync(
  new URL('../src/game/zombie-library.json', import.meta.url),
  JSON.stringify({ meshes, groups, clips, hits }),
);
const folder = new URL('../public/audio/enemies/', import.meta.url);
fs.mkdirSync(folder, { recursive: true });
for (const name of ['enemy-impact', 'enemy-windup', ...Array.from({ length: 6 }, (_, i) => 'death-' + i)]) {
  fs.copyFileSync(path.join(source, 'public/audio', name + '.wav'), new URL(name + '.wav', folder));
}
fs.copyFileSync(path.join(source, 'public/audio/NOTICES.txt'), new URL('NOTICES.txt', folder));
