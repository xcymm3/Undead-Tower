import * as T from 'three';
import type { WeaponId } from './weapons';
import { weaponDesigns } from './weaponDesigns';
import { paint, weaponPaint } from './weaponPaint';

// 原模型各个零件共享顶点缓冲区，必须按照各自索引查找装填器骨骼。
function usesLoaderBone(mesh: T.Mesh) {
  if (!(mesh instanceof T.SkinnedMesh)) return false;
  const { index, attributes: { skinIndex, skinWeight } } = mesh.geometry;
  const quick = mesh.skeleton.bones.findIndex(bone => bone.name === 'Quick');
  if (quick < 0) return false;
  for (let i=0; i<(index?.count ?? skinIndex.count); i++) {
    const vertex = index ? index.getX(i) : i;
    for (let j=0; j<4; j++) {
      if (skinIndex.getComponent(vertex,j) === quick && skinWeight.getComponent(vertex,j) > 0) return true;
    }
  }
  return false;
}

/** 原 GLB 提供骨骼和动作。装甲使用以枪口为原点的统一坐标，不改射线、后坐或装填时间。 */
export function attachWeaponShell(id: WeaponId, holder: T.Group, model: T.Group, muzzleZ: number) {
  const frame = new T.Group();
  frame.name = 'weapon-' + id;
  frame.position.set(0,0,muzzleZ).sub(holder.position).divideScalar(holder.scale.x);
  frame.scale.setScalar(.001 / holder.scale.x);
  holder.add(frame);
  holder.updateMatrixWorld(true);

  const loader: T.Mesh[] = [];
  model.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    node.visible = false;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    // 左轮装填器和弹药从远处入场，沿用原弹孔对位修正，装填时才绘制。
    const loading = id === 'revolver' && (materials.some(m => /^Bullet/.test(m.name)) || usesLoaderBone(node));
    if (loading) loader.push(node);
    for (const m of materials) {
      if (!(m instanceof T.MeshStandardMaterial) || m.vertexColors) continue;
      const cell = /^Bullet/.test(m.name);
      m.color.setHex(cell ? paint.cyan : paint.navy);
      m.emissive.setHex(cell ? 0x0098bc : 0x140e24);
      m.metalness = .28;
      m.flatShading = true;
    }
  });

  const material = weaponPaint();
  const parts = Object.entries(weaponDesigns[id]()).map(([name, armor]) => {
    const bone = model.getObjectByName(name);
    if (!(bone instanceof T.Bone)) throw new Error(`枪械缺少动作骨骼 ${id}/${name}`);
    const inverse = bone.matrixWorld.clone().invert().multiply(frame.matrixWorld);
    const mesh = new T.Mesh(armor.geometry(),material);
    mesh.name = 'armor-' + name;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    frame.add(mesh);
    return { bone, inverse, mesh };
  });
  const control = parts.find(part => part.bone.name === 'Control');
  const local = new T.Matrix4();
  function update(kind: string, progress: number) {
    for (const node of loader) node.visible = kind === 'reload' && progress > 0 && progress < 1;
    material.uniforms.pulse.value = kind === 'fire' && progress < 2/3 ? Math.sin(Math.PI * progress * 1.5) : 0;
    holder.updateMatrixWorld(true);
    local.copy(frame.matrixWorld).invert();
    for (const { bone, inverse, mesh } of parts) {
      mesh.matrix.multiplyMatrices(local, bone.matrixWorld).multiply(inverse);
    }
    for (const part of parts) {
      // 步枪各部件独占一根骨骼，另四把的活动部件各有 50% 权重落在 Control 上。
      if (control && control !== part) {
        const m = part.mesh.matrix.elements, base = control.mesh.matrix.elements;
        for (let i=0; i<16; i++) m[i] = .5 * (m[i] + base[i]);
      }
      part.mesh.matrixWorldNeedsUpdate = true;
    }
  }
  return { frame, material, update };
}
