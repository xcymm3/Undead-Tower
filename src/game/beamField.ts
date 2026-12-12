import * as THREE from 'three';

export type BeamSlot =
  | 'cannon' | 'laser' | 'overload'
  | 'barrage1' | 'barrage2' | 'barrage3' | 'barrage4'
  | 'flash1' | 'flash2' | 'flash3' | 'flash4';
interface Beam {
  core: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  halo: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  flare: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  life: number;
  duration: number;
  radius: number;
}

const SLOTS: BeamSlot[] = [
  'cannon', 'laser', 'overload',
  'barrage1', 'barrage2', 'barrage3', 'barrage4',
  'flash1', 'flash2', 'flash3', 'flash4',
];
const UP = new THREE.Vector3(0, 1, 0);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
const sphere = new THREE.SphereGeometry(1, 10, 8);

function additive() {
  return new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: true, side: THREE.DoubleSide, toneMapped: false,
  });
}

/**
 * 持续光束：亮芯 + 彩色光晕 + 末端冲击光球。
 *
 * 取代原来两根纯色盒子的「激光」：三层共享一套几何与加性混合材质，
 * `show()` 只更新变换，`update()` 沿现有游戏循环衰减，不新建 renderer / RAF。
 */
export class BeamField extends THREE.Group {
  private readonly beams = new Map<BeamSlot, Beam>();

  constructor() {
    super();
    for (const slot of SLOTS) {
      const core = new THREE.Mesh(cylinder, additive());
      const halo = new THREE.Mesh(cylinder, additive());
      const flare = new THREE.Mesh(sphere, additive());
      for (const mesh of [core, halo, flare]) {
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        mesh.visible = false;
        this.add(mesh);
      }
      this.beams.set(slot, { core, halo, flare, life: 0, duration: 1, radius: 0.1 });
    }
  }

  get activeCount() {
    let count = 0;
    for (const beam of this.beams.values()) if (beam.life > 0) count++;
    return count;
  }

  show(slot: BeamSlot, origin: THREE.Vector3, end: THREE.Vector3, haloColor: number, coreColor: number, radius: number, life = 0.16) {
    const beam = this.beams.get(slot)!;
    const direction = end.clone().sub(origin);
    const length = direction.length();
    if (length < 0.01) return;
    const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, direction.clone().normalize());
    const middle = origin.clone().add(end).multiplyScalar(0.5);
    for (const mesh of [beam.core, beam.halo]) {
      mesh.position.copy(middle);
      mesh.quaternion.copy(quaternion);
    }
    beam.core.scale.set(radius, length, radius);
    beam.halo.scale.set(radius * 2.6, length, radius * 2.6);
    beam.core.material.color.setHex(coreColor);
    beam.halo.material.color.setHex(haloColor);
    // 加性混合会随层数累积向白过曝：亮芯不压满、光晕留色，光束才一直是蓝色而不是白线。
    beam.core.material.opacity = 0.7;
    beam.halo.material.opacity = 0.42;
    beam.flare.position.copy(end);
    beam.flare.scale.setScalar(radius * 8);
    beam.flare.material.color.setHex(coreColor);
    beam.flare.material.opacity = 0.82;
    beam.life = life;
    beam.duration = life;
    beam.radius = radius;
    for (const mesh of [beam.core, beam.halo, beam.flare]) mesh.visible = true;
  }

  update(delta: number, time: number) {
    for (const beam of this.beams.values()) {
      if (beam.life <= 0) continue;
      beam.life = Math.max(0, beam.life - delta);
      if (beam.life === 0) {
        for (const mesh of [beam.core, beam.halo, beam.flare]) mesh.visible = false;
        continue;
      }
      const fade = beam.life / beam.duration;
      const pulse = 1 + 0.12 * Math.sin(time * 36);
      beam.core.scale.x = beam.core.scale.z = beam.radius * pulse;
      beam.halo.scale.x = beam.halo.scale.z = beam.radius * 2.6 * (2 - fade);
      beam.core.material.opacity = 0.7 * fade;
      beam.halo.material.opacity = 0.42 * fade;
      beam.flare.material.opacity = 0.82 * fade;
      beam.flare.scale.setScalar(beam.radius * 8 * (1 + (1 - fade) * 0.8));
    }
  }

  reset() {
    for (const beam of this.beams.values()) {
      beam.life = 0;
      for (const mesh of [beam.core, beam.halo, beam.flare]) mesh.visible = false;
    }
  }
}
