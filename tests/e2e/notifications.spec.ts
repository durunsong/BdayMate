import { test, expect, registerAndVerify } from './fixtures';

test('notifications expand past fifteen, stay keyboard reachable and can all be marked read', async ({
  page,
  account,
}) => {
  await registerAndVerify(page, account);
  await account.db.notification.createMany({
    data: Array.from({ length: 20 }, (_, index) => ({
      userId: account.id!,
      title: '祝福动态 ' + index,
      body: '已记录给朋友的祝福',
      href: '/contacts',
      createdAt: new Date(Date.now() - index * 3_600_000),
    })),
  });
  await page.goto('/dashboard');
  const bell = page.getByRole('button', {
    name: '通知，20 条未读',
    exact: true,
  });
  await expect(bell).toBeVisible();
  await bell.click();
  const menu = page.getByRole('menu');
  await expect(menu.locator('.notification-item')).toHaveCount(15);
  await expect(menu.getByText('祝福动态 14')).toBeVisible();
  await expect(menu.getByText('祝福动态 15')).toBeHidden();
  await menu.getByRole('menuitem', { name: /查看更多通知/ }).click();
  await expect(menu.locator('.notification-item')).toHaveCount(20);
  await expect(menu.getByText('祝福动态 19')).toBeVisible();

  // Bulk read is a menu item: the keyboard reaches it without a pointer.
  await page.keyboard.press('Home');
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.textContent))
    .toBe('全部已读');
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('全部通知已标为已读', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '通知', exact: true }),
  ).toBeVisible();
  expect(
    await account.db.notification.count({
      where: { userId: account.id, readAt: null },
    }),
  ).toBe(0);
});
