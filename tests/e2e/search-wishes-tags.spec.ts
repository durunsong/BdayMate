import { test, expect, registerAndVerify } from './fixtures';

const searchTrigger = '搜索联系人、标签、祝福语、礼物和页面';

test('the header search finds contacts, tags and pages with highlighted matches', async ({
  page,
  account,
}) => {
  await registerAndVerify(page, account);
  const userId = account.id!;
  const tag = await account.db.tag.create({
    data: { userId, name: '需要准备礼物', color: '#6366F1' },
  });
  const contact = await account.db.contact.create({
    data: {
      userId,
      name: '小林',
      birthdayType: 'SOLAR',
      solarMonth: 6,
      solarDay: 15,
      notes: '喜欢喝茶，住在杭州',
    },
  });
  await account.db.contactTag.create({
    data: { userId, contactId: contact.id, tagId: tag.id },
  });

  await page.goto('/dashboard');
  await page.getByRole('button', { name: searchTrigger }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Before typing, the dialog offers shortcuts instead of an empty list.
  await expect(
    dialog.locator('.search-group-label', { hasText: '页面与功能' }),
  ).toBeVisible();

  // A match inside the notes becomes a highlighted snippet.
  await page.keyboard.type('杭州');
  await expect(dialog.locator('mark.search-hit')).toHaveText(['杭州']);
  await expect(dialog.locator('.search-item-subtitle')).toContainText('备注：');
  // Every token must match, so adding the name narrows to the same person.
  await page.keyboard.type(' 小林');
  await expect(dialog.locator('.search-item')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/contacts/${contact.id}$`));
  await expect(page.getByRole('dialog')).toBeHidden();

  // The keyboard shortcut opens the same search over any page.
  await page.keyboard.press('ControlOrMeta+k');
  dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.type('需要准备');
  // The tag itself outranks the contact who merely carries it, so Enter opens the tag.
  const tags = dialog.getByRole('region', { name: '标签', exact: true });
  await expect(tags.locator('mark.search-hit')).toHaveText(['需要准备']);
  await expect(
    dialog
      .getByRole('region', { name: '联系人', exact: true })
      .locator('mark.search-hit'),
  ).toHaveText(['需要准备']);
  await expect(dialog.locator('.search-group').first()).toContainText(
    '需要准备礼物',
  );
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/contacts\?tag=/);

  await page.keyboard.press('ControlOrMeta+k');
  dialog = page.getByRole('dialog');
  await page.keyboard.type('不存在的关键词');
  await expect(
    dialog.getByText('没有找到与「不存在的关键词」相关的内容'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // The trigger stays available as an icon on phones and the dialog fits.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/contacts');
  const trigger = page.getByRole('button', { name: searchTrigger });
  await expect(trigger).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const box = await page.getByRole('dialog').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
});

test('a curated wish becomes an editable personal copy and sent wishes are listed', async ({
  page,
  account,
}) => {
  await registerAndVerify(page, account);
  await account.db.contact.create({
    data: {
      userId: account.id!,
      name: '王小雨',
      birthdayType: 'SOLAR',
      solarMonth: 3,
      solarDay: 2,
    },
  });
  await page.goto('/wishes');
  await page
    .getByRole('button', { name: '基于把爱放进平常日子创建我的版本' })
    .click();
  const editor = page.getByRole('dialog');
  await expect(
    editor.getByRole('heading', { name: '基于精选祝福，写一个自己的版本' }),
  ).toBeVisible();
  await editor.getByLabel('祝福标题 *').fill('我的家人祝福');
  await editor.getByLabel('祝福内容 *').fill('愿家人平安，年年岁岁都团圆。');
  await expect(editor.getByText('14 / 3000 字')).toBeVisible();
  await editor.getByRole('button', { name: '保存祝福语' }).click();
  await expect(
    page.getByRole('button', { name: '编辑我的家人祝福' }),
  ).toBeVisible();
  // The shared original is untouched; the account owns one new copy.
  expect(
    await account.db.wishTemplate.findMany({
      where: { userId: account.id! },
      select: { title: true },
    }),
  ).toEqual([{ title: '我的家人祝福' }]);

  await page.getByRole('button', { name: '记录已发送我的家人祝福' }).click();
  const record = page.getByRole('dialog');
  await record.getByLabel('送给哪位联系人').selectOption({ label: '王小雨' });
  await record.getByLabel('祝福内容 *').fill('小雨，生日快乐！');
  await record.getByRole('button', { name: '保存发送记录' }).click();
  await expect(
    page.getByRole('heading', { name: '最近送出的祝福' }),
  ).toBeVisible();
  await expect(page.getByText(/送给 王小雨/)).toBeVisible();
  await expect(page.getByText('小雨，生日快乐！')).toBeVisible();

  // Keywords filter both the curated and the personal wishes.
  await page.getByLabel('按关键词查找祝福').fill('没有这段话');
  await expect(page.getByText('没有匹配的祝福')).toBeVisible();
  await page.getByRole('button', { name: '清除筛选' }).click();
  await expect(
    page.getByRole('button', { name: '编辑我的家人祝福' }),
  ).toBeVisible();

  await page.getByLabel('按关键词查找祝福').fill('同行');
  await expect(page.getByRole('heading', { name: '同行之幸' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: '我的家人祝福' }),
  ).toBeHidden();
});

test('tags can be renamed, refuse duplicates and be deleted while moving contacts', async ({
  page,
  account,
}) => {
  await registerAndVerify(page, account);
  const userId = account.id!;
  const contact = await account.db.contact.create({
    data: {
      userId,
      name: '阿远',
      birthdayType: 'SOLAR',
      solarMonth: 1,
      solarDay: 8,
    },
  });
  const old = await account.db.tag.create({
    data: { userId, name: '老朋友', color: '#6366F1' },
  });
  const kept = await account.db.tag.create({
    data: { userId, name: '常联系', color: '#DB7093' },
  });
  await account.db.contactTag.create({
    data: { userId, contactId: contact.id, tagId: old.id },
  });

  await page.goto('/groups');
  await page.getByRole('button', { name: '编辑标签常联系' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('标签名称 *').fill('老朋友');
  await editor.getByRole('button', { name: '保存标签' }).click();
  await expect(
    page.getByText('已有同名标签，请换一个名称', { exact: true }),
  ).toBeVisible();
  await editor.getByLabel('标签名称 *').fill('经常联系');
  await editor.getByRole('button', { name: '保存标签' }).click();
  await expect(
    page.getByRole('button', { name: '编辑标签经常联系' }),
  ).toBeVisible();

  await page.getByRole('button', { name: '删除标签老朋友' }).click();
  const removal = page.getByRole('alertdialog');
  await removal
    .getByLabel('把这些联系人转移到')
    .selectOption({ label: '经常联系' });
  await removal.getByRole('button', { name: '确认删除' }).click();
  await expect(
    page.getByText('标签已删除，1 位联系人已转移', { exact: true }),
  ).toBeVisible();
  expect(await account.db.contactTag.findMany({ where: { userId } })).toEqual([
    expect.objectContaining({ tagId: kept.id }),
  ]);
  expect(await account.db.tag.count({ where: { userId } })).toBe(1);

  await page.getByLabel('按关键词查找标签').fill('没有这个名字');
  await expect(page.getByText('没有匹配的标签')).toBeVisible();
});
