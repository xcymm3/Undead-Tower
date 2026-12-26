import { readFileSync } from 'node:fs';
import { Color, Group, Matrix4, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { prepareWeapon, WeaponView } from '../../src/game/weapon';
import { paint } from '../../src/game/weaponPaint';
import { WEAPONS, type WeaponId } from '../../src/game/weapons';

const motion = {
  rifle: ['Bolt','Magazine'], sniper: ['Handle','Magazine'], revolver: ['Hammer','Drum'],
  pistol: ['Slide','Magazine'], p90: ['Trigger','Magazine'],
} as const;

async function prepare(id: WeaponId) {
  const source = readFileSync(new URL(`../../src/assets/models/${id}.glb`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength), '');
  gltf.scene.animations = gltf.animations;
  return prepareWeapon(gltf.scene,WEAPONS.find(def => def.id === id)!);
}

function maxError(matrix: Matrix4) {
  const identity = new Matrix4().elements;
  return Math.max(...matrix.elements.map((x, i) => Math.abs(x-identity[i])));
}

describe('五款漫画枪械', () => {
  for (const { id, length } of WEAPONS) it(id + ' 的可见外壳有分色、墨线、能量灯和可复位的动作', async () => {
    const { shell, holder, sample, muzzleZ, model } = await prepare(id);
    const origin = new Vector3();
    const parent = new Group();
    parent.add(holder);
    parent.position.set(.37,-.36,-.95);
    parent.rotation.set(.1,.3,.2);
    parent.scale.setScalar(1.30);
    parent.updateMatrixWorld(true);
    expect(muzzleZ).toBeCloseTo(-.72*length);
    expect(parent.worldToLocal(shell.frame.getWorldPosition(origin)).distanceTo(new Vector3(0,0,muzzleZ))).toBeLessThan(1e-6);
    model.traverse(node => { if (node instanceof Mesh) expect(node.visible).toBe(false); });
    const colors = new Set<number>();
    let hasOutline = false, hasEnergy = false;
    const rgb = new Color();
    for (const node of shell.frame.children) {
      expect(node.visible).toBe(true);
      expect(node).toBeInstanceOf(Mesh);
      const g = (node as Mesh).geometry;
      const { position, normal, finish, enamel } = g.attributes;
      expect(position.count).toBeGreaterThan(0);
      for (const attr of [position, normal, finish, enamel]) {
        expect(attr.count).toBe(position.count);
        expect(attr.array.every(Number.isFinite)).toBe(true);
      }
      expect(g.index!.array.every(i => i < position.count)).toBe(true);
      for (let i=0; i<position.count; i++) {
        colors.add(rgb.fromBufferAttribute(enamel,i).getHex());
        hasOutline ||= finish.getX(i) < 0;
        hasEnergy ||= finish.getX(i) > 0;
      }
    }
    for (const color of [paint.pearl, paint.orange, paint.cyan]) expect(colors.has(color)).toBe(true);
    expect(hasOutline && hasEnergy).toBe(true);
    for (const kind of ['fire','reload'] as const) {
      const moving = motion[id][kind === 'fire' ? 0 : 1];
      const part = shell.frame.getObjectByName('armor-'+moving)!;
      // 手枪滑套到开火中段才开始后移，其他型号的运动峰值更早。
      const displacement = [.18, .34, .55, .75].map(progress => {
        sample(kind,progress);
        if (progress === .34) expect(shell.material.uniforms.pulse.value > 0).toBe(kind === 'fire');
        return maxError(part.matrix);
      });
      expect(Math.max(...displacement)).toBeGreaterThan(.01);
      sample(kind,1);
      for (const node of shell.frame.children) expect(maxError(node.matrix)).toBeLessThan(.0001);
      expect(shell.material.uniforms.pulse.value).toBeCloseTo(0);
      sample('idle');
    }
  });

  it('切换武器后恢复原技能染色，关闭轮廓光不影响蓝色灯光', async () => {
    const view = new WeaponView('rifle',false);
    const rifle = await prepare('rifle'), sniper = await prepare('sniper');
    Object.assign(view,{ rigs:[rifle,sniper] });
    view.select(0);
    view.setSkillGlow(0xb3241a,.45);
    view.setBodyTint(0xff3018,0xffc94a,1);
    const { rimPower,tintPower,tint } = rifle.shell.material.uniforms;
    expect(tint.value.getHex()).toBe(0xffc94a);
    expect(tintPower.value).toBeGreaterThan(0);
    expect(rimPower.value).toBe(.45);
    view.select(1);
    view.setBodyTint();
    view.setSkillGlow();
    expect(tintPower.value).toBe(0);
    expect(rimPower.value).toBe(0);
    view.animate('fire',.3);
    expect(sniper.shell.material.uniforms.pulse.value).toBeGreaterThan(0);
    expect(rifle.shell.material.uniforms.pulse.value).toBe(0);
    view.dispose();
  });
});
