import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { APP_URL, expect, registerAndVerify, test } from './fixtures';

async function signIn(
  page: Page,
  account: { email: string; password: string },
) {
  await page.goto('/login');
  await page.getByLabel('邮箱地址', { exact: true }).fill(account.email);
  await page.getByLabel('密码', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

test('one entry, two systems: roles decide where an account lands and who may use the console', async ({
  page,
  browser,
  account,
}) => {
  test.setTimeout(240_000);
  const db = account.db;

  // Visitors of the console go to the single sign-in entry.
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);

  // Members never see the console, even when they type its address.
  await registerAndVerify(page, account);
  await expect(page.getByRole('link', { name: '管理后台' })).toHaveCount(0);
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/dashboard$/);

  // A second account, created through the real sign-up endpoint from another visitor.
  const other = {
    id: '',
    email: 'test-e2e-' + randomUUID() + '@example.test',
    password: 'Test-password-123!',
  };
  const otherContext = await browser.newContext();
  try {
    const signedUp = await otherContext.request.post(
      `${APP_URL}/api/auth/sign-up/email`,
      {
        data: {
          name: '未来的管理员',
          email: other.email,
          password: other.password,
        },
      },
    );
    expect(signedUp.status()).toBe(200);
    other.id = ((await signedUp.json()) as { user: { id: string } }).user.id;
    await db.user.update({
      where: { id: other.id },
      data: { emailVerified: true },
    });

    // Bootstrap the first administrator exactly the way `pnpm admin:grant` does.
    await db.$transaction([
      db.user.update({ where: { id: account.id }, data: { role: 'admin' } }),
      db.adminAuditLog.create({
        data: {
          actorId: 'cli',
          actorEmail: 'command-line',
          action: 'user.set_role',
          targetType: 'user',
          targetId: account.id!,
          detail: { via: 'e2e' },
        },
      }),
    ]);
    await page.context().clearCookies();
    await signIn(page, account);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(
      page.getByRole('heading', { name: '平台运行情况' }),
    ).toBeVisible();
    await expect(page.getByText('环境变量', { exact: true })).toBeVisible();
    // Already inside, the login page sends the administrator back to the console.
    await page.goto('/login');
    await expect(page).toHaveURL(/\/admin$/);
    // The member app stays one click away.
    await page.getByRole('link', { name: '回到生日空间' }).first().click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('link', { name: '管理后台' })).toBeVisible();

    // Users: search, then appoint and demote through the real plugin endpoint.
    await page.goto('/admin/users');
    await page.getByLabel('按邮箱或昵称搜索').fill(other.email);
    await page.getByRole('button', { name: '搜索', exact: true }).click();
    await expect(page.getByText(other.email)).toBeVisible();
    await page.getByRole('button', { name: '设为管理员', exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: '任命管理员', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: '撤销管理员', exact: true }),
    ).toBeVisible();
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: other.id } })).role,
    ).toBe('admin');
    expect(
      await db.adminAuditLog.count({
        where: {
          action: 'user.set_role',
          actorId: account.id,
          targetId: other.id,
        },
      }),
    ).toBe(1);
    await page.getByRole('button', { name: '撤销管理员', exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: '撤销管理员', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: '设为管理员', exact: true }),
    ).toBeVisible();
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: other.id } })).role,
    ).toBe('user');
    // Force every device of the other account offline.
    await page.getByRole('button', { name: '强制下线', exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: '强制下线', exact: true })
      .click();
    await expect
      .poll(() =>
        db.adminAuditLog.count({
          where: { action: 'user.revoke_sessions', targetId: other.id },
        }),
      )
      .toBe(1);

    // Email settings: the effective source is shown and an incomplete record is refused.
    await page.goto('/admin/email');
    await expect(page.getByText('环境变量', { exact: true })).toBeVisible();
    await page.getByLabel('SMTP 主机 *').fill('smtp.example.com');
    await page.getByLabel('账号', { exact: true }).fill('');
    await page.getByLabel('密码', { exact: true }).fill('');
    await page.getByRole('button', { name: '保存并生效', exact: true }).click();
    await expect(page.getByText('账号和密码', { exact: false })).toBeVisible();
    expect(await db.platformSetting.count({ where: { key: 'smtp' } })).toBe(0);

    // Queue and audit pages render inside the console layout.
    await page.goto('/admin/queue');
    await expect(page.getByRole('heading', { name: '邮件队列' })).toBeVisible();
    await page.goto('/admin/audit');
    await expect(page.getByRole('heading', { name: '审计日志' })).toBeVisible();
    await expect(page.getByText('强制下线', { exact: true })).toBeVisible();

    // Remove exactly what this test wrote; the account fixture handles its own user.
    await db.adminAuditLog.deleteMany({ where: { actorId: account.id } });
    await db.adminAuditLog.deleteMany({
      where: { actorId: 'cli', targetId: account.id },
    });
  } finally {
    if (other.id) await db.user.deleteMany({ where: { id: other.id } });
    await otherContext.close();
  }
});
