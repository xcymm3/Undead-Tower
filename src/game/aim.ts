import { MathUtils, Quaternion, Vector2, Vector3 } from 'three';

/** 瞄准值来自屏幕绝对位置，绝不累积鼠标位移，所以无法转身。 */
export function pointerToNdc(clientX: number, clientY: number, bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): Vector2 {
  return new Vector2(MathUtils.clamp((clientX - bounds.left) / bounds.width * 2 - 1, -1, 1), MathUtils.clamp(1 - (clientY - bounds.top) / bounds.height * 2, -1, 1));
}

/** A left-thumb stroke moves the existing reticle in canvas CSS pixels. */
export function dragReticle(aim: Vector2, dx: number, dy: number, width: number, height: number) {
  const gain = 1.6;
  if (width > 0 && height > 0) aim.set(
    MathUtils.clamp(aim.x + 2 * gain * dx / width, -1, 1),
    MathUtils.clamp(aim.y - 2 * gain * dy / height, -1, 1),
  );
}

/** 模型以本地 -Z 为枪管轴，枪管和最终子弹共享这条方向。 */
export function weaponQuaternion(origin: Vector3, target: Vector3): Quaternion {
  return new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), target.clone().sub(origin).normalize());
}

/** 竖屏扩大垂直视场，保持至少 3:2 战场的横向可见范围。 */
export function fieldOfView(baseDegrees: number, aspect: number, mobile: boolean): number {
  if (!mobile || aspect >= 1.5) return baseDegrees;
  const halfHeight = Math.tan(MathUtils.degToRad(baseDegrees / 2)) * 1.5 / aspect;
  return MathUtils.radToDeg(2 * Math.atan(halfHeight));
}
