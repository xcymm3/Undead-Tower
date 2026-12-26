import * as T from 'three';

// 两张 1254 × 1254 透明图集。坐标是原图左上角起算的半开像素区间，留出抗锯齿边缘。
type Frame = readonly [number, number, number, number];
export const parts = {
  normal: [102, 46, 523, 602], bucket: [631, 51, 1217, 603], charger: [92, 626, 544, 1243],
  antenna: [652, 718, 876, 949], tongue: [929, 742, 1212, 952],
  hand: [687, 1042, 839, 1158], foot: [943, 1019, 1160, 1168],
} as const;
export const fx = {
  shell: [94, 39, 362, 413], star: [456, 63, 795, 386], dust: [878, 96, 1204, 382],
  bolt: [98, 451, 353, 814], cross: [488, 492, 765, 770], glint: [882, 460, 1181, 801],
  trail: [97, 846, 342, 1229], bubble: [466, 891, 775, 1202], pop: [848, 862, 1211, 1220],
} as const;
const atlasSize = 1254;

/** 原点始终是头部命中盒中心。将足点沿视线投到同一平面，俯视时也能贴地。 */
export class BugPlane {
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
export class BugBatch extends T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> {
  private readonly positions: T.BufferAttribute;
  private readonly uv: T.BufferAttribute;
  private readonly colors: T.BufferAttribute;
  private used = 0;
  readonly tint = new T.Color();

  constructor(map: T.Texture, capacity: number) {
    map.colorSpace = T.SRGBColorSpace;
    const geo = new T.BufferGeometry();
    super(geo, new T.MeshBasicMaterial({
      map, vertexColors: true, alphaTest: .45, toneMapped: false, fog: false,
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
  part(plane: BugPlane, rect: Frame, x: number, y: number, w: number, h: number, angle = 0, layer = 0) {
    if (this.used * 4 >= this.positions.count) throw new RangeError('Bug sprite capacity exceeded');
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
      this.uv.setXY(start + i, rect[left === (w > 0) ? 0 : 2] / atlasSize, 1 - rect[bottom ? 3 : 1] / atlasSize);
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
