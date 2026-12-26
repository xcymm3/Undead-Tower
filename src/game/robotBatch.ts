import * as T from 'three';

// 基础机型和特效图集各为 1254 × 1254。坐标是原图左上角起算的半开像素区间。
export type Frame = readonly [number, number, number, number];
export const parts = {
  cabin: [60, 30, 414, 399], fist: [519, 26, 739, 399], leg: [938, 13, 1115, 407],
  thigh: [938, 13, 1115, 243], boot: [938, 207, 1115, 407],
  turret: [45, 434, 424, 794], claw: [515, 434, 742, 806], track: [917, 448, 1147, 805],
  jet: [44, 835, 427, 1232], engine: [465, 876, 784, 1200], blade: [802, 932, 1238, 1165],
} as const;
export const fx = {
  plate: [48, 91, 381, 363], flare: [430, 100, 820, 326], dust: [842, 80, 1226, 340],
  arc: [78, 424, 340, 814], fan: [449, 442, 805, 798], sparks: [858, 452, 1227, 793],
  nut: [78, 901, 332, 1159], flame: [520, 834, 730, 1220], blast: [849, 843, 1216, 1205],
} as const;

/** 原点始终是头部命中盒中心。将足点沿视线投到同一平面，俯视时也能贴地。 */
export class RobotPlane {
  readonly origin = new T.Vector3();
  readonly right = new T.Vector3();
  readonly up = new T.Vector3();
  readonly normal = new T.Vector3();
  private ray = new T.Vector3();
  footX = 0;
  footY = 0;

  face(camera: T.Vector3, head: T.Vector3, foot: T.Vector3) {
    this.origin.copy(head);
    this.normal.subVectors(camera, head);
    const distance = this.normal.length();
    this.normal.normalize();
    this.right.set(this.normal.z, 0, -this.normal.x);
    if (this.right.lengthSq() < 1e-10) this.right.set(1, 0, 0);
    this.right.normalize();
    this.up.crossVectors(this.normal, this.right);
    this.ray.subVectors(foot, camera);
    const denom = -this.ray.dot(this.normal);
    this.ray.multiplyScalar(denom > 1e-5 ? distance / denom : 1).add(camera).sub(head);
    this.footX = this.ray.dot(this.right);
    this.footY = this.ray.dot(this.up);
  }
}

/** 同一图集的全部角色只提交一个网格。四角在 CPU 上定位，材质沿用 Three 的深度测试。 */
export class RobotBatch extends T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> {
  private readonly positions: T.BufferAttribute;
  private readonly uv: T.BufferAttribute;
  private readonly colors: T.BufferAttribute;
  private used = 0;
  readonly tint = new T.Color();

  constructor(map: T.Texture | null, capacity: number, alphaTest = .45,
    private readonly atlasWidth = 1254, private readonly atlasHeight = 1254) {
    if (map) map.colorSpace = T.SRGBColorSpace;
    const geo = new T.BufferGeometry();
    super(geo, new T.MeshBasicMaterial({
      map, vertexColors: true, alphaTest, toneMapped: false, fog: false,
    }));
    const attr = (name: string, size: number) => {
      const buffer = new T.BufferAttribute(new Float32Array(capacity * 4 * size), size);
      buffer.setUsage(T.DynamicDrawUsage);
      geo.setAttribute(name, buffer);
      return buffer;
    };
    this.positions = attr('position', 3);
    this.uv = attr('uv', 2);
    this.colors = attr('color', 3);
    const index = new Uint16Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4;
      index.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }
    geo.setIndex(new T.BufferAttribute(index, 1));
    geo.setDrawRange(0, 0);
    this.frustumCulled = false;
    // 只允许 ZombieField 的射线进入游戏判定。
    this.raycast = () => {};
  }

  /** x、y 为部件中心，正 y 朝上。负宽度只镜像 UV，不改变三角形绕序。 */
  part(plane: RobotPlane, rect: Frame, x: number, y: number, w: number, h: number, angle = 0, layer = 0) {
    if (this.used * 4 >= this.positions.count) throw new RangeError('Robot sprite capacity exceeded');
    const { origin, right, up, normal } = plane;
    const c = Math.cos(angle), s = Math.sin(angle);
    const z = layer * .004;
    const start = this.used++ * 4;
    for (let i = 0; i < 4; i++) {
      const left = i === 0 || i === 3, bottom = i < 2;
      const a = (left ? -.5 : .5) * Math.abs(w), b = (bottom ? -.5 : .5) * h;
      const u = x + c * a - s * b, v = y + s * a + c * b;
      this.positions.setXYZ(start + i,
        origin.x + u * right.x + v * up.x + z * normal.x,
        origin.y + u * right.y + v * up.y + z * normal.y,
        origin.z + u * right.z + v * up.z + z * normal.z);
      this.uv.setXY(start + i, rect[left === (w > 0) ? 0 : 2] / this.atlasWidth, 1 - rect[bottom ? 3 : 1] / this.atlasHeight);
      this.colors.setXYZ(start + i, this.tint.r, this.tint.g, this.tint.b);
    }
  }

  finish() {
    this.geometry.setDrawRange(0, this.used * 6);
    this.visible = this.used > 0;
    if (!this.visible) return;
    for (const attr of [this.positions, this.uv, this.colors]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.used * 4 * attr.itemSize);
      attr.needsUpdate = true;
    }
    this.used = 0;
  }
}
