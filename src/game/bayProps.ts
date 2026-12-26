import * as T from 'three';

// 以左上角为原点，图集坐标留出少量透明边缘。灯杆、树干和车轮用实际落点定位。
export const atlas = {
  palm: [13, 10, 390, 401], flowers: [398, 91, 814, 384], aquarium: [822, 58, 1251, 384],
  truck: [3, 477, 397, 778], barrier: [401, 537, 815, 738], portal: [820, 474, 1252, 730],
  lamp: [115, 838, 333, 1245], poster: [403, 912, 798, 1178], bench: [813, 928, 1252, 1202],
} as const;
type Prop = keyof typeof atlas;
const sheetSize = 1254;

/** 静态布景一次提交，UV 不随相机移动。只有树冠会迎风轻摆，传送门明暗缓慢变化。 */
export class BayProps {
  private points: number[] = [];
  private uvs: number[] = [];
  private motion: number[] = [];
  private indices: number[] = [];
  private shadows: T.Matrix4[] = [];

  place(kind: Prop, x: number, z: number, width: number, height: number, y = 0,
    angle = Math.atan2(-x, 9 - z), pivot = .5) {
    const [x0, y0, x1, y1] = atlas[kind];
    const start = this.points.length / 3;
    const wind = kind === 'palm' ? .035 * height : kind === 'flowers' ? .022 * height : 0;
    const top = kind === 'portal' ? 1 : 0;
    const columns = wind ? 6 : 1;
    for (let j = 0; j <= columns; j++) {
      const v = j / columns;
      for (let i = 0; i <= 1; i++) {
        const dx = width * (i - pivot);
        this.points.push(x + dx * Math.cos(angle), y + height * v, z - dx * Math.sin(angle));
        this.uvs.push((i ? x1 : x0) / sheetSize, 1 - (y1 + v * (y0 - y1)) / sheetSize);
        this.motion.push(wind * v * v * v, x * .7 + z * .4, top);
      }
      if (j) {
        const k = start + (j - 1) * 2;
        this.indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
  }

  shadow(x: number, z: number, rx: number, rz: number, angle = 0) {
    const pose = new T.Matrix4().makeRotationY(angle);
    pose.scale(new T.Vector3(rx, 1, rz)).setPosition(x, .063, z);
    this.shadows.push(pose);
  }

  build(scene: T.Scene, texture: T.Texture) {
    texture.colorSpace = T.SRGBColorSpace;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('motion', new T.Float32BufferAttribute(this.motion, 3));
    geometry.setIndex(this.indices);
    const material = new T.ShaderMaterial({
      side: T.DoubleSide, toneMapped: false,
      uniforms: { sheet: { value: texture }, uTime: { value: 0 } },
      vertexShader: `
        attribute vec3 motion;
        uniform float uTime;
        varying vec2 tex;
        varying float light;
        void main() {
          tex = uv;
          vec3 p = position;
          float wind = sin(uTime * 1.13 + motion.y) + .22 * sin(uTime * 2.8 + position.x);
          p.x += motion.x * wind;
          light = 1. + motion.z * (.17 + .24 * sin(uTime * 2.7 + p.y * .8));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D sheet;
        varying vec2 tex;
        varying float light;
        void main() {
          vec4 ink = texture2D(sheet, tex);
          if (ink.a < .47) discard;
          gl_FragColor = vec4(ink.rgb * light, 1.);
          #include <colorspace_fragment>
        }`,
    });
    material.addEventListener('dispose', () => texture.dispose());
    const props = new T.Mesh(geometry, material);
    props.name = 'bay-illustrations';
    props.raycast = () => {};
    const shadows = new T.InstancedMesh(
      new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0x413982, transparent: true, opacity: .28,
        depthWrite: false, toneMapped: false, fog: false }),
      this.shadows.length,
    );
    shadows.name = 'bay-contact-shadows';
    shadows.raycast = () => {};
    this.shadows.forEach((m, i) => shadows.setMatrixAt(i, m));
    scene.add(props, shadows);
    return { props, shadows };
  }
}
