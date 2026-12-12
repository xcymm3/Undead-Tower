import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 镜头随鼠标轻微转动：幅度小、阻尼高、只影响画面不影响准星。
 *
 * 这里校验实现约束（角度上限、阻尼系数、只在 PC 生效、叠加在后坐抖动之上），
 * 具体观感需要实机拖鼠标判断。
 */
describe('镜头随鼠标转动', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');

  it('角度上限约 2.9°，阻尼系数小（跟得慢）', () => {
    expect(game).toContain('YAW_LIMIT = 0.05');
    expect(game).toContain('YAW_DAMPING = 1.35');
    // 目标角由准星横向位置线性给出，方向与鼠标相反（鼠标往右 → 视线往右）。
    expect(game).toContain('this.aim.x * Game.YAW_LIMIT');
  });

  it('用指数阻尼逼近目标角，不直接跳到目标', () => {
    expect(game).toContain('1 - Math.exp(-delta * Game.YAW_DAMPING)');
    expect(game).toContain('this.cameraYaw += (targetYaw - this.cameraYaw) * blend');
  });

  it('只在 PC 生效，且叠加到相机 yaw 上而不是覆盖 pitch', () => {
    expect(game).toContain('this.playerActive && !this.mobile');
    expect(game).toContain("this.camera.rotation.set(base.pitch, this.cameraYaw, 0, 'YXZ')");
    expect(game).toContain("this.camera.rotation.set(base.pitch + amount * 0.00825 + sway * 0.00375, this.cameraYaw, sway * 0.0075, 'YXZ')");
  });
});
