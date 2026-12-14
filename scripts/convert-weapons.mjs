import { join } from 'node:path';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshStandardMaterial } from 'three';

const input = process.argv[2];
if (!input) throw new Error('Pass the directory containing the original FBX files.');
// The exporter uses FileReader for binary blobs, even when there are no textures.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const folder = new URL('../src/assets/models/', import.meta.url);
await mkdir(folder, { recursive: true });
const weapons = {"rifle": "Rifle", "p90": "P90", "pistol": "Pistol", "revolver": "Revolver", "sniper": "SniperRifle"};
for (const [id, basename] of Object.entries(weapons)) {
  const source = await readFile(join(input, basename + '.fbx'));
  const model = new FBXLoader().parse(source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength), '');
  model.traverse(node => {
    if (!node.isMesh) return;
    if (id === 'revolver' && node.name === 'Bullets') node.name = 'RevolverMesh';
    const convert = material => new MeshStandardMaterial({ name: material.name });
    node.material = Array.isArray(node.material) ? node.material.map(convert) : convert(node.material);
  });
  const fire = model.animations.find(clip => clip.name.endsWith('|FireWOBullet')) ?? model.animations.find(clip => clip.name.includes('Armature|Fire'));
  const reload = model.animations.find(clip => clip.name.endsWith('|Reload'));
  if (!fire || !reload) throw new Error('Missing weapon animation for ' + id);
  const glb = await new GLTFExporter().parseAsync(model, { binary: true, animations: [fire, reload], onlyVisible: false });
  await writeFile(new URL(id + '.glb', folder), new Uint8Array(glb));
  console.log(id, fire.name, reload.name, glb.byteLength);
}
