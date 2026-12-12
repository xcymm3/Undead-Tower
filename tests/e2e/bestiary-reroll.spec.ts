import { expect, test } from '@playwright/test';
import { clearWave } from './rogue-helpers';

// 真实输入完成第一波，验证三选一刷新额度与图鉴只记录遭遇过的敌人。
test('三选一刷新每局两次，图鉴只列遭遇过的敌人', async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('undead-tower.audio.v1', JSON.stringify({ enabled: false, volume: 0 }));
    localStorage.removeItem('undead-tower.bestiary-v1');
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /怪物图鉴/ })).toBeVisible();
  await page.getByRole('button', { name: '开始坚守' }).click();
  await expect.poll(() => page.evaluate(() => window.__undeadTower!.snapshot().phase)).toBe('playing');

  const snapshot = () => page.evaluate(() => window.__undeadTower!.snapshot());
  await clearWave(page);
  const before = (await snapshot()).rogue!;
  expect(before.rerolls).toBe(2);

  const reroll = page.getByTestId('reroll-button');
  await expect(reroll).toContainText('剩余 2 次');
  await reroll.click();
  await expect.poll(async () => (await snapshot()).rogue!.rerolls).toBe(1);
  const afterFirst = (await snapshot()).rogue!;
  expect([...afterFirst.choices].sort()).not.toEqual([...before.choices].sort());

  await reroll.click();
  await expect.poll(async () => (await snapshot()).rogue!.rerolls).toBe(0);
  await expect(reroll).toBeDisabled();

  const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('undead-tower.bestiary-v1') ?? '[]'));
  expect(seen).toContain('normal');
  expect(seen.length).toBeLessThan(9);

  // 回到首页打开图鉴：只出现本局遇到的普通僵尸，未遭遇的种类不渲染。
  await page.reload();
  await page.getByRole('button', { name: /怪物图鉴/ }).click();
  await expect(page.getByTestId('bestiary-normal')).toBeVisible();
  await expect(page.getByTestId('bestiary-giant')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toContainText('只列你遭遇过的僵尸');
  expect(errors).toEqual([]);
});
