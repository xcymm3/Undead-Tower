import * as THREE from 'three';

/** 数字档位只由这一次命中是否暴击、是否吃到超载暴击决定。 */
export type DamageTier = 'normal' | 'critical' | 'overcharge';

/** 三档的颜色与寿命：超载最重要，停留最久。 */
const LIFE: Record<DamageTier, number> = { normal: 0.62, critical: 0.72, overcharge: 0.82 };
/** 同屏最多几个数字：机枪连射时也不会把 DOM 堆爆。 */
const MAX_ACTIVE = 28;
/** 寿命内的屏幕像素上浮距离。 */
const RISE_PIXELS = 54;

export function damageTier(critical: boolean, overcharge: boolean): DamageTier {
  if (!critical) return 'normal';
  return overcharge ? 'overcharge' : 'critical';
}

/** 只显示真正吃到的伤害；非法值退回 0 而不是 NaN。 */
export function damageLabel(damage: number): string {
  return String(Number.isFinite(damage) ? Math.max(1, Math.round(damage)) : 0);
}

/**
 * 数字的生命周期姿态：先向上跳一下，再匀速上浮淡出。
 *
 * `age` 是已存在秒数，`life` 是这条数字的总寿命；返回值直接用于屏幕像素偏移、
 * 缩放与透明度。弹出用 sin 半周期，所以 0 和 0.16 秒两端都回到 1，中间最高。
 */
export function damagePose(age: number, life = LIFE.critical) {
  const t = Math.min(1, Math.max(0, age / Math.max(0.001, life)));
  const rise = RISE_PIXELS * (1 - (1 - t) ** 3);
  const pop = 1 + 0.34 * Math.sin(Math.PI * Math.min(1, Math.max(0, age) / 0.16));
  const opacity = t < 0.62 ? 1 : Math.max(0, 1 - (t - 0.62) / 0.38);
  return { rise, scale: pop, opacity };
}

interface ActiveNumber {
  element: HTMLSpanElement;
  /** 世界坐标：每帧按相机重新投影，所以数字会跟着怪物头部走。 */
  position: THREE.Vector3;
  age: number;
  life: number;
  /** 屏幕像素的横向散开，避免连射时数字叠成一列。 */
  drift: number;
  /** 额外的纵向错位：同一帧炸中多只时，数字不会排成同一条线。 */
  lift: number;
}

/**
 * 伤害数字浮层。
 *
 * 挂在 3D 容器的 `.viewport` 里（与画布同尺寸），所以相机投影结果就是 CSS 像素，
 * 不需要经过 UI 的设计像素换算；数字永远画在画布之上、HUD 之下。
 */
export class DamageNumbers {
  private readonly layer: HTMLDivElement;
  private readonly active: ActiveNumber[] = [];
  private readonly pool: HTMLSpanElement[] = [];
  private readonly view = new THREE.Vector3();
  private enabled = true;
  private fontSize = 0;

  constructor(host: HTMLElement) {
    const layer = host.ownerDocument.createElement('div');
    layer.className = 'damage-layer';
    layer.setAttribute('aria-hidden', 'true');
    host.append(layer);
    this.layer = layer;
  }

  /** 当前存活数字数量，验收脚本据此判断是否真的出现了数字。 */
  get count() { return this.active.length; }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.layer.hidden = !enabled;
    if (!enabled) this.clear();
  }

  /**
   * 在某个世界坐标打出一个数字。
   * 调用方给的是怪物头顶再往上一点的位置，这里不再做高度换算。
   */
  spawn(position: THREE.Vector3, damage: number, tier: DamageTier, life = LIFE[tier]) {
    if (!this.enabled) return;
    if (this.active.length >= MAX_ACTIVE) this.recycle(0);
    const element = this.pool.pop() ?? this.layer.ownerDocument.createElement('span');
    element.className = `damage-number is-${tier}`;
    element.textContent = damageLabel(damage);
    if (!element.isConnected) this.layer.append(element);
    element.style.opacity = '1';
    // 先压到屏外：这一帧的投影还没算，避免复用的元素在旧位置闪一下。
    element.style.transform = 'translate3d(-9999px, -9999px, 0)';
    this.active.push({
      element,
      position: position.clone(),
      age: 0,
      // 验收舞台会让同一批数字停留更久；正式战斗一直用各档自带的短寿命。
      life: Math.min(30, Math.max(0.2, life)),
      drift: (Math.random() - 0.5) * 34,
      lift: Math.random() * 16,
    });
  }

  /** 每帧更新：重新投影、上浮、淡出、回收。 */
  update(camera: THREE.Camera, delta: number, width: number, height: number) {
    if (!this.active.length) return;
    // 字号跟着视口走：手机上不至于挤成一点，桌面上也不会大得离谱。
    const size = Math.round(Math.min(26, Math.max(13, Math.min(width, height) * 0.029)));
    if (size !== this.fontSize) {
      this.fontSize = size;
      this.layer.style.setProperty('--damage-size', `${size}px`);
    }
    for (let index = this.active.length - 1; index >= 0; index--) {
      const item = this.active[index];
      item.age += delta;
      if (item.age >= item.life) { this.recycle(index); continue; }
      const pose = damagePose(item.age, item.life);
      // 相机空间 z 必须为负才在镜头前方；否则投影会把背面的点翻到屏幕另一侧。
      this.view.copy(item.position).applyMatrix4(camera.matrixWorldInverse);
      if (this.view.z > -0.2) { item.element.style.opacity = '0'; continue; }
      this.view.applyMatrix4(camera.projectionMatrix);
      const x = (this.view.x * 0.5 + 0.5) * width + item.drift * (item.age / item.life);
      const y = (0.5 - this.view.y * 0.5) * height - pose.rise - item.lift;
      item.element.style.opacity = String(pose.opacity);
      item.element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${pose.scale.toFixed(3)})`;
    }
  }

  clear() {
    while (this.active.length) this.recycle(this.active.length - 1);
  }

  dispose() {
    this.clear();
    this.layer.remove();
    this.pool.length = 0;
  }

  private recycle(index: number) {
    const [item] = this.active.splice(index, 1);
    if (!item) return;
    item.element.style.opacity = '0';
    this.pool.push(item.element);
  }
}
