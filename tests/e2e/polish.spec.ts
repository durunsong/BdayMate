import { test, expect, registerAndVerify } from './fixtures';
import { localDate } from '../../src/services/birthday';

test('a calendar day adds a new solar birthday in place, with the full form one click away', async ({
  page,
  account,
}) => {
  await registerAndVerify(page, account);
  await page.goto('/calendar');
  await expect(page).toHaveTitle('生日日历 · BdayMate');
  const today = localDate(new Date(), 'Asia/Shanghai');
  const monthDay = `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`;
  // Every cell names its solar date, weekday, lunar date and birthday count.
  const day = page.getByRole('button', {
    name: new RegExp(`^${today}，星期[一二三四五六日]，农历.+，0 位生日$`),
  });
  await expect(day).toHaveAttribute('aria-label', new RegExp('农历'));
  await day.click();
  const dialog = page.getByRole('dialog', {
    name: `${monthDay}的生日`,
    exact: true,
  });
  await expect(dialog.getByText('这一天还没有记录生日')).toBeVisible();
  await expect(dialog.getByText('距离今天').locator('..')).toContainText(
    /就是今天/,
  );
  // The lunar year of the day is shown as ganzhi plus zodiac.
  await expect(
    dialog.getByText(
      /^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥][鼠牛虎兔龙蛇马羊猴鸡狗猪]年 · /,
    ),
  ).toBeVisible();
  await dialog.getByRole('button', { name: '在这天记一个生日' }).click();
  const quickAdd = page.getByRole('dialog', {
    name: `在${monthDay}记生日`,
    exact: true,
  });
  await quickAdd.getByRole('button', { name: '保存生日', exact: true }).click();
  await expect(quickAdd.getByText('请输入姓名')).toBeVisible();
  await quickAdd.getByLabel('姓名', { exact: true }).fill('日历快捷添加');
  await expect(
    quickAdd.getByRole('radio', { name: `公历 ${monthDay}`, exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await quickAdd.getByRole('button', { name: '保存生日', exact: true }).click();
  // The birthday is saved without leaving the calendar.
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(dialog.getByText('日历快捷添加')).toBeVisible();

  // The full form stays one click away, with the day already filled in.
  await dialog.getByRole('link', { name: '去完整表单填写' }).click();
  await expect(page).toHaveURL(`/contacts/new?date=${today}`);
  await expect(page).toHaveTitle('添加联系人 · BdayMate');
  await expect(page.getByLabel('月份 *', { exact: true })).toHaveValue(
    String(Number(today.slice(5, 7))),
  );
  await expect(page.getByLabel('日期 *', { exact: true })).toHaveValue(
    String(Number(today.slice(8, 10))),
  );
  await page.goto('/contacts');
  const row = page.getByRole('row').filter({ hasText: '日历快捷添加' });
  await expect(row.getByText('今天生日', { exact: true })).toBeVisible();

  // Months and days below ten must match their options, which carry no zero.
  await page.goto('/contacts/new?date=2026-05-09');
  await expect(page.getByLabel('月份 *', { exact: true })).toHaveValue('5');
  await expect(page.getByLabel('日期 *', { exact: true })).toHaveValue('9');
  await page.goto('/contacts/new?date=2026-02-30');
  await expect(page.getByLabel('月份 *', { exact: true })).toHaveValue('1');
  await expect(page.getByLabel('日期 *', { exact: true })).toHaveValue('1');
});

test('an exported CSV re-imports unchanged and a GBK spreadsheet stays readable', async ({
  page,
  account,
}) => {
  await registerAndVerify(page, account);
  await page.goto('/contacts/new');
  await page.getByLabel('姓名 *', { exact: true }).fill('@林小满');
  await page.getByLabel('手机号', { exact: true }).fill('+8613800000000');
  await page.getByLabel('备注', { exact: true }).fill('- 喜欢喝茶');
  await page.getByRole('button', { name: '保存联系人', exact: true }).click();
  await expect(page).toHaveURL(/\/contacts$/);
  const exported = await page.request.get('/api/export/contacts');
  const csv = await exported.text();
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain("'+8613800000000");

  const importFile = async (file: {
    name: string;
    mimeType: string;
    buffer: Buffer;
  }) => {
    await page.getByRole('button', { name: '导入', exact: true }).click();
    await page.getByLabel('CSV 文件', { exact: true }).setInputFiles(file);
    await page.getByRole('button', { name: '开始导入', exact: true }).click();
  };
  await importFile({
    name: 'contacts.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  });
  await expect(page.getByText(/已导入 1 位联系人/)).toBeVisible();
  expect(
    await account.db.contact.findMany({
      where: { userId: account.id, name: '@林小满' },
      select: { phone: true, notes: true },
    }),
  ).toEqual([
    { phone: '+8613800000000', notes: '- 喜欢喝茶' },
    { phone: '+8613800000000', notes: '- 喜欢喝茶' },
  ]);

  // GBK bytes for 小林, as saved by Chinese Excel for an ANSI CSV.
  await importFile({
    name: 'gbk.csv',
    mimeType: 'text/csv',
    buffer: Buffer.concat([
      Buffer.from('name,birthdayType,solarMonth,solarDay\n'),
      Buffer.from([0xd0, 0xa1, 0xc1, 0xd6]),
      Buffer.from(',SOLAR,6,15'),
    ]),
  });
  await expect(page.getByText('已按 GBK 读取')).toBeVisible();
  await expect(page.getByText(/已导入 1 位联系人/)).toBeVisible();
  await expect(
    page.getByRole('link').filter({ hasText: '小林' }),
  ).toBeVisible();

  await importFile({
    name: 'broken.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'name,birthdayType,solarMonth,solarDay\n\uFFFD,SOLAR,6,15',
      'utf8',
    ),
  });
  await expect(page.getByText(/无法识别的字符/)).toBeVisible();
  expect(
    await account.db.contact.count({
      where: { userId: account.id, name: '\uFFFD' },
    }),
  ).toBe(0);
});
